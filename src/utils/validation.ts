import type { AttendeeFormEntry, PricingBreakdown } from '../types';

export const IBA_EMAIL_DOMAIN = 'iba-suk.edu.pk';

export function normalizeCmsId(value: string): string {
  return value.trim().toUpperCase();
}

export function normalizeEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function isValidIbaIetEmail(email: string): boolean {
  const normalized = normalizeEmail(email);
  const parts = normalized.split('@');
  if (parts.length !== 2) return false;
  const [localPart, domain] = parts;
  if (!localPart || !/^[a-z0-9._-]+$/.test(localPart)) return false;
  return domain === IBA_EMAIL_DOMAIN;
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

export function isValidAge(ageRaw: string | number): boolean {
  const num = Number(ageRaw);
  return Number.isInteger(num) && num >= 16 && num <= 80;
}

export function makeCompositeKey(cmsId: string, email: string): string {
  return `${normalizeCmsId(cmsId)}::${normalizeEmail(email)}`;
}

export interface PassengerValidationMap {
  isValid: boolean;
  fieldErrors: Record<number, Record<string, string>>;
  generalError: string | null;
}

export function validatePassengersClient(
  passengers: AttendeeFormEntry[]
): PassengerValidationMap {
  const fieldErrors: Record<number, Record<string, string>> = {};
  const seenKeys = new Map<string, number>();
  let generalError: string | null = null;

  passengers.forEach((p, idx) => {
    const errs: Record<string, string> = {};

    if (!p.fullName.trim() || p.fullName.trim().length < 2) {
      errs.fullName = 'Enter attendee full name.';
    }
    if (!isValidCmsId(p.cmsId)) {
      errs.cmsId = 'Valid IBA CMS ID required (e.g., 023-22-0145).';
    }
    if (!isValidIbaIetEmail(p.email)) {
      errs.email = 'Use an official IBA email ending in @iba-suk.edu.pk.';
    }
    if (!isValidAge(p.age)) {
      errs.age = 'Age must be 16–80.';
    }
    if (!isValidPhone(p.contactPhone)) {
      errs.contactPhone = 'Enter a valid mobile number (e.g., 0300-1234567).';
    }

    if (!errs.cmsId && !errs.email) {
      const pk = makeCompositeKey(p.cmsId, p.email);
      if (seenKeys.has(pk)) {
        const firstIdx = seenKeys.get(pk)!;
        errs.cmsId = `Duplicate CMS ID + Email (matches Ticket ${firstIdx + 1}).`;
        errs.email = 'Each event ticket must belong to a unique IBA student.';
        generalError =
          'Duplicate attendee detected: CMS ID and @iba-suk.edu.pk email form the primary key and cannot be repeated in the same booking.';
      } else {
        seenKeys.set(pk, idx);
      }
    }

    if (Object.keys(errs).length > 0) {
      fieldErrors[idx] = errs;
    }
  });

  return {
    isValid: Object.keys(fieldErrors).length === 0 && !generalError,
    fieldErrors,
    generalError,
  };
}

export function luhnCheck(cardNumber: string): boolean {
  const digits = cardNumber.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let shouldDouble = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = Number(digits[i]);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }
  return sum % 10 === 0;
}

export function formatCardNumber(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 16);
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ');
}

export function formatRs(amount: number): string {
  return `Rs ${amount.toFixed(2)}`;
}

export function formatPkr(amount: number): string {
  return `Rs ${amount.toLocaleString('en-PK')}`;
}

export function calculateClientFare(
  unitFarePkr: number,
  count: number,
  options?: {
    studentDiscountPct?: number;
    earlyBirdRemaining?: number;
    earlyBirdDiscountPct?: number;
  }
): PricingBreakdown {
  const subtotalPkr = Math.max(0, Math.round(unitFarePkr * count));
  const ebActive =
    (options?.earlyBirdRemaining || 0) > 0 && (options?.earlyBirdDiscountPct || 0) > 0;
  const ebPct = ebActive ? Math.min(90, Math.max(0, options?.earlyBirdDiscountPct || 0)) : 0;
  const stuPct = Math.min(90, Math.max(0, options?.studentDiscountPct || 0));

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
  const serviceFeePkr = netFare > 0 ? count * 25 : 0;

  return {
    subtotalPkr,
    discountPct,
    discountPkr,
    discountLabel,
    serviceFeePkr,
    totalPkr: netFare + serviceFeePkr,
  };
}

export function formatDisplayDate(isoDate: string): string {
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  const [y, m, d] = parts;
  return `${Number(m)}/${Number(d)}/${y}`;
}
