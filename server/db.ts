import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import bcrypt from 'bcryptjs';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'siba_iet_portal.db');
const SCHEMA_PATH = path.resolve(process.cwd(), 'db', 'schema.sql');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

export const db = new DatabaseSync(DB_PATH);

export function initializeDatabase(): void {
  const schemaSql = fs.readFileSync(SCHEMA_PATH, 'utf8');
  db.exec(schemaSql);
  seedInitialData();
  seedEnvAdminIfConfigured();
}

function seedEnvAdminIfConfigured(): void {
  const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || '';
  const adminCms = (process.env.ADMIN_CMS_ID || 'ADMIN-KHP-001').trim().toUpperCase();
  if (!adminEmail || adminPassword.length < 6) return;

  const exists = db
    .prepare('SELECT cms_id FROM users WHERE email = ? OR cms_id = ?')
    .get(adminEmail, adminCms);
  if (exists) return;

  const hash = bcrypt.hashSync(adminPassword, 10);
  db.prepare(`
    INSERT INTO users (
      cms_id, email, password_hash, full_name, department, semester,
      age, phone, role
    ) VALUES (?, ?, ?, 'Portal Admin', 'Faculty / Staff', 'Faculty / Staff', 30, '0300-0000000', 'admin')
  `).run(adminCms, adminEmail, hash);

  db.prepare(`
    INSERT OR IGNORE INTO attendee_profiles (cms_id, email, full_name, age, phone)
    VALUES (?, ?, 'Portal Admin', 30, '0300-0000000')
  `).run(adminCms, adminEmail);
}

function seedInitialData(): void {
  // 1. Seed verified demo IBA IET Khairpur accounts (@iba-suk.edu.pk)
  const userCount = db.prepare('SELECT COUNT(*) AS count FROM users').get() as { count: number };
  if (userCount.count === 0) {
    const hash = bcrypt.hashSync('Campus@2026', 10);
    const insertUser = db.prepare(`
      INSERT INTO users (
        cms_id, email, password_hash, full_name, department, semester,
        age, phone, role
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const insertAttendee = db.prepare(`
      INSERT OR IGNORE INTO attendee_profiles (
        cms_id, email, full_name, age, phone
      ) VALUES (?, ?, ?, ?, ?)
    `);

    // Primary demo student account
    insertUser.run(
      '023-22-0104',
      'ayesha.memon@iba-suk.edu.pk',
      hash,
      'Ayesha Memon',
      'BS Computer Science',
      'Semester 6',
      21,
      '0300-7412589',
      'student'
    );
    insertAttendee.run(
      '023-22-0104',
      'ayesha.memon@iba-suk.edu.pk',
      'Ayesha Memon',
      21,
      '0300-7412589'
    );

    // Peer student (used for 1 pre-sold seat E7 on DLD Exhibition so Early-bird shows 9 left)
    insertUser.run(
      '023-22-0188',
      'rabia.shaikh@iba-suk.edu.pk',
      hash,
      'Rabia Shaikh',
      'BS Computer Science',
      'Semester 6',
      21,
      '0333-4518920',
      'student'
    );
    insertAttendee.run(
      '023-22-0188',
      'rabia.shaikh@iba-suk.edu.pk',
      'Rabia Shaikh',
      21,
      '0333-4518920'
    );
  }

  // 2. Seed SIBA IET KHP Events (matching screenshots: DLD Exhibition featured + campus catalog)
  const eventCount = db
    .prepare('SELECT COUNT(*) AS count FROM events')
    .get() as { count: number };

  if (eventCount.count === 0) {
    const insertEvent = db.prepare(`
      INSERT INTO events (
        id, code, title, category, venue, hall,
        event_date, event_time, fare_pkr, rows_count, seats_per_row, total_seats,
        organizer, description, student_discount_pct, early_bird_limit,
        early_bird_discount_pct, is_featured, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    const seedEvents = [
      [
        'evt-dld-expo-01',
        'SIBA-EV-101',
        'DLD Exhibition',
        'General',
        'Fab Lab',
        'Fab Lab Main Floor',
        '2026-12-10',
        '5:00 PM',
        2000,
        12,
        10,
        120,
        'Department of CS',
        'Annual Digital Logic Design hardware showcase featuring FPGA demonstrators, logic gate prototypes, and live judging at SIBA IET Khairpur Fab Lab.',
        10,
        10,
        35,
        1,
        'scheduled',
      ],
      [
        'evt-tech-sym-02',
        'SIBA-EV-102',
        'Emerging Tech & AI Seminar',
        'Seminar',
        'Main Auditorium',
        'Keynote Hall A',
        '2026-12-14',
        '11:00 AM',
        500,
        6,
        10,
        60,
        'Department of AI & Data Science',
        'Campus seminar covering applied machine learning, robotics showcases, and industry Q&A panels for IBA IET Khairpur students and faculty.',
        15,
        8,
        20,
        0,
        'scheduled',
      ],
      [
        'evt-codefest-03',
        'SIBA-EV-103',
        'Khairpur CodeFest Hackathon',
        'Competition',
        'CS Computing Complex',
        'Arena Hall C',
        '2026-12-18',
        '6:00 PM',
        800,
        5,
        10,
        50,
        'ACM & IEEE Student Chapter',
        'Competitive programming sprint and full-stack product build with live faculty evaluation and campus awards.',
        10,
        6,
        25,
        0,
        'scheduled',
      ],
      [
        'evt-cultural-04',
        'SIBA-EV-104',
        'Annual Cultural & Qawwali Night',
        'Cultural',
        'Open-Air Amphitheater',
        'Main Courtyard Stage',
        '2026-12-22',
        '7:30 PM',
        1200,
        8,
        10,
        80,
        'IBA IET Literary & Cultural Society',
        'Evening celebration of Sindhi heritage, live Sufi Qawwali performance, student theater, and campus courtyard showcase.',
        0,
        12,
        15,
        0,
        'scheduled',
      ],
    ];

    for (const row of seedEvents) {
      insertEvent.run(...row);
    }

    // Seed 1 confirmed booking on DLD Exhibition (Seat E7) so Early bird shows "9 discounted booking(s) left, 35% off"
    db.prepare(`
      INSERT INTO bookings (
        booking_ref, booker_cms_id, booker_email, event_id, ticket_count,
        subtotal_pkr, discount_pkr, discount_label, service_fee_pkr, total_pkr,
        payment_method, payment_last4, transaction_id, payment_status, status
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'paid', 'confirmed')
    `).run(
      'BK-1',
      '023-22-0188',
      'rabia.shaikh@iba-suk.edu.pk',
      'evt-dld-expo-01',
      1,
      2000,
      700,
      'Early bird (35% off)',
      25,
      1325,
      'IBA Campus Bank Pay',
      '4242',
      'TXN-SEED-0001'
    );

    const seedPayload = JSON.stringify({
      ticketCode: 'TKT-DLD001-1',
      bookingRef: 'BK-1',
      eventId: 'evt-dld-expo-01',
      cmsId: '023-22-0188',
      email: 'rabia.shaikh@iba-suk.edu.pk',
      seatNumber: 'E7',
      issuedAt: '2026-12-03T12:00:00.000Z',
      sig: 'seed-initial-seat',
    });

    db.prepare(`
      INSERT INTO tickets (
        ticket_code, booking_ref, event_id, passenger_cms_id, passenger_email,
        passenger_name, passenger_age, seat_number, seat_preference, contact_phone,
        qr_payload, qr_signature
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      'TKT-DLD001-1',
      'BK-1',
      'evt-dld-expo-01',
      '023-22-0188',
      'rabia.shaikh@iba-suk.edu.pk',
      'Rabia Shaikh',
      21,
      'E7',
      'Center Hall',
      '0333-4518920',
      seedPayload,
      'seed-initial-seat'
    );
  }
}
