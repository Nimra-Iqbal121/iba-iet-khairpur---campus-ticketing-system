import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  CreditCard,
  Lock,
  Printer,
  ShieldCheck,
  Smartphone,
  Building2,
} from 'lucide-react';
import { api } from '../api/client';
import {
  SEAT_PREFERENCES,
  type AttendeeFormEntry,
  type BookingSummary,
  type CampusEvent,
  type IssuedTicket,
  type PricingBreakdown,
  type SeatPreference,
  type SeatSlot,
  type UserProfile,
} from '../types';
import {
  calculateClientFare,
  formatCardNumber,
  formatDisplayDate,
  formatPkr,
  luhnCheck,
  validatePassengersClient,
} from '../utils/validation';
import { ETicketCard } from './ETicketCard';

interface BookingFlowProps {
  event: CampusEvent;
  user: UserProfile;
  onBackToEvents: () => void;
  onBookingCompleted: () => void;
  onGoToWallet: () => void;
}

type BookingStep = 'seats' | 'attendees' | 'payment' | 'confirmation';
type PaymentMethod =
  | 'Visa / Mastercard'
  | 'JazzCash Wallet'
  | 'EasyPaisa Wallet'
  | 'IBA Campus Bank Pay';

const PAYMENT_METHODS: PaymentMethod[] = [
  'Visa / Mastercard',
  'JazzCash Wallet',
  'EasyPaisa Wallet',
  'IBA Campus Bank Pay',
];

export function BookingFlow({
  event,
  user,
  onBackToEvents,
  onBookingCompleted,
  onGoToWallet,
}: BookingFlowProps) {
  const [step, setStep] = useState<BookingStep>('seats');
  const [liveEvent, setLiveEvent] = useState<CampusEvent>(event);
  const [seats, setSeats] = useState<SeatSlot[]>([]);
  const [loadingSeats, setLoadingSeats] = useState(true);
  const [selectedSeats, setSelectedSeats] = useState<string[]>([]);
  const [lockExpiresAt, setLockExpiresAt] = useState<number | null>(null);
  const [countdownLabel, setCountdownLabel] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Per-ticket attendee details
  const [attendees, setAttendees] = useState<AttendeeFormEntry[]>([]);
  const [fieldErrors, setFieldErrors] = useState<Record<number, Record<string, string>>>({});

  // Real-time payment gateway state
  const [intentId, setIntentId] = useState<string | null>(null);
  const [serverPricing, setServerPricing] = useState<PricingBreakdown | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('Visa / Mastercard');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('08/29');
  const [cardCvv, setCardCvv] = useState('482');
  const [walletPhone, setWalletPhone] = useState(user.phone || '0300-7412589');
  const [holderName, setHolderName] = useState(user.full_name);
  const [otpCode, setOtpCode] = useState('246810');

  // Confirmation data
  const [confirmedBooking, setConfirmedBooking] = useState<BookingSummary | null>(null);
  const [confirmedTickets, setConfirmedTickets] = useState<IssuedTicket[]>([]);

  const loadSeatMap = async () => {
    setLoadingSeats(true);
    setError(null);
    try {
      const res = await api.getEventSeats(event.id);
      setLiveEvent(res.event);
      setSeats(res.seats);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load event seats.');
    } finally {
      setLoadingSeats(false);
    }
  };

  useEffect(() => {
    loadSeatMap();
  }, [event.id]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, [step]);

  useEffect(() => {
    if (!lockExpiresAt || step === 'confirmation') {
      setCountdownLabel('');
      return;
    }
    const tick = () => {
      const diff = Math.max(0, lockExpiresAt - Date.now());
      const mins = Math.floor(diff / 60000);
      const secs = Math.floor((diff % 60000) / 1000);
      setCountdownLabel(`${mins}:${secs.toString().padStart(2, '0')}`);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [lockExpiresAt, step]);

  const rowsGrouped = useMemo(() => {
    const groups = new Map<string, SeatSlot[]>();
    for (const slot of seats) {
      const rowLetter = slot.code.charAt(0);
      if (!groups.has(rowLetter)) groups.set(rowLetter, []);
      groups.get(rowLetter)!.push(slot);
    }
    return Array.from(groups.entries());
  }, [seats]);

  const previewPricing = useMemo(() => {
    return calculateClientFare(liveEvent.fare_pkr, Math.max(1, selectedSeats.length), {
      studentDiscountPct: liveEvent.student_discount_pct,
      earlyBirdRemaining: liveEvent.early_bird_remaining,
      earlyBirdDiscountPct: liveEvent.early_bird_discount_pct,
    });
  }, [liveEvent, selectedSeats.length]);

  const toggleSeat = (slot: SeatSlot) => {
    if (slot.status === 'booked' || slot.status === 'locked_by_other') return;
    setError(null);
    setSelectedSeats((prev) => {
      if (prev.includes(slot.code)) {
        return prev.filter((s) => s !== slot.code);
      }
      if (prev.length >= 4) {
        setError('You can select up to 4 seats per transaction.');
        return prev;
      }
      return [...prev, slot.code];
    });
  };

  const handleLockAndContinue = async () => {
    if (selectedSeats.length === 0) {
      setError('Select at least 1 available seat from the auditorium map.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const lockRes = await api.acquireLocks(liveEvent.id, selectedSeats);
      setLockExpiresAt(lockRes.expiresAt);

      // Build per-ticket attendee form entries (1 per selected seat)
      const entries: AttendeeFormEntry[] = selectedSeats.map((seatCode, idx) => {
        const existing = attendees.find((a) => a.seatNumber === seatCode);
        if (existing) return existing;
        const rowChar = seatCode.charAt(0);
        const suggestedPref: SeatPreference =
          rowChar <= 'B'
            ? 'Front Row'
            : rowChar >= 'I'
              ? 'VIP Balcony'
              : 'Center Hall';

        if (idx === 0) {
          return {
            seatNumber: seatCode,
            fullName: user.full_name,
            cmsId: user.cms_id,
            email: user.email,
            age: String(user.age),
            seatPreference: suggestedPref,
            contactPhone: user.phone,
          };
        }
        return {
          seatNumber: seatCode,
          fullName: '',
          cmsId: '',
          email: '',
          age: '',
          seatPreference: suggestedPref,
          contactPhone: '',
        };
      });

      setAttendees(entries);
      setFieldErrors({});
      setStep('attendees');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reserve selected seats.');
      await loadSeatMap();
    } finally {
      setBusy(false);
    }
  };

  const updateAttendeeField = (
    idx: number,
    field: keyof AttendeeFormEntry,
    value: string
  ) => {
    setAttendees((prev) =>
      prev.map((item, i) => (i === idx ? { ...item, [field]: value } : item))
    );
    setFieldErrors((prev) => {
      if (!prev[idx]?.[field]) return prev;
      const next = { ...prev };
      next[idx] = { ...next[idx] };
      delete next[idx][field];
      return next;
    });
  };

  const handleValidateAttendees = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const clientCheck = validatePassengersClient(attendees);
    setFieldErrors(clientCheck.fieldErrors);
    if (!clientCheck.isValid) {
      setError(
        clientCheck.generalError ||
          'Please fix the highlighted attendee details before proceeding to payment.'
      );
      return;
    }

    setBusy(true);
    try {
      const payload = attendees.map((a) => ({
        fullName: a.fullName.trim(),
        cmsId: a.cmsId.trim(),
        email: a.email.trim(),
        age: Number(a.age),
        seatNumber: a.seatNumber,
        seatPreference: a.seatPreference,
        contactPhone: a.contactPhone.trim(),
      }));

      await api.validatePassengers(liveEvent.id, payload);
      const intentRes = await api.createPaymentIntent(liveEvent.id, payload);
      setIntentId(intentRes.intentId);
      setServerPricing({
        subtotalPkr: intentRes.subtotalPkr,
        discountPct: intentRes.discountPct,
        discountPkr: intentRes.discountPkr,
        discountLabel: intentRes.discountLabel,
        serviceFeePkr: intentRes.serviceFeePkr,
        totalPkr: intentRes.totalPkr,
      });
      setLockExpiresAt(intentRes.expiresAt);
      setStep('payment');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Attendee validation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmPayment = async (e: FormEvent) => {
    e.preventDefault();
    if (!intentId) {
      setError('Payment session expired. Please restart checkout.');
      return;
    }
    setError(null);

    let last4 = '';
    if (paymentMethod === 'Visa / Mastercard') {
      if (!luhnCheck(cardNumber)) {
        setError('Enter a valid card number (passes Luhn check — e.g., 4242 4242 4242 4242).');
        return;
      }
      if (!/^\d{2}\/\d{2}$/.test(cardExpiry.trim())) {
        setError('Enter card expiry as MM/YY.');
        return;
      }
      if (!/^\d{3,4}$/.test(cardCvv.trim())) {
        setError('Enter a valid 3 or 4 digit CVV.');
        return;
      }
      last4 = cardNumber.replace(/\D/g, '').slice(-4);
    } else {
      const digits = walletPhone.replace(/\D/g, '');
      if (digits.length < 7) {
        setError('Enter a valid mobile wallet or IBA campus account number.');
        return;
      }
      last4 = digits.slice(-4);
    }

    if (!holderName.trim() || holderName.trim().length < 2) {
      setError('Enter the account or cardholder name.');
      return;
    }

    if (!/^\d{4,6}$/.test(otpCode.trim())) {
      setError('Enter a valid 4 to 6 digit 3DS OTP / MPIN.');
      return;
    }

    setBusy(true);
    try {
      const res = await api.confirmPayment({
        intentId,
        paymentMethod,
        accountLast4: last4,
        holderName: holderName.trim(),
        otpCode: otpCode.trim(),
      });
      setConfirmedBooking(res.booking);
      setConfirmedTickets(res.tickets);
      setStep('confirmation');
      onBookingCompleted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment confirmation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleCancelFlow = async () => {
    try {
      await api.releaseLocks(liveEvent.id);
    } catch {
      // ignore release failure
    }
    onBackToEvents();
  };

  const activePricing = serverPricing || previewPricing;

  return (
    <div className="max-w-[880px] mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      {/* Header & Step Progress */}
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={step === 'confirmation' ? onBackToEvents : handleCancelFlow}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#A82454] hover:text-[#7E173C] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to events
        </button>

        {countdownLabel && step !== 'confirmation' && (
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFF0F5] border border-[#EBC0D0] text-xs font-semibold text-[#A82454]">
            <Lock className="w-3.5 h-3.5" />
            Seats held for <span className="font-mono">{countdownLabel}</span>
          </div>
        )}
      </div>

      {/* Event Context Bar */}
      <div className="no-print siba-card rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-extrabold text-xl sm:text-2xl text-[#2D1B24]">
            {liveEvent.title}
          </h1>
          <p className="text-xs sm:text-sm text-[#6E4D59] mt-0.5">
            {liveEvent.venue} · {formatDisplayDate(liveEvent.event_date)}, {liveEvent.event_time} ·{' '}
            {liveEvent.category} · {liveEvent.organizer}
          </p>
        </div>

        {/* Step Indicator */}
        <div className="flex items-center gap-1.5 text-xs font-semibold">
          {(
            [
              ['seats', '1. Seats'],
              ['attendees', '2. Attendees'],
              ['payment', '3. Payment'],
              ['confirmation', '4. E-Ticket'],
            ] as const
          ).map(([key, label]) => (
            <span
              key={key}
              className={`px-2.5 py-1 rounded-md ${
                step === key
                  ? 'bg-[#D64576] text-white'
                  : 'bg-[#F7EAE1] text-[#7D5B67]'
              }`}
            >
              {label}
            </span>
          ))}
        </div>
      </div>

      {error && (
        <div className="no-print rounded-xl border border-[#E89EB0] bg-[#FFF1F3] px-4 py-3 text-sm text-[#A51D44]">
          {error}
        </div>
      )}

      {/* ================================================================= */}
      {/* STEP 1: STAGE & A1..L10 SEAT MAP (Matches Screenshot 7 in Pink & Beige) */}
      {/* ================================================================= */}
      {step === 'seats' && (
        <div className="siba-card rounded-2xl p-5 sm:p-8 space-y-6">
          {/* Stage Bar centered at top — exact match to Screenshot 7 */}
          <div className="max-w-md mx-auto">
            <div className="w-full py-2.5 rounded-lg bg-gradient-to-r from-[#F9E6EC] via-[#FFFDFB] to-[#F5E4D7] border border-[#E6C7B9] text-center font-display font-semibold text-sm text-[#3A222D] shadow-xs">
              Stage
            </div>
          </div>

          {loadingSeats ? (
            <div className="py-16 text-center text-sm text-[#7D5B67]">
              Loading live hall seat map...
            </div>
          ) : (
            <div className="overflow-x-auto pb-2">
              <div className="inline-flex flex-col gap-2 min-w-full items-center">
                {rowsGrouped.map(([rowLetter, rowSeats]) => (
                  <div key={rowLetter} className="flex items-center gap-1.5 sm:gap-2">
                    {rowSeats.map((slot) => {
                      const isSelected = selectedSeats.includes(slot.code);
                      const isYours = isSelected || slot.status === 'locked_by_me';
                      const isSold = slot.status === 'booked';
                      const isHeldOther = slot.status === 'locked_by_other';

                      let seatClass =
                        'border-[#DF9FB5] bg-[#FFFDFB] text-[#3A222D] hover:border-[#D64576] hover:bg-[#FFF0F5] cursor-pointer';
                      if (isSold) {
                        seatClass =
                          'border-[#D5C3B8] bg-[#E7D9D0] text-[#8F7A70] cursor-not-allowed';
                      } else if (isHeldOther) {
                        seatClass =
                          'border-[#D08B33] bg-[#E9A64D] text-white cursor-not-allowed';
                      } else if (isYours) {
                        seatClass =
                          'border-[#B83260] bg-[#D64576] text-white font-bold shadow-xs cursor-pointer';
                      }

                      return (
                        <button
                          key={slot.code}
                          type="button"
                          disabled={isSold || isHeldOther}
                          onClick={() => toggleSeat(slot)}
                          aria-label={`Seat ${slot.code} (${isSold ? 'Sold' : isHeldOther ? 'Held by someone' : isYours ? 'Yours' : 'Available'})`}
                          className={`w-8 h-8 sm:w-10 sm:h-9 rounded-md border text-[11px] sm:text-xs font-mono font-medium transition-colors flex items-center justify-center shrink-0 ${seatClass}`}
                        >
                          {slot.code}
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 4-State Legend matching Screenshot 7 */}
          <div className="flex flex-wrap items-center justify-center gap-5 pt-2 text-xs text-[#6E4D59]">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-xs border border-[#DF9FB5] bg-[#FFFDFB]" />
              Available
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-xs border border-[#B83260] bg-[#D64576]" />
              Yours
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-xs border border-[#D08B33] bg-[#E9A64D]" />
              Held by someone
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-3.5 h-3.5 rounded-xs border border-[#D5C3B8] bg-[#E7D9D0]" />
              Sold
            </span>
          </div>

          {/* Selection Footer Bar */}
          <div className="pt-4 border-t border-[#EFE0D7] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="text-sm font-semibold text-[#2D1B24]">
                {selectedSeats.length > 0 ? (
                  <>
                    Selected seats:{' '}
                    <span className="font-mono text-[#C83E70]">{selectedSeats.join(', ')}</span>{' '}
                    ({selectedSeats.length} {selectedSeats.length === 1 ? 'ticket' : 'tickets'})
                  </>
                ) : (
                  'Tap 1 to 4 seats on the auditorium map to begin booking'
                )}
              </div>
              {selectedSeats.length > 0 && (
                <div className="text-xs text-[#6E4D59]">
                  Estimated total:{' '}
                  <span className="font-mono font-bold text-[#2D1B24]">
                    {formatPkr(previewPricing.totalPkr)}
                  </span>
                  {previewPricing.discountPkr > 0 && (
                    <span className="ml-2 text-[#B45309] font-semibold">
                      ({previewPricing.discountLabel}: -{formatPkr(previewPricing.discountPkr)})
                    </span>
                  )}
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={selectedSeats.length === 0 || busy}
              onClick={handleLockAndContinue}
              className="siba-btn-primary px-5 py-2.5 rounded-lg text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {busy
                ? 'Holding seats...'
                : `Continue to Attendee Details (${selectedSeats.length})`}
            </button>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* STEP 2: PER-TICKET ATTENDEE DETAILS (CMS ID + @iba-suk.edu.pk PK)  */}
      {/* ================================================================= */}
      {step === 'attendees' && (
        <form onSubmit={handleValidateAttendees} className="space-y-5">
          <div className="rounded-xl bg-[#FFF0F5] border border-[#EBC0D0] px-4 py-3 text-xs sm:text-sm text-[#7A1D42]">
            Enter individual attendee details for <strong>each ticket</strong>. Every attendee&apos;s{' '}
            <span className="font-mono font-semibold">CMS ID</span> and{' '}
            <span className="font-mono font-semibold">@iba-suk.edu.pk</span> email form a unique composite primary key to prevent duplicate bookings.
          </div>

          {attendees.map((att, idx) => {
            const errs = fieldErrors[idx] || {};
            return (
              <div key={att.seatNumber} className="siba-card rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#EFE0D7]">
                  <div className="flex items-center gap-2.5">
                    <span className="px-2.5 py-1 rounded-md bg-[#D64576] text-white font-mono text-xs font-bold">
                      Seat {att.seatNumber}
                    </span>
                    <h2 className="font-display font-bold text-base text-[#2D1B24]">
                      Ticket {idx + 1} Attendee Details
                    </h2>
                  </div>
                  {idx === 0 && (
                    <span className="text-xs font-medium text-[#A82454] bg-[#FFF0F5] px-2.5 py-0.5 rounded-full">
                      Pre-filled from your IBA profile
                    </span>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div>
                    <label
                      htmlFor={`att-name-${idx}`}
                      className="block text-xs font-semibold text-[#6B4D58] mb-1"
                    >
                      Full Name *
                    </label>
                    <input
                      id={`att-name-${idx}`}
                      type="text"
                      required
                      value={att.fullName}
                      onChange={(e) => updateAttendeeField(idx, 'fullName', e.target.value)}
                      placeholder="Student full name"
                      className="siba-input w-full rounded-lg px-3 py-2 text-sm"
                    />
                    {errs.fullName && (
                      <p className="text-xs text-[#B91C1C] mt-1">{errs.fullName}</p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor={`att-cms-${idx}`}
                      className="block text-xs font-semibold text-[#6B4D58] mb-1"
                    >
                      CMS ID (Primary Key) *
                    </label>
                    <input
                      id={`att-cms-${idx}`}
                      type="text"
                      required
                      value={att.cmsId}
                      onChange={(e) => updateAttendeeField(idx, 'cmsId', e.target.value)}
                      placeholder="023-22-0145"
                      className="siba-input w-full rounded-lg px-3 py-2 text-sm font-mono"
                    />
                    {errs.cmsId && (
                      <p className="text-xs text-[#B91C1C] mt-1">{errs.cmsId}</p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor={`att-email-${idx}`}
                      className="block text-xs font-semibold text-[#6B4D58] mb-1"
                    >
                      IBA Email (@iba-suk.edu.pk) *
                    </label>
                    <input
                      id={`att-email-${idx}`}
                      type="email"
                      required
                      value={att.email}
                      onChange={(e) => updateAttendeeField(idx, 'email', e.target.value)}
                      placeholder="student@iba-suk.edu.pk"
                      className="siba-input w-full rounded-lg px-3 py-2 text-sm"
                    />
                    {errs.email && (
                      <p className="text-xs text-[#B91C1C] mt-1">{errs.email}</p>
                    )}
                  </div>

                  <div>
                    <label
                      htmlFor={`att-age-${idx}`}
                      className="block text-xs font-semibold text-[#6B4D58] mb-1"
                    >
                      Age *
                    </label>
                    <input
                      id={`att-age-${idx}`}
                      type="number"
                      min={16}
                      max={80}
                      required
                      value={att.age}
                      onChange={(e) => updateAttendeeField(idx, 'age', e.target.value)}
                      placeholder="21"
                      className="siba-input w-full rounded-lg px-3 py-2 text-sm"
                    />
                    {errs.age && <p className="text-xs text-[#B91C1C] mt-1">{errs.age}</p>}
                  </div>

                  <div>
                    <label
                      htmlFor={`att-pref-${idx}`}
                      className="block text-xs font-semibold text-[#6B4D58] mb-1"
                    >
                      Seat Preference *
                    </label>
                    <select
                      id={`att-pref-${idx}`}
                      value={att.seatPreference}
                      onChange={(e) =>
                        updateAttendeeField(idx, 'seatPreference', e.target.value)
                      }
                      className="siba-input w-full rounded-lg px-3 py-2 text-sm"
                    >
                      {SEAT_PREFERENCES.map((pref) => (
                        <option key={pref} value={pref}>
                          {pref}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label
                      htmlFor={`att-phone-${idx}`}
                      className="block text-xs font-semibold text-[#6B4D58] mb-1"
                    >
                      Contact Information *
                    </label>
                    <input
                      id={`att-phone-${idx}`}
                      type="tel"
                      required
                      value={att.contactPhone}
                      onChange={(e) => updateAttendeeField(idx, 'contactPhone', e.target.value)}
                      placeholder="0300-1234567"
                      className="siba-input w-full rounded-lg px-3 py-2 text-sm"
                    />
                    {errs.contactPhone && (
                      <p className="text-xs text-[#B91C1C] mt-1">{errs.contactPhone}</p>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => setStep('seats')}
              className="siba-btn-secondary px-4 py-2.5 rounded-lg text-sm font-semibold cursor-pointer"
            >
              Change seats
            </button>
            <button
              type="submit"
              disabled={busy}
              className="siba-btn-primary px-6 py-2.5 rounded-lg text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              {busy ? 'Validating primary keys...' : 'Proceed to Real-Time Payment'}
            </button>
          </div>
        </form>
      )}

      {/* ================================================================= */}
      {/* STEP 3: REAL-TIME PAYMENT GATEWAY                                  */}
      {/* ================================================================= */}
      {step === 'payment' && (
        <form onSubmit={handleConfirmPayment} className="grid grid-cols-1 lg:grid-cols-5 gap-6">
          <div className="lg:col-span-3 siba-card rounded-2xl p-5 sm:p-6 space-y-5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#EFE0D7]">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-[#C83E70]" />
                <h2 className="font-display font-bold text-lg text-[#2D1B24]">
                  Real-Time Payment Gateway
                </h2>
              </div>
              <span className="font-mono text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#FDF5EE] border border-[#E5CEC2] text-[#7D5B67]">
                TLS 1.3 · 3DS
              </span>
            </div>

            {/* Method Selector */}
            <div className="grid grid-cols-2 gap-2.5">
              {PAYMENT_METHODS.map((method) => {
                const active = paymentMethod === method;
                const Icon =
                  method === 'Visa / Mastercard'
                    ? CreditCard
                    : method === 'IBA Campus Bank Pay'
                      ? Building2
                      : Smartphone;
                return (
                  <button
                    key={method}
                    type="button"
                    onClick={() => setPaymentMethod(method)}
                    className={`flex items-center gap-2 px-3 py-2.5 rounded-xl border text-left text-xs font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'border-[#D64576] bg-[#FFF0F5] text-[#A82454]'
                        : 'border-[#E7D3C7] bg-[#FFF9F5] text-[#6B4D58] hover:border-[#DCA4B9]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{method}</span>
                  </button>
                );
              })}
            </div>

            {paymentMethod === 'Visa / Mastercard' ? (
              <div className="space-y-3.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="pay-card" className="text-xs font-semibold text-[#6B4D58]">
                    Card Number *
                  </label>
                  <button
                    type="button"
                    onClick={() => setCardNumber('4242 4242 4242 4242')}
                    className="text-xs font-semibold text-[#C83E70] hover:underline cursor-pointer"
                  >
                    Fill sandbox Visa
                  </button>
                </div>
                <input
                  id="pay-card"
                  type="text"
                  required
                  value={cardNumber}
                  onChange={(e) => setCardNumber(formatCardNumber(e.target.value))}
                  placeholder="4242 4242 4242 4242"
                  className="siba-input w-full rounded-lg px-3.5 py-2.5 text-sm font-mono"
                />

                <div className="grid grid-cols-2 gap-3.5">
                  <div>
                    <label htmlFor="pay-exp" className="block text-xs font-semibold text-[#6B4D58] mb-1">
                      Expiry (MM/YY) *
                    </label>
                    <input
                      id="pay-exp"
                      type="text"
                      required
                      value={cardExpiry}
                      onChange={(e) => setCardExpiry(e.target.value)}
                      placeholder="08/29"
                      className="siba-input w-full rounded-lg px-3.5 py-2.5 text-sm font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="pay-cvv" className="block text-xs font-semibold text-[#6B4D58] mb-1">
                      CVV *
                    </label>
                    <input
                      id="pay-cvv"
                      type="password"
                      required
                      maxLength={4}
                      value={cardCvv}
                      onChange={(e) => setCardCvv(e.target.value.replace(/\D/g, ''))}
                      placeholder="482"
                      className="siba-input w-full rounded-lg px-3.5 py-2.5 text-sm font-mono"
                    />
                  </div>
                </div>
              </div>
            ) : (
              <div>
                <label htmlFor="pay-wallet" className="block text-xs font-semibold text-[#6B4D58] mb-1.5">
                  {paymentMethod === 'IBA Campus Bank Pay'
                    ? 'IBA Student Fee Account / IBAN *'
                    : `${paymentMethod} Mobile Number *`}
                </label>
                <input
                  id="pay-wallet"
                  type="text"
                  required
                  value={walletPhone}
                  onChange={(e) => setWalletPhone(e.target.value)}
                  placeholder="0300-7412589"
                  className="siba-input w-full rounded-lg px-3.5 py-2.5 text-sm font-mono"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="pay-holder" className="block text-xs font-semibold text-[#6B4D58] mb-1">
                  Account / Cardholder Name *
                </label>
                <input
                  id="pay-holder"
                  type="text"
                  required
                  value={holderName}
                  onChange={(e) => setHolderName(e.target.value)}
                  className="siba-input w-full rounded-lg px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label htmlFor="pay-otp" className="block text-xs font-semibold text-[#6B4D58] mb-1">
                  3DS OTP / Wallet MPIN *
                </label>
                <input
                  id="pay-otp"
                  type="text"
                  required
                  maxLength={6}
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                  placeholder="246810"
                  className="siba-input w-full rounded-lg px-3.5 py-2.5 text-sm font-mono"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="button"
                onClick={() => setStep('attendees')}
                className="siba-btn-secondary px-4 py-2.5 rounded-lg text-sm font-semibold cursor-pointer"
              >
                Edit attendees
              </button>
              <button
                type="submit"
                disabled={busy}
                className="siba-btn-primary px-6 py-2.5 rounded-lg text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {busy
                  ? 'Authorizing payment...'
                  : `Pay ${formatPkr(activePricing.totalPkr)} & Issue E-Tickets`}
              </button>
            </div>
          </div>

          {/* Order Summary Sidebar */}
          <div className="lg:col-span-2 siba-card rounded-2xl p-5 space-y-4 h-fit">
            <h3 className="font-display font-bold text-base text-[#2D1B24]">
              Order Summary
            </h3>
            <div className="space-y-2 text-xs text-[#6B4D58]">
              {attendees.map((a) => (
                <div
                  key={a.seatNumber}
                  className="flex items-center justify-between rounded-lg bg-[#FDF6F0] border border-[#EFE0D7] px-3 py-2"
                >
                  <div className="min-w-0 pr-2">
                    <div className="font-semibold text-[#2D1B24] truncate">{a.fullName}</div>
                    <div className="font-mono text-[11px] text-[#8C6B77] truncate">
                      {a.cmsId} · {a.seatPreference}
                    </div>
                  </div>
                  <span className="font-mono font-bold text-[#C83E70] shrink-0">
                    Seat {a.seatNumber}
                  </span>
                </div>
              ))}
            </div>

            <div className="space-y-2 pt-3 border-t border-[#EFE0D7] text-sm">
              <div className="flex justify-between text-[#6B4D58]">
                <span>
                  Base fare ({attendees.length} × {formatPkr(liveEvent.fare_pkr)})
                </span>
                <span className="font-mono">{formatPkr(activePricing.subtotalPkr)}</span>
              </div>

              {activePricing.discountPkr > 0 && (
                <div className="flex justify-between text-[#B45309] font-medium">
                  <span>{activePricing.discountLabel}</span>
                  <span className="font-mono">-{formatPkr(activePricing.discountPkr)}</span>
                </div>
              )}

              <div className="flex justify-between text-[#6B4D58]">
                <span>Portal gateway fee</span>
                <span className="font-mono">{formatPkr(activePricing.serviceFeePkr)}</span>
              </div>

              <div className="flex justify-between pt-2.5 border-t border-[#EAD7CB] font-display font-bold text-base text-[#2D1B24]">
                <span>Total payable</span>
                <span className="font-mono text-[#C83E70]">{formatPkr(activePricing.totalPkr)}</span>
              </div>
            </div>
          </div>
        </form>
      )}

      {/* ================================================================= */}
      {/* STEP 4: CONFIRMATION SCREEN WITH DOWNLOADABLE E-TICKETS            */}
      {/* ================================================================= */}
      {step === 'confirmation' && confirmedBooking && (
        <div className="space-y-6">
          <div className="siba-card rounded-2xl p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-xl bg-[#E5F6EC] text-[#1E754A] flex items-center justify-center shrink-0">
                  <CheckCircle2 className="w-6 h-6" />
                </div>
                <div>
                  <h2 className="font-display font-extrabold text-xl sm:text-2xl text-[#2D1B24]">
                    Booking confirmed!
                  </h2>
                  <p className="text-sm text-[#6E4D59] mt-0.5">
                    Payment verified via {confirmedBooking.payment_method} (••••{' '}
                    {confirmedBooking.payment_last4}). Your downloadable QR e-tickets are ready below.
                  </p>
                </div>
              </div>
              <div className="no-print flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="siba-btn-secondary inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5 text-[#C83E70]" />
                  Print / save as PDF
                </button>
                <button
                  type="button"
                  onClick={onGoToWallet}
                  className="siba-btn-primary px-4 py-2 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  Open Ticket wallet
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-[#EFE0D7] text-xs">
              <div className="rounded-xl bg-[#FDF6F0] border border-[#EAD7CB] p-3">
                <div className="text-[#8C6B77]">Booking Ref</div>
                <div className="font-mono font-bold text-[#2D1B24] mt-0.5">
                  {confirmedBooking.booking_ref}
                </div>
              </div>
              <div className="rounded-xl bg-[#FDF6F0] border border-[#EAD7CB] p-3">
                <div className="text-[#8C6B77]">Transaction ID</div>
                <div className="font-mono font-bold text-[#2D1B24] mt-0.5 truncate">
                  {confirmedBooking.transaction_id}
                </div>
              </div>
              <div className="rounded-xl bg-[#FDF6F0] border border-[#EAD7CB] p-3">
                <div className="text-[#8C6B77]">Tickets Issued</div>
                <div className="font-mono font-bold text-[#2D1B24] mt-0.5">
                  {confirmedTickets.length}
                </div>
              </div>
              <div className="rounded-xl bg-[#FDF6F0] border border-[#EAD7CB] p-3">
                <div className="text-[#8C6B77]">Total Paid</div>
                <div className="font-mono font-bold text-[#C83E70] mt-0.5">
                  {formatPkr(confirmedBooking.total_pkr)}
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-4">
            {confirmedTickets.map((ticket) => (
              <ETicketCard
                key={ticket.ticket_code}
                ticket={ticket}
                eventFallback={liveEvent}
                transactionIdFallback={confirmedBooking.transaction_id}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
