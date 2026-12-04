import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SeatLockStore,
  calculateFareBreakdown,
  generateSeatCodes,
  isValidIbaIetEmail,
  signQrPayload,
  validatePassengerList,
  verifyQrSignature,
} from './ticketingLogic';

test('Email validation strictly requires @iba-suk.edu.pk', () => {
  assert.equal(isValidIbaIetEmail('ayesha.memon@iba-suk.edu.pk'), true);
  assert.equal(isValidIbaIetEmail('ALI.SHAH@IBA-SUK.EDU.PK'), true);
  assert.equal(isValidIbaIetEmail('student@iba-iet.edu.pk'), false);
  assert.equal(isValidIbaIetEmail('student@gmail.com'), false);
});

test('generateSeatCodes produces A1..L10 auditorium grid matching 12x10 Stage layout', () => {
  const codes = generateSeatCodes(12, 10);
  assert.equal(codes.length, 120);
  assert.equal(codes[0], 'A1');
  assert.equal(codes[9], 'A10');
  assert.equal(codes[10], 'B1');
  assert.equal(codes[119], 'L10');
});

test('calculateFareBreakdown applies early-bird discount when bookings remain', () => {
  const earlyBird = calculateFareBreakdown(2000, 1, {
    studentDiscountPct: 10,
    earlyBirdRemaining: 9,
    earlyBirdDiscountPct: 35,
  });
  assert.equal(earlyBird.subtotalPkr, 2000);
  assert.equal(earlyBird.discountPkr, 700);
  assert.equal(earlyBird.discountPct, 35);
  assert.equal(earlyBird.serviceFeePkr, 25);
  assert.equal(earlyBird.totalPkr, 1325);

  const afterEarlyBird = calculateFareBreakdown(2000, 1, {
    studentDiscountPct: 10,
    earlyBirdRemaining: 0,
    earlyBirdDiscountPct: 35,
  });
  assert.equal(afterEarlyBird.discountPct, 10);
  assert.equal(afterEarlyBird.discountPkr, 200);
  assert.equal(afterEarlyBird.totalPkr, 1825);
});

test('SeatLockStore prevents concurrent double-booking and releases after TTL expiry', () => {
  const store = new SeatLockStore(5_000);
  const t0 = 1_000_000;

  const first = store.acquireLocks('evt-1', ['A1', 'A2'], '023-22-0104::ayesha@iba-suk.edu.pk', t0);
  assert.equal(first.ok, true);

  const conflict = store.acquireLocks('evt-1', ['A2', 'A3'], '023-22-0205::ali@iba-suk.edu.pk', t0 + 1_000);
  assert.equal(conflict.ok, false);
  assert.deepEqual(conflict.conflicts, ['A2']);

  const afterExpiry = store.acquireLocks('evt-1', ['A2'], '023-22-0205::ali@iba-suk.edu.pk', t0 + 6_000);
  assert.equal(afterExpiry.ok, true);
});

test('QR payload HMAC signature verifies authentic event tickets and rejects tampered seats', () => {
  const secret = 'test-signing-secret-iba-iet-khairpur';
  const payload = {
    ticketCode: 'TKT-ABC123-1',
    bookingRef: 'BK-9',
    eventId: 'evt-dld-expo-01',
    cmsId: '023-22-0104',
    email: 'ayesha.memon@iba-suk.edu.pk',
    seatNumber: 'I4',
    issuedAt: '2026-12-03T12:00:00.000Z',
  };

  const signed = signQrPayload(payload, secret);
  assert.equal(verifyQrSignature(payload, signed.signature, secret), true);
  assert.equal(
    verifyQrSignature({ ...payload, seatNumber: 'H7' }, signed.signature, secret),
    false
  );
  assert.equal(verifyQrSignature(payload, '000000000000000000000000', secret), false);
});

test('Server attendee list validator enforces @iba-suk.edu.pk and valid stage seat codes', () => {
  const validSeats = new Set(generateSeatCodes(12, 10));
  const bad = validatePassengerList(
    [
      {
        fullName: 'Sara Ali',
        cmsId: '023-22-0198',
        email: 'sara.ali@gmail.com',
        age: 20,
        seatNumber: 'I4',
        seatPreference: 'Front Row',
        contactPhone: '0300-1234567',
      },
    ],
    validSeats
  );
  assert.equal(bad.valid, false);
  assert.ok(bad.errors.some((e) => e.includes('@iba-suk.edu.pk')));
});
