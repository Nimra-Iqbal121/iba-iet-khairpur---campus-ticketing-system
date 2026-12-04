-- SIBA IET KHP — Event Portal
-- Relational SQL Schema (Composite Primary Key: cms_id + email @iba-suk.edu.pk)

PRAGMA foreign_keys = ON;

-- 1. Registered Campus Accounts (Composite PK ensures unique IBA IET Khairpur identity)
CREATE TABLE IF NOT EXISTS users (
  cms_id TEXT NOT NULL,
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  department TEXT NOT NULL DEFAULT 'BS Computer Science',
  semester TEXT NOT NULL DEFAULT 'Semester 6',
  age INTEGER NOT NULL DEFAULT 20,
  phone TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'student' CHECK (role IN ('student', 'staff', 'admin')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (cms_id, email)
);

-- 2. Unique Attendee Registry (Composite PK: cms_id + email)
CREATE TABLE IF NOT EXISTS attendee_profiles (
  cms_id TEXT NOT NULL,
  email TEXT NOT NULL,
  full_name TEXT NOT NULL,
  age INTEGER NOT NULL,
  phone TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (cms_id, email)
);

-- 3. Campus Events (SIBA IET Khairpur)
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'General',
  venue TEXT NOT NULL,
  hall TEXT NOT NULL DEFAULT 'Main Hall',
  event_date TEXT NOT NULL,
  event_time TEXT NOT NULL,
  fare_pkr INTEGER NOT NULL CHECK (fare_pkr >= 0),
  rows_count INTEGER NOT NULL DEFAULT 5 CHECK (rows_count >= 1 AND rows_count <= 20),
  seats_per_row INTEGER NOT NULL DEFAULT 10 CHECK (seats_per_row >= 1 AND seats_per_row <= 16),
  total_seats INTEGER NOT NULL CHECK (total_seats > 0),
  organizer TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  student_discount_pct INTEGER NOT NULL DEFAULT 0 CHECK (student_discount_pct >= 0 AND student_discount_pct <= 90),
  early_bird_limit INTEGER NOT NULL DEFAULT 0 CHECK (early_bird_limit >= 0),
  early_bird_discount_pct INTEGER NOT NULL DEFAULT 0 CHECK (early_bird_discount_pct >= 0 AND early_bird_discount_pct <= 90),
  is_featured INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'cancelled')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 4. Booking Orders & Real-Time Payment Transactions
CREATE TABLE IF NOT EXISTS bookings (
  booking_ref TEXT PRIMARY KEY,
  booker_cms_id TEXT NOT NULL,
  booker_email TEXT NOT NULL,
  event_id TEXT NOT NULL,
  ticket_count INTEGER NOT NULL CHECK (ticket_count >= 1 AND ticket_count <= 4),
  subtotal_pkr INTEGER NOT NULL,
  discount_pkr INTEGER NOT NULL DEFAULT 0,
  discount_label TEXT NOT NULL DEFAULT '',
  service_fee_pkr INTEGER NOT NULL,
  total_pkr INTEGER NOT NULL,
  payment_method TEXT NOT NULL,
  payment_last4 TEXT NOT NULL,
  transaction_id TEXT NOT NULL UNIQUE,
  payment_status TEXT NOT NULL DEFAULT 'paid',
  status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (booker_cms_id, booker_email) REFERENCES users(cms_id, email),
  FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE
);

-- 5. Individual Attendee E-Tickets
-- Composite uniqueness on (event_id, passenger_cms_id, passenger_email)
-- prevents duplicate tickets for the same IBA IET student on the same event.
CREATE TABLE IF NOT EXISTS tickets (
  ticket_code TEXT PRIMARY KEY,
  booking_ref TEXT NOT NULL,
  event_id TEXT NOT NULL,
  passenger_cms_id TEXT NOT NULL,
  passenger_email TEXT NOT NULL,
  passenger_name TEXT NOT NULL,
  passenger_age INTEGER NOT NULL,
  seat_number TEXT NOT NULL,
  seat_preference TEXT NOT NULL,
  contact_phone TEXT NOT NULL,
  qr_payload TEXT NOT NULL,
  qr_signature TEXT NOT NULL,
  checked_in INTEGER NOT NULL DEFAULT 0,
  checked_in_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  FOREIGN KEY (booking_ref) REFERENCES bookings(booking_ref) ON DELETE CASCADE,
  FOREIGN KEY (event_id) REFERENCES events(id) ON DELETE CASCADE,
  FOREIGN KEY (passenger_cms_id, passenger_email) REFERENCES attendee_profiles(cms_id, email),
  UNIQUE (event_id, passenger_cms_id, passenger_email),
  UNIQUE (event_id, seat_number)
);

CREATE INDEX IF NOT EXISTS idx_bookings_booker ON bookings (booker_cms_id, booker_email);
CREATE INDEX IF NOT EXISTS idx_bookings_event ON bookings (event_id);
CREATE INDEX IF NOT EXISTS idx_tickets_passenger ON tickets (passenger_cms_id, passenger_email);
CREATE INDEX IF NOT EXISTS idx_tickets_event ON tickets (event_id);
