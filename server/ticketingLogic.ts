import crypto from 'node:crypto';

export const ALLOWED_CAMPUS_DOMAINS = ['iba-suk.edu.pk'] as const;

export const ALLOWED_SEAT_PREFERENCES = [
  'Front Row',
  'Center Hall',
  'VIP Balcony',
  'Standard Seating',
] as const;

export const ALLOWED_EVENT_CATEGORIES = [
  'General',
  'Seminar',
  'Exhibition',
  'Workshop',
  'Competition',
  'Cultural',
] as const;

export type SeatPreference = (typeof ALLOWED_SEAT_PREFERENCES)[number];

export interface AttendeeInput {
  fullName: string;
  cmsId: string;
  email: string;
  age: number;
  seatNumber: string;
  seatPreference: string;
  contactPhone: string;
}

export function normalizeCmsId(cmsId: string): string {
  return cmsId.trim().toUpperCase();
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function makeTravelerPrimaryKey(cmsId: string, email: string): string {
  return `${normalizeCmsId(cmsId)}::${normalizeEmail(email)}`;
}

export function isValidIbaIetEmail(email: string): boolean {
  const normalized = normalizeEmail(email);
  const parts = normalized.split('@');
  if (parts.length !== 2) return false;
  const [localPart, domain] = parts;
  if (!localPart || !/^[a-z0-9._-]+$/.test(localPart)) return false;
  return (ALLOWED_CAMPUS_DOMAINS as readonly string[]).includes(domain);
}

export function isValidCmsId(cmsId: string): boolean {
  const normalized = normalizeCmsId(cmsId);
  return (
    /^[A-Z0-9]{2,6}(-[A-Z0-9]{2,6}){1,2}$/.test(normalized) ||
    /^\d{5,10}$/.test(normalized)
  );
}

export function isValidPhone(phone: string): boolean {
  const cleaned = phone.replace(/[\s-]/g, '');
  return /^(\+92|0)?3\d{9}$/.test(cleaned) || /^\+?\d{10,14}$/.test(cleaned);
}

/**
 * Generates auditorium seat codes matching the SIBA IET KHP stage layout:
 * Row letter + seat index (e.g., A1..A10, B1..B10, ..., L1..L10).
 */
export function generateSeatCodes(rowsCount: number, seatsPerRow: number): string[] {
  const safeRows = Math.max(1, Math.min(20, Math.floor(rowsCount)));
  const safeCols = Math.max(1, Math.min(16, Math.floor(seatsPerRow)));
  const seats: string[] = [];
  for (let r = 0; r < safeRows; r++) {
    const rowLetter = String.fromCharCode(65 + r);
    for (let c = 1; c <= safeCols; c++) {
      seats.push(`${rowLetter}${c}`);
    }
  }
  return seats;
}

export function validatePassengerList(
  passengers: AttendeeInput[],
  validSeatCodes: Set<string>
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (!Array.isArray(passengers) || passengers.length < 1 || passengers.length > 4) {
    return { valid: false, errors: ['You can book between 1 and 4 event tickets per transaction.'] };
  }

  const seenPrimaryKeys = new Set<string>();
  const seenSeats = new Set<string>();

  passengers.forEach((p, idx) => {
    const label = `Ticket ${idx + 1}`;
    if (!p.fullName || p.fullName.trim().length < 2) {
      errors.push(`${label}: Attendee full name is required.`);
    }
    const cms = normalizeCmsId(p.cmsId || '');
    const email = normalizeEmail(p.email || '');
    if (!isValidCmsId(cms)) {
      errors.push(`${label}: Enter a valid IBA IET Khairpur CMS ID (e.g., 023-22-0145).`);
    }
    if (!isValidIbaIetEmail(email)) {
      errors.push(`${label}: Must use an official IBA university email ending in @iba-suk.edu.pk.`);
    }
    const ageNum = Number(p.age);
    if (!Number.isInteger(ageNum) || ageNum < 16 || ageNum > 80) {
      errors.push(`${label}: Age must be a whole number between 16 and 80.`);
    }
    if (!isValidPhone(p.contactPhone || '')) {
      errors.push(`${label}: Enter a valid contact number (e.g., 0300-1234567).`);
    }
    if (!(ALLOWED_SEAT_PREFERENCES as readonly string[]).includes(p.seatPreference)) {
      errors.push(`${label}: Select a valid hall seating preference.`);
    }
    const seat = (p.seatNumber || '').trim().toUpperCase();
    if (!validSeatCodes.has(seat)) {
      errors.push(`${label}: Seat ${seat || '(none)'} is invalid for this event.`);
    } else if (seenSeats.has(seat)) {
      errors.push(`${label}: Duplicate seat ${seat} selected.`);
    } else {
      seenSeats.add(seat);
    }

    if (cms && email) {
      const pk = makeTravelerPrimaryKey(cms, email);
      if (seenPrimaryKeys.has(pk)) {
        errors.push(
          `${label}: Duplicate attendee identity (${cms} / ${email}). Each ticket must have a unique CMS ID and @iba-suk.edu.pk email.`
        );
      } else {
        seenPrimaryKeys.add(pk);
      }
    }
  });

  return { valid: errors.length === 0, errors };
}

export interface DiscountOptions {
  studentDiscountPct?: number;
  earlyBirdRemaining?: number;
  earlyBirdDiscountPct?: number;
}

export function calculateFareBreakdown(
  unitFarePkr: number,
  ticketCount: number,
  discounts: DiscountOptions = {}
): {
  subtotalPkr: number;
  discountPct: number;
  discountPkr: number;
  discountLabel: string;
  serviceFeePkr: number;
  totalPkr: number;
} {
  const subtotalPkr = Math.max(0, Math.round(unitFarePkr * ticketCount));
  const earlyBirdActive =
    (discounts.earlyBirdRemaining || 0) > 0 && (discounts.earlyBirdDiscountPct || 0) > 0;
  const ebPct = earlyBirdActive ? Math.min(90, Math.max(0, discounts.earlyBirdDiscountPct || 0)) : 0;
  const stuPct = Math.min(90, Math.max(0, discounts.studentDiscountPct || 0));

  let discountPct = 0;
  let discountLabel = '';
  if (ebPct > 0 && ebPct >= stuPct) {
    discountPct = ebPct;
    discountLabel = `Early bird (${ebPct}% off)`;
  } else if (stuPct > 0) {
    discountPct = stuPct;
    discountLabel = `Student/faculty (${stuPct}% off)`;
  }

  const discountPkr = Math.round((subtotalPkr * discountPct) / 100);
  const netFare = Math.max(0, subtotalPkr - discountPkr);
  const serviceFeePkr = netFare > 0 ? ticketCount * 25 : 0;

  return {
    subtotalPkr,
    discountPct,
    discountPkr,
    discountLabel,
    serviceFeePkr,
    totalPkr: netFare + serviceFeePkr,
  };
}

export interface SignedQrData {
  ticketCode: string;
  bookingRef: string;
  eventId: string;
  cmsId: string;
  email: string;
  seatNumber: string;
  issuedAt: string;
}

export function signQrPayload(data: SignedQrData, secret: string): {
  payloadString: string;
  signature: string;
} {
  const canonical = [
    data.ticketCode,
    data.bookingRef,
    data.eventId,
    normalizeCmsId(data.cmsId),
    normalizeEmail(data.email),
    data.seatNumber.toUpperCase(),
    data.issuedAt,
  ].join('|');

  const signature = crypto
    .createHmac('sha256', secret)
    .update(canonical)
    .digest('hex')
    .slice(0, 24);

  const payloadString = JSON.stringify({ ...data, sig: signature });
  return { payloadString, signature };
}

export function verifyQrSignature(
  data: SignedQrData,
  signature: string,
  secret: string
): boolean {
  if (!signature || typeof signature !== 'string') return false;
  const expected = signQrPayload(data, secret).signature;
  const sigBuf = Buffer.from(signature, 'utf8');
  const expBuf = Buffer.from(expected, 'utf8');
  if (sigBuf.length !== expBuf.length) return false;
  return crypto.timingSafeEqual(sigBuf, expBuf);
}

export interface SeatLockRecord {
  eventId: string;
  seatNumber: string;
  ownerKey: string;
  expiresAt: number;
}

export class SeatLockStore {
  private locks = new Map<string, SeatLockRecord>();
  private readonly ttlMs: number;

  constructor(ttlMs = 10 * 60 * 1000) {
    this.ttlMs = ttlMs;
  }

  private key(eventId: string, seatNumber: string): string {
    return `${eventId}::${seatNumber.toUpperCase()}`;
  }

  pruneExpired(now = Date.now()): void {
    for (const [k, rec] of this.locks.entries()) {
      if (rec.expiresAt <= now) {
        this.locks.delete(k);
      }
    }
  }

  getActiveLocksForEvent(eventId: string, now = Date.now()): SeatLockRecord[] {
    this.pruneExpired(now);
    const list: SeatLockRecord[] = [];
    for (const rec of this.locks.values()) {
      if (rec.eventId === eventId && rec.expiresAt > now) {
        list.push(rec);
      }
    }
    return list;
  }

  acquireLocks(
    eventId: string,
    seatNumbers: string[],
    ownerKey: string,
    now = Date.now()
  ): { ok: boolean; conflicts: string[]; expiresAt: number } {
    this.pruneExpired(now);
    const normalizedSeats = seatNumbers.map((s) => s.trim().toUpperCase());
    const conflicts: string[] = [];

    for (const seat of normalizedSeats) {
      const existing = this.locks.get(this.key(eventId, seat));
      if (existing && existing.ownerKey !== ownerKey && existing.expiresAt > now) {
        conflicts.push(seat);
      }
    }

    if (conflicts.length > 0) {
      return { ok: false, conflicts, expiresAt: now };
    }

    for (const [k, rec] of this.locks.entries()) {
      if (
        rec.eventId === eventId &&
        rec.ownerKey === ownerKey &&
        !normalizedSeats.includes(rec.seatNumber)
      ) {
        this.locks.delete(k);
      }
    }

    const expiresAt = now + this.ttlMs;
    for (const seat of normalizedSeats) {
      this.locks.set(this.key(eventId, seat), {
        eventId,
        seatNumber: seat,
        ownerKey,
        expiresAt,
      });
    }

    return { ok: true, conflicts: [], expiresAt };
  }

  releaseOwnerLocks(eventId: string, ownerKey: string): void {
    for (const [k, rec] of this.locks.entries()) {
      if (rec.eventId === eventId && rec.ownerKey === ownerKey) {
        this.locks.delete(k);
      }
    }
  }
}

export function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
