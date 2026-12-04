import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateClientFare,
  isValidCmsId,
  isValidIbaIetEmail,
  luhnCheck,
  validatePassengersClient,
} from './validation';

test('IBA email validation accepts only @iba-suk.edu.pk', () => {
  assert.equal(isValidIbaIetEmail('ayesha.memon@iba-suk.edu.pk'), true);
  assert.equal(isValidIbaIetEmail('ALI.SHAH@IBA-SUK.EDU.PK'), true);
  assert.equal(isValidIbaIetEmail('student@iba-iet.edu.pk'), false);
  assert.equal(isValidIbaIetEmail('student@gmail.com'), false);
  assert.equal(isValidIbaIetEmail('invalid-email'), false);
});

test('CMS ID validation accepts standard IBA IET Khairpur formats', () => {
  assert.equal(isValidCmsId('023-22-0104'), true);
  assert.equal(isValidCmsId('KHP-23-0042'), true);
  assert.equal(isValidCmsId('2022-BSCS-045'), true);
  assert.equal(isValidCmsId('123456'), true);
  assert.equal(isValidCmsId('12'), false);
  assert.equal(isValidCmsId('bad@cms'), false);
});

test('multi-ticket client validation rejects duplicate (CMS ID + @iba-suk.edu.pk) primary keys', () => {
  const duplicateResult = validatePassengersClient([
    {
      seatNumber: 'I4',
      fullName: 'Ayesha Memon',
      cmsId: '023-22-0104',
      email: 'ayesha.memon@iba-suk.edu.pk',
      age: '21',
      seatPreference: 'Front Row',
      contactPhone: '0300-7412589',
    },
    {
      seatNumber: 'I5',
      fullName: 'Ayesha Memon Duplicate',
      cmsId: ' 023-22-0104 ',
      email: 'AYESHA.MEMON@IBA-SUK.EDU.PK',
      age: '21',
      seatPreference: 'Center Hall',
      contactPhone: '0300-7412589',
    },
  ]);

  assert.equal(duplicateResult.isValid, false);
  assert.ok(duplicateResult.generalError?.includes('Duplicate attendee'));
  assert.ok(duplicateResult.fieldErrors[1]?.cmsId);

  const uniqueResult = validatePassengersClient([
    {
      seatNumber: 'I4',
      fullName: 'Ayesha Memon',
      cmsId: '023-22-0104',
      email: 'ayesha.memon@iba-suk.edu.pk',
      age: '21',
      seatPreference: 'Front Row',
      contactPhone: '0300-7412589',
    },
    {
      seatNumber: 'I5',
      fullName: 'Bilal Soomro',
      cmsId: '023-22-0188',
      email: 'bilal.soomro@iba-suk.edu.pk',
      age: '22',
      seatPreference: 'VIP Balcony',
      contactPhone: '0333-1234567',
    },
  ]);

  assert.equal(uniqueResult.isValid, true);
});

test('Luhn check validates sandbox card and rejects invalid numbers', () => {
  assert.equal(luhnCheck('4242 4242 4242 4242'), true);
  assert.equal(luhnCheck('4242 4242 4242 4243'), false);
  assert.equal(luhnCheck('1234'), false);
});

test('Fare breakdown computes early-bird discount and Rs 25/ticket fee', () => {
  const twoTickets = calculateClientFare(2000, 2, {
    studentDiscountPct: 10,
    earlyBirdRemaining: 9,
    earlyBirdDiscountPct: 35,
  });
  assert.equal(twoTickets.subtotalPkr, 4000);
  assert.equal(twoTickets.discountPkr, 1400);
  assert.equal(twoTickets.serviceFeePkr, 50);
  assert.equal(twoTickets.totalPkr, 2650);
});
