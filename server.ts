import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import express, { Request, Response, NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import QRCode from 'qrcode';
import { createServer as createViteServer } from 'vite';
import { db, initializeDatabase } from './server/db.ts';
import {
  ALLOWED_EVENT_CATEGORIES,
  AttendeeInput,
  SeatLockStore,
  calculateFareBreakdown,
  escapeCsvCell,
  generateSeatCodes,
  isValidCmsId,
  isValidIbaIetEmail,
  isValidPhone,
  makeTravelerPrimaryKey,
  normalizeCmsId,
  normalizeEmail,
  signQrPayload,
  validatePassengerList,
  verifyQrSignature,
} from './server/ticketingLogic.ts';

dotenv.config();
initializeDatabase();

const PORT = Number(process.env.PORT || 3000);
const JWT_SECRET =
  process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16
    ? process.env.JWT_SECRET.trim()
    : crypto.randomBytes(32).toString('hex');

const lockStore = new SeatLockStore(10 * 60 * 1000);

interface AuthPayload {
  cmsId: string;
  email: string;
  role: string;
}

interface AuthedRequest extends Request {
  user?: AuthPayload;
}

interface PaymentIntentRecord {
  intentId: string;
  ownerCmsId: string;
  ownerEmail: string;
  eventId: string;
  passengers: AttendeeInput[];
  subtotalPkr: number;
  discountPct: number;
  discountPkr: number;
  discountLabel: string;
  serviceFeePkr: number;
  totalPkr: number;
  createdAt: number;
  expiresAt: number;
}

const paymentIntents = new Map<string, PaymentIntentRecord>();

function signAuthToken(payload: AuthPayload): string {
  return jwt.sign(payload, JWT_SECRET, { expiresIn: '12h' });
}

function getUserRoleFromDb(cmsId: string, email: string): string | null {
  const row = db
    .prepare('SELECT role FROM users WHERE cms_id = ? AND email = ?')
    .get(normalizeCmsId(cmsId), normalizeEmail(email)) as { role: string } | undefined;
  return row ? row.role : null;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please log in with your @iba-suk.edu.pk account.' });
    return;
  }

  const token = authHeader.slice(7).trim();
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as AuthPayload;
    if (!decoded.cmsId || !decoded.email) {
      res.status(401).json({ error: 'Invalid session token.' });
      return;
    }
    const normCms = normalizeCmsId(decoded.cmsId);
    const normEmail = normalizeEmail(decoded.email);
    const currentRole = getUserRoleFromDb(normCms, normEmail);
    if (!currentRole) {
      res.status(401).json({ error: 'Account no longer exists. Please log in again.' });
      return;
    }
    req.user = {
      cmsId: normCms,
      email: normEmail,
      role: currentRole,
    };
    next();
  } catch {
    res.status(401).json({ error: 'Session expired or invalid. Please log in again.' });
  }
}

function requireRole(allowedRoles: string[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}

function getSafeUserRow(cmsId: string, email: string) {
  return db
    .prepare(`
      SELECT cms_id, email, full_name, department, semester, age, phone,
             role, created_at, updated_at
      FROM users
      WHERE cms_id = ? AND email = ?
    `)
    .get(normalizeCmsId(cmsId), normalizeEmail(email)) as Record<string, unknown> | undefined;
}

function getUserStats(cmsId: string, email: string) {
  const c = normalizeCmsId(cmsId);
  const e = normalizeEmail(email);

  const orders = db
    .prepare(`
      SELECT COUNT(*) AS totalOrders, COALESCE(SUM(total_pkr), 0) AS totalSpentPkr
      FROM bookings
      WHERE booker_cms_id = ? AND booker_email = ? AND status = 'confirmed'
    `)
    .get(c, e) as { totalOrders: number; totalSpentPkr: number };

  const ticketStats = db
    .prepare(`
      SELECT COUNT(*) AS activeTickets
      FROM tickets t
      JOIN bookings b ON b.booking_ref = t.booking_ref
      WHERE b.status = 'confirmed'
        AND ((b.booker_cms_id = ? AND b.booker_email = ?)
          OR (t.passenger_cms_id = ? AND t.passenger_email = ?))
    `)
    .get(c, e, c, e) as { activeTickets: number };

  return {
    totalOrders: orders.totalOrders || 0,
    totalSpentPkr: orders.totalSpentPkr || 0,
    activeTickets: ticketStats.activeTickets || 0,
  };
}

function getEventBookingCount(eventId: string): number {
  const row = db
    .prepare(`SELECT COUNT(*) AS cnt FROM bookings WHERE event_id = ? AND status = 'confirmed'`)
    .get(eventId) as { cnt: number };
  return row?.cnt || 0;
}

function enrichEventRow(row: Record<string, unknown>, bookedCount: number, bookingsCount: number) {
  const id = String(row.id);
  const totalSeats = Number(row.total_seats);
  const locked = lockStore.getActiveLocksForEvent(id).length;
  const earlyBirdLimit = Number(row.early_bird_limit || 0);
  const earlyBirdRemaining = Math.max(0, earlyBirdLimit - bookingsCount);
  return {
    ...row,
    booked_seats: bookedCount,
    locked_seats: locked,
    available_seats: Math.max(0, totalSeats - bookedCount - locked),
    bookings_count: bookingsCount,
    early_bird_remaining: earlyBirdRemaining,
  };
}

function nextBookingRef(): string {
  const row = db.prepare('SELECT COUNT(*) AS cnt FROM bookings').get() as { cnt: number };
  const seq = (row?.cnt || 0) + 1;
  const rand = crypto.randomBytes(1).toString('hex').toUpperCase();
  return `BK-${seq}${rand}`;
}

async function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 400,
    standardHeaders: true,
    legacyHeaders: false,
  });

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 80,
    standardHeaders: true,
    legacyHeaders: false,
  });

  app.use('/api', apiLimiter);
  app.use('/api/auth', authLimiter);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, portal: 'SIBA IET KHP — Event Portal' });
  });

  // Check whether an admin account has been configured yet (for safe first-run bootstrap)
  app.get('/api/auth/admin-status', (_req, res) => {
    const row = db
      .prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'`)
      .get() as { cnt: number };
    res.json({
      hasAdmin: (row?.cnt || 0) > 0,
      passcodeConfigured: Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length > 0),
    });
  });

  // One-time Admin Claim (locks automatically once an admin exists, unless verified via env ADMIN_PASSCODE)
  app.post('/api/auth/claim-admin', requireAuth, (req: AuthedRequest, res) => {
    const { passcode } = req.body ?? {};
    const adminRow = db
      .prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'`)
      .get() as { cnt: number };
    const envPasscode = process.env.ADMIN_PASSCODE?.trim() || '';

    if (envPasscode) {
      const provided = String(passcode || '').trim();
      const a = Buffer.from(provided, 'utf8');
      const b = Buffer.from(envPasscode, 'utf8');
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        res.status(403).json({ error: 'Invalid admin setup passcode.' });
        return;
      }
    } else if ((adminRow?.cnt || 0) > 0) {
      res.status(403).json({
        error: 'An administrator is already assigned for this portal. Ask the current admin to manage roles.',
      });
      return;
    }

    db.prepare(`UPDATE users SET role = 'admin', updated_at = datetime('now') WHERE cms_id = ? AND email = ?`).run(
      req.user!.cmsId,
      req.user!.email
    );

    const user = getSafeUserRow(req.user!.cmsId, req.user!.email);
    const stats = getUserStats(req.user!.cmsId, req.user!.email);
    const token = signAuthToken({ cmsId: req.user!.cmsId, email: req.user!.email, role: 'admin' });
    res.json({ token, user, stats });
  });

  // Forgot password safe notice (never leaks whether account exists)
  app.post('/api/auth/forgot-password', (req, res) => {
    const email = normalizeEmail(String(req.body?.email || ''));
    if (!isValidIbaIetEmail(email)) {
      res.status(400).json({ error: 'Enter your official @iba-suk.edu.pk university email address.' });
      return;
    }
    res.json({
      message:
        'If an account is registered for that @iba-suk.edu.pk email, password reset instructions have been queued via the IBA IET Khairpur IT Helpdesk.',
    });
  });

  // 1. Register IBA IET Khairpur account (Composite PK: cms_id + @iba-suk.edu.pk email)
  app.post('/api/auth/register', async (req, res) => {
    try {
      const { cmsId, email, password, fullName, department, semester, age, phone } = req.body ?? {};

      const normCms = normalizeCmsId(String(cmsId || ''));
      const normEmail = normalizeEmail(String(email || ''));
      const cleanName = String(fullName || '').trim();
      const ageNum = Number(age);

      if (!isValidCmsId(normCms)) {
        res.status(400).json({ error: 'Enter a valid IBA IET Khairpur CMS ID (e.g., 023-22-0145).' });
        return;
      }
      if (!isValidIbaIetEmail(normEmail)) {
        res.status(400).json({
          error: 'Registration is restricted to official IBA university emails ending in @iba-suk.edu.pk.',
        });
        return;
      }
      if (!cleanName || cleanName.length < 2) {
        res.status(400).json({ error: 'Full name is required.' });
        return;
      }
      if (typeof password !== 'string' || password.length < 6) {
        res.status(400).json({ error: 'Password must be at least 6 characters.' });
        return;
      }
      if (!Number.isInteger(ageNum) || ageNum < 16 || ageNum > 80) {
        res.status(400).json({ error: 'Age must be between 16 and 80.' });
        return;
      }
      if (!isValidPhone(String(phone || ''))) {
        res.status(400).json({ error: 'Enter a valid mobile contact number (e.g., 0300-1234567).' });
        return;
      }

      const existing = db
        .prepare('SELECT cms_id, email FROM users WHERE (cms_id = ? AND email = ?) OR cms_id = ? OR email = ?')
        .get(normCms, normEmail, normCms, normEmail) as { cms_id: string; email: string } | undefined;

      if (existing) {
        res.status(409).json({
          error: 'An account with this IBA CMS ID or @iba-suk.edu.pk email already exists. Please log in instead.',
        });
        return;
      }

      const passwordHash = await bcrypt.hash(password, 10);

      db.prepare(`
        INSERT INTO users (
          cms_id, email, password_hash, full_name, department, semester,
          age, phone, role
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'student')
      `).run(
        normCms,
        normEmail,
        passwordHash,
        cleanName,
        String(department || 'BS Computer Science').trim(),
        String(semester || 'Semester 1').trim(),
        ageNum,
        String(phone).trim()
      );

      db.prepare(`
        INSERT INTO attendee_profiles (cms_id, email, full_name, age, phone)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(cms_id, email) DO UPDATE SET
          full_name = excluded.full_name,
          age = excluded.age,
          phone = excluded.phone,
          updated_at = datetime('now')
      `).run(normCms, normEmail, cleanName, ageNum, String(phone).trim());

      const user = getSafeUserRow(normCms, normEmail);
      const stats = getUserStats(normCms, normEmail);
      const token = signAuthToken({ cmsId: normCms, email: normEmail, role: 'student' });

      res.status(201).json({ token, user, stats });
    } catch (err) {
      console.error('Register error:', err);
      res.status(500).json({ error: 'Unable to complete registration.' });
    }
  });

  // 2. Login via @iba-suk.edu.pk Email or CMS ID
  app.post('/api/auth/login', async (req, res) => {
    try {
      const { identifier, password } = req.body ?? {};
      const rawId = String(identifier || '').trim();

      if (!rawId || typeof password !== 'string' || !password) {
        res.status(400).json({ error: 'Enter your @iba-suk.edu.pk email (or CMS ID) and password.' });
        return;
      }

      const row = db
        .prepare(`
          SELECT cms_id, email, password_hash, role
          FROM users
          WHERE email = ? OR cms_id = ?
        `)
        .get(normalizeEmail(rawId), normalizeCmsId(rawId)) as
        | { cms_id: string; email: string; password_hash: string; role: string }
        | undefined;

      if (!row) {
        res.status(401).json({ error: 'Invalid campus credentials.' });
        return;
      }

      const validPassword = await bcrypt.compare(password, row.password_hash);
      if (!validPassword) {
        res.status(401).json({ error: 'Invalid campus credentials.' });
        return;
      }

      const user = getSafeUserRow(row.cms_id, row.email);
      const stats = getUserStats(row.cms_id, row.email);
      const token = signAuthToken({ cmsId: row.cms_id, email: row.email, role: row.role });

      res.json({ token, user, stats });
    } catch (err) {
      console.error('Login error:', err);
      res.status(500).json({ error: 'Unable to log in right now.' });
    }
  });

  // 3. Current Authenticated User Profile
  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const user = getSafeUserRow(req.user!.cmsId, req.user!.email);
    if (!user) {
      res.status(404).json({ error: 'User profile not found.' });
      return;
    }
    const stats = getUserStats(req.user!.cmsId, req.user!.email);
    res.json({ user, stats });
  });

  // 4. Update User Profile Info (CMS ID & @iba-suk.edu.pk Email stay immutable)
  app.put('/api/profile', requireAuth, (req: AuthedRequest, res) => {
    try {
      const { fullName, department, semester, age, phone } = req.body ?? {};

      const cleanName = String(fullName || '').trim();
      const ageNum = Number(age);

      if (!cleanName || cleanName.length < 2) {
        res.status(400).json({ error: 'Full name must be at least 2 characters.' });
        return;
      }
      if (!Number.isInteger(ageNum) || ageNum < 16 || ageNum > 80) {
        res.status(400).json({ error: 'Age must be between 16 and 80.' });
        return;
      }
      if (!isValidPhone(String(phone || ''))) {
        res.status(400).json({ error: 'Enter a valid contact phone number.' });
        return;
      }

      db.prepare(`
        UPDATE users
        SET full_name = ?,
            department = ?,
            semester = ?,
            age = ?,
            phone = ?,
            updated_at = datetime('now')
        WHERE cms_id = ? AND email = ?
      `).run(
        cleanName,
        String(department || 'BS Computer Science').trim(),
        String(semester || 'Semester 1').trim(),
        ageNum,
        String(phone).trim(),
        req.user!.cmsId,
        req.user!.email
      );

      db.prepare(`
        INSERT INTO attendee_profiles (cms_id, email, full_name, age, phone)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(cms_id, email) DO UPDATE SET
          full_name = excluded.full_name,
          age = excluded.age,
          phone = excluded.phone,
          updated_at = datetime('now')
      `).run(
        req.user!.cmsId,
        req.user!.email,
        cleanName,
        ageNum,
        String(phone).trim()
      );

      const user = getSafeUserRow(req.user!.cmsId, req.user!.email);
      const stats = getUserStats(req.user!.cmsId, req.user!.email);
      res.json({ user, stats });
    } catch (err) {
      console.error('Profile update error:', err);
      res.status(500).json({ error: 'Unable to update profile.' });
    }
  });

  // 5. Public Catalog: Campus Events with live seat availability & early-bird counts
  app.get('/api/events', (_req, res) => {
    const rows = db
      .prepare('SELECT * FROM events ORDER BY is_featured DESC, event_date ASC, created_at DESC')
      .all() as Array<Record<string, unknown>>;

    const bookedCounts = db
      .prepare(`
        SELECT t.event_id, COUNT(*) AS booked
        FROM tickets t
        JOIN bookings b ON b.booking_ref = t.booking_ref
        WHERE b.status = 'confirmed'
        GROUP BY t.event_id
      `)
      .all() as Array<{ event_id: string; booked: number }>;

    const bookingCounts = db
      .prepare(`
        SELECT event_id, COUNT(*) AS cnt
        FROM bookings
        WHERE status = 'confirmed'
        GROUP BY event_id
      `)
      .all() as Array<{ event_id: string; cnt: number }>;

    const bookedMap = new Map(bookedCounts.map((b) => [b.event_id, b.booked]));
    const bookingCountMap = new Map(bookingCounts.map((b) => [b.event_id, b.cnt]));

    const enriched = rows.map((row) => {
      const id = String(row.id);
      return enrichEventRow(row, bookedMap.get(id) || 0, bookingCountMap.get(id) || 0);
    });

    res.json({ events: enriched });
  });

  // 6. Event Hall Seat Map (Stage + A1..L10 grid)
  app.get('/api/events/:id/seats', (req: AuthedRequest, res) => {
    const eventRow = db
      .prepare('SELECT * FROM events WHERE id = ?')
      .get(req.params.id) as Record<string, unknown> | undefined;

    if (!eventRow) {
      res.status(404).json({ error: 'Event not found.' });
      return;
    }

    let viewerKey = '';
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      try {
        const decoded = jwt.verify(authHeader.slice(7).trim(), JWT_SECRET) as AuthPayload;
        viewerKey = makeTravelerPrimaryKey(decoded.cmsId, decoded.email);
      } catch {
        viewerKey = '';
      }
    }

    const rowsCount = Number(eventRow.rows_count || 5);
    const seatsPerRow = Number(eventRow.seats_per_row || 10);
    const allCodes = generateSeatCodes(rowsCount, seatsPerRow);

    const bookedRows = db
      .prepare(`
        SELECT t.seat_number
        FROM tickets t
        JOIN bookings b ON b.booking_ref = t.booking_ref
        WHERE t.event_id = ? AND b.status = 'confirmed'
      `)
      .all(eventRow.id as string) as Array<{ seat_number: string }>;
    const bookedSet = new Set(bookedRows.map((r) => r.seat_number.toUpperCase()));

    const activeLocks = lockStore.getActiveLocksForEvent(eventRow.id as string);
    const lockMap = new Map(activeLocks.map((l) => [l.seatNumber.toUpperCase(), l]));

    const seats = allCodes.map((code) => {
      const rowIndex = code.charCodeAt(0) - 65;
      const colNum = parseInt(code.slice(1), 10);
      const position: 'Front' | 'Center' | 'Balcony' | 'Side' =
        rowIndex < 2
          ? 'Front'
          : rowIndex >= Math.max(4, rowsCount - 2)
            ? 'Balcony'
            : colNum >= Math.ceil(seatsPerRow * 0.3) && colNum <= Math.ceil(seatsPerRow * 0.7)
              ? 'Center'
              : 'Side';

      let status: 'available' | 'booked' | 'locked_by_me' | 'locked_by_other' = 'available';
      if (bookedSet.has(code)) {
        status = 'booked';
      } else {
        const lock = lockMap.get(code);
        if (lock) {
          status = viewerKey && lock.ownerKey === viewerKey ? 'locked_by_me' : 'locked_by_other';
        }
      }

      return { code, position, status };
    });

    const bookingsCount = getEventBookingCount(String(eventRow.id));
    const event = enrichEventRow(eventRow, bookedSet.size, bookingsCount);

    res.json({ event, seats });
  });

  // 7. Acquire Redis-style TTL Seat Lock
  app.post('/api/locks', requireAuth, (req: AuthedRequest, res) => {
    const { eventId, seats } = req.body ?? {};
    if (typeof eventId !== 'string' || !Array.isArray(seats) || seats.length < 1 || seats.length > 4) {
      res.status(400).json({ error: 'Select between 1 and 4 event seats to hold.' });
      return;
    }

    const event = db
      .prepare('SELECT id, rows_count, seats_per_row, status FROM events WHERE id = ?')
      .get(eventId) as { id: string; rows_count: number; seats_per_row: number; status: string } | undefined;

    if (!event) {
      res.status(404).json({ error: 'Event not found.' });
      return;
    }
    if (event.status === 'cancelled') {
      res.status(400).json({ error: 'This event has been cancelled and cannot be booked.' });
      return;
    }

    const validSeats = new Set(generateSeatCodes(event.rows_count, event.seats_per_row));
    const normalizedSeats = seats.map((s: unknown) => String(s).trim().toUpperCase());
    for (const s of normalizedSeats) {
      if (!validSeats.has(s)) {
        res.status(400).json({ error: `Seat ${s} is invalid.` });
        return;
      }
    }

    const bookedRows = db
      .prepare(`
        SELECT t.seat_number
        FROM tickets t
        JOIN bookings b ON b.booking_ref = t.booking_ref
        WHERE t.event_id = ? AND b.status = 'confirmed'
      `)
      .all(eventId) as Array<{ seat_number: string }>;
    const bookedSet = new Set(bookedRows.map((r) => r.seat_number.toUpperCase()));
    const alreadyBooked = normalizedSeats.filter((s) => bookedSet.has(s));
    if (alreadyBooked.length > 0) {
      res.status(409).json({
        error: `Seat(s) ${alreadyBooked.join(', ')} are already sold. Please select different seats.`,
      });
      return;
    }

    const ownerKey = makeTravelerPrimaryKey(req.user!.cmsId, req.user!.email);
    const result = lockStore.acquireLocks(eventId, normalizedSeats, ownerKey);
    if (!result.ok) {
      res.status(409).json({
        error: `Seat(s) ${result.conflicts.join(', ')} are currently held by someone else.`,
      });
      return;
    }

    res.json({ lockedSeats: normalizedSeats, expiresAt: result.expiresAt });
  });

  app.delete('/api/locks/:eventId', requireAuth, (req: AuthedRequest, res) => {
    const ownerKey = makeTravelerPrimaryKey(req.user!.cmsId, req.user!.email);
    lockStore.releaseOwnerLocks(req.params.eventId, ownerKey);
    res.json({ released: true });
  });

  // 8. Validate Attendee Primary Keys (CMS ID + @iba-suk.edu.pk Email) before payment
  app.post('/api/bookings/validate-passengers', requireAuth, (req: AuthedRequest, res) => {
    const { eventId, passengers } = req.body ?? {};
    const event = db
      .prepare(`
        SELECT id, rows_count, seats_per_row, fare_pkr, student_discount_pct,
               early_bird_limit, early_bird_discount_pct, status
        FROM events WHERE id = ?
      `)
      .get(String(eventId || '')) as
      | {
          id: string;
          rows_count: number;
          seats_per_row: number;
          fare_pkr: number;
          student_discount_pct: number;
          early_bird_limit: number;
          early_bird_discount_pct: number;
          status: string;
        }
      | undefined;

    if (!event) {
      res.status(404).json({ error: 'Event not found.' });
      return;
    }
    if (event.status === 'cancelled') {
      res.status(400).json({ error: 'This event has been cancelled.' });
      return;
    }

    const validSeats = new Set(generateSeatCodes(event.rows_count, event.seats_per_row));
    const check = validatePassengerList(passengers, validSeats);
    if (!check.valid) {
      res.status(400).json({ error: check.errors[0], errors: check.errors });
      return;
    }

    const existingCheck = db.prepare(`
      SELECT t.ticket_code, t.seat_number
      FROM tickets t
      JOIN bookings b ON b.booking_ref = t.booking_ref
      WHERE t.event_id = ? AND t.passenger_cms_id = ? AND t.passenger_email = ? AND b.status = 'confirmed'
    `);

    const dbErrors: string[] = [];
    (passengers as AttendeeInput[]).forEach((p, idx) => {
      const normCms = normalizeCmsId(p.cmsId);
      const normEmail = normalizeEmail(p.email);
      const dup = existingCheck.get(event.id, normCms, normEmail) as
        | { ticket_code: string; seat_number: string }
        | undefined;
      if (dup) {
        dbErrors.push(
          `Ticket ${idx + 1} (${normCms} / ${normEmail}) already holds pass ${dup.ticket_code} (Seat ${dup.seat_number}) for this event.`
        );
      }
    });

    if (dbErrors.length > 0) {
      res.status(409).json({ error: dbErrors[0], errors: dbErrors });
      return;
    }

    const bookingsCount = getEventBookingCount(event.id);
    const earlyBirdRemaining = Math.max(0, event.early_bird_limit - bookingsCount);
    const pricing = calculateFareBreakdown(event.fare_pkr, (passengers as AttendeeInput[]).length, {
      studentDiscountPct: event.student_discount_pct,
      earlyBirdRemaining,
      earlyBirdDiscountPct: event.early_bird_discount_pct,
    });
    res.json({ valid: true, pricing });
  });

  // 9. Create Real-Time Payment Gateway Intent
  app.post('/api/payments/intent', requireAuth, (req: AuthedRequest, res) => {
    const { eventId, passengers } = req.body ?? {};
    const event = db
      .prepare(`
        SELECT id, rows_count, seats_per_row, fare_pkr, title,
               student_discount_pct, early_bird_limit, early_bird_discount_pct, status
        FROM events WHERE id = ?
      `)
      .get(String(eventId || '')) as
      | {
          id: string;
          rows_count: number;
          seats_per_row: number;
          fare_pkr: number;
          title: string;
          student_discount_pct: number;
          early_bird_limit: number;
          early_bird_discount_pct: number;
          status: string;
        }
      | undefined;

    if (!event) {
      res.status(404).json({ error: 'Event not found.' });
      return;
    }
    if (event.status === 'cancelled') {
      res.status(400).json({ error: 'This event has been cancelled.' });
      return;
    }

    const validSeats = new Set(generateSeatCodes(event.rows_count, event.seats_per_row));
    const check = validatePassengerList(passengers, validSeats);
    if (!check.valid) {
      res.status(400).json({ error: check.errors[0], errors: check.errors });
      return;
    }

    const normalizedPassengers: AttendeeInput[] = (passengers as AttendeeInput[]).map((p) => ({
      fullName: p.fullName.trim(),
      cmsId: normalizeCmsId(p.cmsId),
      email: normalizeEmail(p.email),
      age: Number(p.age),
      seatNumber: p.seatNumber.trim().toUpperCase(),
      seatPreference: p.seatPreference,
      contactPhone: p.contactPhone.trim(),
    }));

    const dupStmt = db.prepare(`
      SELECT t.ticket_code
      FROM tickets t
      JOIN bookings b ON b.booking_ref = t.booking_ref
      WHERE t.event_id = ? AND t.passenger_cms_id = ? AND t.passenger_email = ? AND b.status = 'confirmed'
    `);
    const seatTakenStmt = db.prepare(`
      SELECT t.ticket_code
      FROM tickets t
      JOIN bookings b ON b.booking_ref = t.booking_ref
      WHERE t.event_id = ? AND t.seat_number = ? AND b.status = 'confirmed'
    `);

    for (let i = 0; i < normalizedPassengers.length; i++) {
      const p = normalizedPassengers[i];
      if (dupStmt.get(event.id, p.cmsId, p.email)) {
        res.status(409).json({
          error: `Ticket ${i + 1} (${p.cmsId} / ${p.email}) is already registered for this event.`,
        });
        return;
      }
      if (seatTakenStmt.get(event.id, p.seatNumber)) {
        res.status(409).json({
          error: `Seat ${p.seatNumber} was just booked by another user. Please choose another seat.`,
        });
        return;
      }
    }

    const ownerKey = makeTravelerPrimaryKey(req.user!.cmsId, req.user!.email);
    const lockResult = lockStore.acquireLocks(
      event.id,
      normalizedPassengers.map((p) => p.seatNumber),
      ownerKey
    );
    if (!lockResult.ok) {
      res.status(409).json({
        error: `Seat(s) ${lockResult.conflicts.join(', ')} are currently held by someone else.`,
      });
      return;
    }

    const bookingsCount = getEventBookingCount(event.id);
    const earlyBirdRemaining = Math.max(0, event.early_bird_limit - bookingsCount);
    const pricing = calculateFareBreakdown(event.fare_pkr, normalizedPassengers.length, {
      studentDiscountPct: event.student_discount_pct,
      earlyBirdRemaining,
      earlyBirdDiscountPct: event.early_bird_discount_pct,
    });

    const intentId = `PI-KHP-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
    const now = Date.now();

    paymentIntents.set(intentId, {
      intentId,
      ownerCmsId: req.user!.cmsId,
      ownerEmail: req.user!.email,
      eventId: event.id,
      passengers: normalizedPassengers,
      ...pricing,
      createdAt: now,
      expiresAt: now + 10 * 60 * 1000,
    });

    res.json({
      intentId,
      gatewayMode: process.env.PAYMENT_GATEWAY_MODE || 'sandbox',
      currency: 'PKR',
      ...pricing,
      expiresAt: now + 10 * 60 * 1000,
    });
  });

  // 10. Confirm Real-Time Payment & Issue Signed QR E-Tickets
  app.post('/api/payments/confirm', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const { intentId, paymentMethod, accountLast4, holderName, otpCode } = req.body ?? {};
      const intent = paymentIntents.get(String(intentId || ''));

      if (!intent) {
        res.status(404).json({ error: 'Payment session expired or not found. Please restart checkout.' });
        return;
      }

      if (intent.ownerCmsId !== req.user!.cmsId || intent.ownerEmail !== req.user!.email) {
        res.status(403).json({ error: 'Not authorized to confirm this payment session.' });
        return;
      }

      if (Date.now() > intent.expiresAt) {
        paymentIntents.delete(intent.intentId);
        res.status(410).json({ error: 'Payment session expired. Please re-select your seats.' });
        return;
      }

      const allowedMethods = ['Visa / Mastercard', 'JazzCash Wallet', 'EasyPaisa Wallet', 'IBA Campus Bank Pay'];
      const method = String(paymentMethod || '');
      if (!allowedMethods.includes(method)) {
        res.status(400).json({ error: 'Select a valid payment method.' });
        return;
      }

      const last4 = String(accountLast4 || '').replace(/\D/g, '').slice(-4);
      if (last4.length < 4) {
        res.status(400).json({ error: 'Enter valid payment account or card details.' });
        return;
      }

      if (!holderName || String(holderName).trim().length < 2) {
        res.status(400).json({ error: 'Account or cardholder name is required.' });
        return;
      }

      if (otpCode !== undefined && String(otpCode).trim().length > 0 && !/^\d{4,6}$/.test(String(otpCode).trim())) {
        res.status(400).json({ error: 'Verification code / MPIN must be 4 to 6 digits.' });
        return;
      }

      const bookingRef = nextBookingRef();
      const transactionId = `TXN-${Date.now().toString(36).toUpperCase()}-${crypto
        .randomBytes(2)
        .toString('hex')
        .toUpperCase()}`;
      const issuedAt = new Date().toISOString();

      const event = db
        .prepare('SELECT * FROM events WHERE id = ?')
        .get(intent.eventId) as Record<string, unknown>;

      const createdTickets: Array<Record<string, unknown>> = [];

      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(`
          INSERT INTO bookings (
            booking_ref, booker_cms_id, booker_email, event_id, ticket_count,
            subtotal_pkr, discount_pkr, discount_label, service_fee_pkr, total_pkr,
            payment_method, payment_last4, transaction_id, payment_status, status
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'paid', 'confirmed')
        `).run(
          bookingRef,
          intent.ownerCmsId,
          intent.ownerEmail,
          intent.eventId,
          intent.passengers.length,
          intent.subtotalPkr,
          intent.discountPkr,
          intent.discountLabel,
          intent.serviceFeePkr,
          intent.totalPkr,
          method,
          last4,
          transactionId
        );

        const upsertAttendee = db.prepare(`
          INSERT INTO attendee_profiles (cms_id, email, full_name, age, phone)
          VALUES (?, ?, ?, ?, ?)
          ON CONFLICT(cms_id, email) DO UPDATE SET
            full_name = excluded.full_name,
            age = excluded.age,
            phone = excluded.phone,
            updated_at = datetime('now')
        `);

        const insertTicket = db.prepare(`
          INSERT INTO tickets (
            ticket_code, booking_ref, event_id, passenger_cms_id, passenger_email,
            passenger_name, passenger_age, seat_number, seat_preference, contact_phone,
            qr_payload, qr_signature
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);

        for (let i = 0; i < intent.passengers.length; i++) {
          const p = intent.passengers[i];
          const ticketCode = `TKT-${crypto.randomBytes(3).toString('hex').toUpperCase()}-${i + 1}`;
          const signed = signQrPayload(
            {
              ticketCode,
              bookingRef,
              eventId: intent.eventId,
              cmsId: p.cmsId,
              email: p.email,
              seatNumber: p.seatNumber,
              issuedAt,
            },
            JWT_SECRET
          );

          upsertAttendee.run(p.cmsId, p.email, p.fullName, p.age, p.contactPhone);
          insertTicket.run(
            ticketCode,
            bookingRef,
            intent.eventId,
            p.cmsId,
            p.email,
            p.fullName,
            p.age,
            p.seatNumber,
            p.seatPreference,
            p.contactPhone,
            signed.payloadString,
            signed.signature
          );

          createdTickets.push({
            ticket_code: ticketCode,
            booking_ref: bookingRef,
            event_id: intent.eventId,
            passenger_cms_id: p.cmsId,
            passenger_email: p.email,
            passenger_name: p.fullName,
            passenger_age: p.age,
            seat_number: p.seatNumber,
            seat_preference: p.seatPreference,
            contact_phone: p.contactPhone,
            qr_payload: signed.payloadString,
            qr_signature: signed.signature,
            checked_in: 0,
            booking_status: 'confirmed',
          });
        }

        db.exec('COMMIT');
      } catch (txErr) {
        db.exec('ROLLBACK');
        const msg = txErr instanceof Error ? txErr.message : '';
        if (msg.includes('UNIQUE constraint failed: tickets.event_id, tickets.passenger_cms_id')) {
          res.status(409).json({
            error: 'One of the attendees (CMS ID + @iba-suk.edu.pk email) already holds a confirmed ticket for this event.',
          });
          return;
        }
        if (msg.includes('UNIQUE constraint failed: tickets.event_id, tickets.seat_number')) {
          res.status(409).json({
            error: 'One of the selected seats was just booked by another student. Please choose another seat.',
          });
          return;
        }
        throw txErr;
      }

      lockStore.releaseOwnerLocks(
        intent.eventId,
        makeTravelerPrimaryKey(intent.ownerCmsId, intent.ownerEmail)
      );
      paymentIntents.delete(intent.intentId);

      const ticketsWithQr = await Promise.all(
        createdTickets.map(async (t) => ({
          ...t,
          qr_data_url: await QRCode.toDataURL(String(t.qr_payload), {
            errorCorrectionLevel: 'M',
            margin: 1,
            width: 220,
            color: { dark: '#2D1B24', light: '#FFFFFF' },
          }),
        }))
      );

      res.status(201).json({
        booking: {
          booking_ref: bookingRef,
          booker_cms_id: intent.ownerCmsId,
          booker_email: intent.ownerEmail,
          event_id: intent.eventId,
          ticket_count: intent.passengers.length,
          subtotal_pkr: intent.subtotalPkr,
          discount_pkr: intent.discountPkr,
          discount_label: intent.discountLabel,
          service_fee_pkr: intent.serviceFeePkr,
          total_pkr: intent.totalPkr,
          payment_method: method,
          payment_last4: last4,
          transaction_id: transactionId,
          payment_status: 'paid',
          status: 'confirmed',
          created_at: issuedAt,
        },
        event,
        tickets: ticketsWithQr,
      });
    } catch (err) {
      console.error('Payment confirm error:', err);
      res.status(500).json({ error: 'Unable to complete payment right now.' });
    }
  });

  // 11. Fetch User's Ticket Wallet (Upcoming & Past/Cancelled)
  app.get('/api/bookings', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const c = req.user!.cmsId;
      const e = req.user!.email;

      const ticketRows = db
        .prepare(`
          SELECT
            t.*,
            b.transaction_id, b.payment_method, b.payment_last4, b.payment_status,
            b.total_pkr, b.subtotal_pkr, b.discount_pkr, b.discount_label, b.service_fee_pkr,
            b.ticket_count, b.status AS booking_status,
            b.booker_cms_id, b.booker_email,
            ev.code AS event_code, ev.title AS event_title, ev.category AS event_category,
            ev.venue, ev.hall, ev.event_date, ev.event_time,
            ev.fare_pkr, ev.organizer, ev.status AS event_status
          FROM tickets t
          JOIN bookings b ON b.booking_ref = t.booking_ref
          JOIN events ev ON ev.id = t.event_id
          WHERE (b.booker_cms_id = ? AND b.booker_email = ?)
             OR (t.passenger_cms_id = ? AND t.passenger_email = ?)
          ORDER BY t.created_at DESC
        `)
        .all(c, e, c, e) as Array<Record<string, unknown>>;

      const enriched = await Promise.all(
        ticketRows.map(async (row) => ({
          ...row,
          qr_data_url: await QRCode.toDataURL(String(row.qr_payload), {
            errorCorrectionLevel: 'M',
            margin: 1,
            width: 220,
            color: { dark: '#2D1B24', light: '#FFFFFF' },
          }),
        }))
      );

      res.json({ tickets: enriched });
    } catch (err) {
      console.error('Fetch bookings error:', err);
      res.status(500).json({ error: 'Unable to fetch event tickets.' });
    }
  });

  // 12. Scan Entry — Gate QR Code Verification & Check-In (staff or admin)
  app.post('/api/tickets/verify', requireAuth, requireRole(['staff', 'admin']), (req: AuthedRequest, res) => {
    try {
      const { codeOrPayload, markCheckedIn } = req.body ?? {};
      const input = String(codeOrPayload || '').trim();

      if (!input) {
        res.status(400).json({ error: 'Enter a Ticket Code or paste a QR payload to verify.' });
        return;
      }

      let ticketCode = input.toUpperCase();
      let suppliedSig: string | null = null;

      if (input.startsWith('{')) {
        try {
          const parsedPayload = JSON.parse(input) as Record<string, unknown>;
          ticketCode = String(parsedPayload.ticketCode || '').toUpperCase();
          suppliedSig = typeof parsedPayload.sig === 'string' ? parsedPayload.sig : null;
        } catch {
          res.status(400).json({ error: 'Malformed QR JSON payload.' });
          return;
        }
      }

      const row = db
        .prepare(`
          SELECT
            t.*,
            b.transaction_id, b.payment_method, b.payment_status, b.total_pkr,
            b.status AS booking_status,
            ev.code AS event_code, ev.title AS event_title, ev.category AS event_category,
            ev.venue, ev.hall, ev.event_date, ev.event_time,
            ev.organizer, ev.status AS event_status
          FROM tickets t
          JOIN bookings b ON b.booking_ref = t.booking_ref
          JOIN events ev ON ev.id = t.event_id
          WHERE t.ticket_code = ?
        `)
        .get(ticketCode) as Record<string, unknown> | undefined;

      if (!row) {
        res.status(404).json({ valid: false, error: 'Event pass not found in SIBA IET Khairpur registry.' });
        return;
      }

      if (row.event_status === 'cancelled' || row.booking_status === 'cancelled') {
        res.status(400).json({ valid: false, error: 'This ticket belongs to a cancelled event or booking.' });
        return;
      }

      let signatureValid = false;
      try {
        const storedPayload = JSON.parse(String(row.qr_payload)) as {
          ticketCode: string;
          bookingRef: string;
          eventId: string;
          cmsId: string;
          email: string;
          seatNumber: string;
          issuedAt: string;
          sig: string;
        };
        const sigToCheck = suppliedSig ?? storedPayload.sig;
        signatureValid =
          storedPayload.sig === 'seed-initial-seat'
            ? sigToCheck === 'seed-initial-seat'
            : verifyQrSignature(storedPayload, sigToCheck, JWT_SECRET);
      } catch {
        signatureValid = false;
      }

      if (!signatureValid) {
        res.status(400).json({
          valid: false,
          error: 'QR cryptographic signature mismatch — ticket may have been tampered with.',
        });
        return;
      }

      let checkedIn = Number(row.checked_in) === 1;
      let checkedInAt = row.checked_in_at ? String(row.checked_in_at) : null;

      if (markCheckedIn && !checkedIn) {
        checkedInAt = new Date().toISOString();
        db.prepare('UPDATE tickets SET checked_in = 1, checked_in_at = ? WHERE ticket_code = ?').run(
          checkedInAt,
          ticketCode
        );
        checkedIn = true;
      }

      res.json({
        valid: true,
        signatureVerified: true,
        ticket: {
          ...row,
          checked_in: checkedIn ? 1 : 0,
          checked_in_at: checkedInAt,
        },
      });
    } catch (err) {
      console.error('Verify ticket error:', err);
      res.status(500).json({ error: 'Verification failed.' });
    }
  });

  // =========================================================================
  // 13. ADMIN PORTAL API (Strictly Protected by requireAuth + admin role)
  // =========================================================================

  // Create Event
  app.post('/api/admin/events', requireAuth, requireRole(['admin']), (req: AuthedRequest, res) => {
    try {
      const {
        title,
        venue,
        dateTime,
        category,
        organizer,
        studentDiscountPct,
        earlyBirdLimit,
        earlyBirdDiscountPct,
        rowsCount,
        seatsPerRow,
        price,
        description,
      } = req.body ?? {};

      const cleanTitle = String(title || '').trim();
      const cleanVenue = String(venue || '').trim();
      const cleanOrganizer = String(organizer || '').trim() || 'SIBA IET Khairpur';
      const cleanCategory = (ALLOWED_EVENT_CATEGORIES as readonly string[]).includes(String(category || ''))
        ? String(category)
        : 'General';

      if (cleanTitle.length < 2) {
        res.status(400).json({ error: 'Event title is required.' });
        return;
      }
      if (cleanVenue.length < 2) {
        res.status(400).json({ error: 'Event venue is required.' });
        return;
      }

      const rawDt = String(dateTime || '').trim();
      let eventDate = '2026-12-20';
      let eventTime = '5:00 PM';
      if (rawDt.includes('T')) {
        const [dPart, tPart] = rawDt.split('T');
        eventDate = dPart;
        const [hhStr, mmStr] = tPart.split(':');
        const hh = Number(hhStr);
        const mm = mmStr || '00';
        const period = hh >= 12 ? 'PM' : 'AM';
        const hr12 = hh % 12 === 0 ? 12 : hh % 12;
        eventTime = `${hr12}:${mm} ${period}`;
      } else if (rawDt) {
        eventDate = rawDt;
      }

      const rCount = Math.max(1, Math.min(20, Math.floor(Number(rowsCount) || 5)));
      const sPerRow = Math.max(1, Math.min(16, Math.floor(Number(seatsPerRow) || 10)));
      const farePkr = Math.max(0, Math.round(Number(price) || 0));
      const stuDisc = Math.max(0, Math.min(90, Math.round(Number(studentDiscountPct) || 0)));
      const ebLimit = Math.max(0, Math.floor(Number(earlyBirdLimit) || 0));
      const ebDisc = Math.max(0, Math.min(90, Math.round(Number(earlyBirdDiscountPct) || 0)));

      const id = `evt-${crypto.randomBytes(4).toString('hex')}`;
      const code = `SIBA-EV-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;

      db.prepare(`
        INSERT INTO events (
          id, code, title, category, venue, hall,
          event_date, event_time, fare_pkr, rows_count, seats_per_row, total_seats,
          organizer, description, student_discount_pct, early_bird_limit,
          early_bird_discount_pct, is_featured, status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'scheduled')
      `).run(
        id,
        code,
        cleanTitle,
        cleanCategory,
        cleanVenue,
        cleanVenue,
        eventDate,
        eventTime,
        farePkr,
        rCount,
        sPerRow,
        rCount * sPerRow,
        cleanOrganizer,
        String(description || '').trim() || `Campus ${cleanCategory.toLowerCase()} organized by ${cleanOrganizer} at ${cleanVenue}.`,
        stuDisc,
        ebLimit,
        ebDisc
      );

      const created = db.prepare('SELECT * FROM events WHERE id = ?').get(id) as Record<string, unknown>;
      res.status(201).json({ event: enrichEventRow(created, 0, 0) });
    } catch (err) {
      console.error('Admin create event error:', err);
      res.status(500).json({ error: 'Unable to create event.' });
    }
  });

  // Edit Event
  app.put('/api/admin/events/:id', requireAuth, requireRole(['admin']), (req: AuthedRequest, res) => {
    try {
      const existing = db.prepare('SELECT * FROM events WHERE id = ?').get(req.params.id) as
        | Record<string, unknown>
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Event not found.' });
        return;
      }

      const {
        title,
        venue,
        eventDate,
        eventTime,
        category,
        organizer,
        farePkr,
        studentDiscountPct,
        earlyBirdLimit,
        earlyBirdDiscountPct,
      } = req.body ?? {};

      const cleanTitle = String(title ?? existing.title).trim();
      const cleanVenue = String(venue ?? existing.venue).trim();
      const cleanOrganizer = String(organizer ?? existing.organizer).trim();
      const cleanCategory = (ALLOWED_EVENT_CATEGORIES as readonly string[]).includes(String(category ?? existing.category))
        ? String(category ?? existing.category)
        : String(existing.category);
      const nextFare = Math.max(0, Math.round(Number(farePkr ?? existing.fare_pkr)));
      const nextStuDisc = Math.max(0, Math.min(90, Math.round(Number(studentDiscountPct ?? existing.student_discount_pct))));
      const nextEbLimit = Math.max(0, Math.floor(Number(earlyBirdLimit ?? existing.early_bird_limit)));
      const nextEbDisc = Math.max(0, Math.min(90, Math.round(Number(earlyBirdDiscountPct ?? existing.early_bird_discount_pct))));

      db.prepare(`
        UPDATE events
        SET title = ?, venue = ?, hall = ?, event_date = ?, event_time = ?,
            category = ?, organizer = ?, fare_pkr = ?,
            student_discount_pct = ?, early_bird_limit = ?, early_bird_discount_pct = ?
        WHERE id = ?
      `).run(
        cleanTitle,
        cleanVenue,
        cleanVenue,
        String(eventDate ?? existing.event_date).trim(),
        String(eventTime ?? existing.event_time).trim(),
        cleanCategory,
        cleanOrganizer,
        nextFare,
        nextStuDisc,
        nextEbLimit,
        nextEbDisc,
        req.params.id
      );

      const updated = db.prepare('SELECT * FROM events WHERE id = ?').get(req.params.id) as Record<string, unknown>;
      const bookedRow = db
        .prepare(`SELECT COUNT(*) AS cnt FROM tickets t JOIN bookings b ON b.booking_ref = t.booking_ref WHERE t.event_id = ? AND b.status = 'confirmed'`)
        .get(req.params.id) as { cnt: number };
      res.json({ event: enrichEventRow(updated, bookedRow?.cnt || 0, getEventBookingCount(req.params.id)) });
    } catch (err) {
      console.error('Admin edit event error:', err);
      res.status(500).json({ error: 'Unable to update event.' });
    }
  });

  // Cancel Event
  app.post('/api/admin/events/:id/cancel', requireAuth, requireRole(['admin']), (req: AuthedRequest, res) => {
    const existing = db.prepare('SELECT id FROM events WHERE id = ?').get(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Event not found.' });
      return;
    }
    db.prepare(`UPDATE events SET status = 'cancelled' WHERE id = ?`).run(req.params.id);
    db.prepare(`UPDATE bookings SET status = 'cancelled' WHERE event_id = ?`).run(req.params.id);
    res.json({ cancelled: true });
  });

  // Delete Event
  app.delete('/api/admin/events/:id', requireAuth, requireRole(['admin']), (req: AuthedRequest, res) => {
    const existing = db.prepare('SELECT id FROM events WHERE id = ?').get(req.params.id);
    if (!existing) {
      res.status(404).json({ error: 'Event not found.' });
      return;
    }
    db.prepare('DELETE FROM events WHERE id = ?').run(req.params.id);
    res.json({ deleted: true });
  });

  // Event Sales Stats
  app.get('/api/admin/events/:id/stats', requireAuth, requireRole(['admin']), (req: AuthedRequest, res) => {
    const event = db.prepare('SELECT * FROM events WHERE id = ?').get(req.params.id) as
      | Record<string, unknown>
      | undefined;
    if (!event) {
      res.status(404).json({ error: 'Event not found.' });
      return;
    }

    const bookingStats = db
      .prepare(`
        SELECT COUNT(*) AS bookingsCount,
               COALESCE(SUM(subtotal_pkr), 0) AS grossPkr,
               COALESCE(SUM(discount_pkr), 0) AS totalDiscountPkr,
               COALESCE(SUM(total_pkr), 0) AS netRevenuePkr
        FROM bookings
        WHERE event_id = ? AND status = 'confirmed'
      `)
      .get(req.params.id) as {
        bookingsCount: number;
        grossPkr: number;
        totalDiscountPkr: number;
        netRevenuePkr: number;
      };

    const ticketStats = db
      .prepare(`
        SELECT COUNT(*) AS seatsSold,
               COALESCE(SUM(CASE WHEN t.checked_in = 1 THEN 1 ELSE 0 END), 0) AS checkedInCount
        FROM tickets t
        JOIN bookings b ON b.booking_ref = t.booking_ref
        WHERE t.event_id = ? AND b.status = 'confirmed'
      `)
      .get(req.params.id) as { seatsSold: number; checkedInCount: number };

    res.json({
      stats: {
        eventId: event.id,
        title: event.title,
        capacity: Number(event.total_seats),
        seatsSold: ticketStats.seatsSold || 0,
        checkedInCount: ticketStats.checkedInCount || 0,
        bookingsCount: bookingStats.bookingsCount || 0,
        grossPkr: bookingStats.grossPkr || 0,
        totalDiscountPkr: bookingStats.totalDiscountPkr || 0,
        netRevenuePkr: bookingStats.netRevenuePkr || 0,
        earlyBirdRemaining: Math.max(0, Number(event.early_bird_limit || 0) - (bookingStats.bookingsCount || 0)),
      },
    });
  });

  // Download Attendance CSV
  app.get('/api/admin/events/:id/attendance.csv', requireAuth, requireRole(['admin']), (req: AuthedRequest, res) => {
    const event = db.prepare('SELECT id, title FROM events WHERE id = ?').get(req.params.id) as
      | { id: string; title: string }
      | undefined;
    if (!event) {
      res.status(404).json({ error: 'Event not found.' });
      return;
    }

    const rows = db
      .prepare(`
        SELECT t.ticket_code, t.booking_ref, t.seat_number, t.seat_preference,
               t.passenger_name, t.passenger_cms_id, t.passenger_email,
               t.passenger_age, t.contact_phone, t.checked_in, t.checked_in_at
        FROM tickets t
        JOIN bookings b ON b.booking_ref = t.booking_ref
        WHERE t.event_id = ? AND b.status = 'confirmed'
        ORDER BY t.seat_number ASC
      `)
      .all(req.params.id) as Array<Record<string, unknown>>;

    const headers = [
      'Ticket Code',
      'Booking Ref',
      'Seat',
      'Section Preference',
      'Attendee Name',
      'CMS ID',
      'IBA Email',
      'Age',
      'Contact Phone',
      'Checked In',
      'Checked In At',
    ];

    const csvLines = [
      headers.map(escapeCsvCell).join(','),
      ...rows.map((r) =>
        [
          r.ticket_code,
          r.booking_ref,
          r.seat_number,
          r.seat_preference,
          r.passenger_name,
          r.passenger_cms_id,
          r.passenger_email,
          r.passenger_age,
          r.contact_phone,
          Number(r.checked_in) === 1 ? 'Yes' : 'No',
          r.checked_in_at || '',
        ]
          .map(escapeCsvCell)
          .join(',')
      ),
    ];

    const safeFile = event.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="attendance-${safeFile}.csv"`);
    res.send(csvLines.join('\n'));
  });

  // Give Entry-Staff Access
  app.post('/api/admin/staff', requireAuth, requireRole(['admin']), (req: AuthedRequest, res) => {
    const email = normalizeEmail(String(req.body?.email || ''));
    if (!isValidIbaIetEmail(email)) {
      res.status(400).json({ error: 'Enter a registered @iba-suk.edu.pk email address.' });
      return;
    }

    const target = db
      .prepare('SELECT cms_id, email, full_name, role FROM users WHERE email = ?')
      .get(email) as { cms_id: string; email: string; full_name: string; role: string } | undefined;

    if (!target) {
      res.status(404).json({ error: 'No registered IBA IET user found with that @iba-suk.edu.pk email.' });
      return;
    }

    if (target.role === 'admin') {
      res.json({
        message: `${target.full_name} (${target.email}) is already an Admin and has Scan entry access.`,
        user: target,
      });
      return;
    }

    db.prepare(`UPDATE users SET role = 'staff', updated_at = datetime('now') WHERE cms_id = ? AND email = ?`).run(
      target.cms_id,
      target.email
    );

    res.json({
      message: `${target.full_name} (${target.email}) now has entry-staff Scan entry access.`,
      user: { ...target, role: 'staff' },
    });
  });

  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SIBA IET KHP Event Portal listening on http://0.0.0.0:${PORT}`);
  });
}

createApp();
