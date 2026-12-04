import { useState, type FormEvent } from 'react';
import { CheckCircle2, QrCode, ShieldAlert } from 'lucide-react';
import { api } from '../api/client';
import type { IssuedTicket } from '../types';
import { formatDisplayDate } from '../utils/validation';

export function GateVerifyView() {
  const [inputCode, setInputCode] = useState('');
  const [markCheckedIn, setMarkCheckedIn] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verifiedTicket, setVerifiedTicket] = useState<IssuedTicket | null>(null);

  const handleVerify = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setVerifiedTicket(null);
    setLoading(true);
    try {
      const res = await api.verifyTicket(inputCode.trim(), markCheckedIn);
      setVerifiedTicket(res.ticket);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify ticket.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-[700px] mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <div>
        <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#2D1B24]">
          Scan entry
        </h1>
        <p className="text-sm text-[#6E4D59] mt-0.5">
          Verify SIBA IET Khairpur event QR passes and mark student attendance at the venue gate.
        </p>
      </div>

      <form onSubmit={handleVerify} className="siba-card rounded-2xl p-5 sm:p-6 space-y-4">
        <div>
          <label htmlFor="scan-code" className="block text-xs font-semibold text-[#6B4D58] mb-1.5">
            Ticket Code or Scanned QR JSON Payload
          </label>
          <input
            id="scan-code"
            type="text"
            required
            value={inputCode}
            onChange={(e) => setInputCode(e.target.value)}
            placeholder="e.g., TKT-DLD001-1 or paste QR payload"
            className="siba-input w-full rounded-lg px-3.5 py-2.5 text-sm font-mono"
          />
        </div>

        <label className="inline-flex items-center gap-2 text-sm text-[#3A222D] cursor-pointer">
          <input
            type="checkbox"
            checked={markCheckedIn}
            onChange={(e) => setMarkCheckedIn(e.target.checked)}
            className="accent-[#D64576] w-4 h-4 rounded"
          />
          Mark attendee as checked in upon successful verification
        </label>

        <div>
          <button
            type="submit"
            disabled={loading}
            className="siba-btn-primary inline-flex items-center gap-2 px-5 py-2.5 rounded-lg text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            <QrCode className="w-4 h-4" />
            {loading ? 'Verifying...' : 'Verify & Check In'}
          </button>
        </div>
      </form>

      {error && (
        <div className="rounded-2xl border border-[#E89EB0] bg-[#FFF1F3] p-5 flex items-start gap-3 text-sm text-[#A51D44]">
          <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
          <div>
            <div className="font-display font-bold">Entry Denied</div>
            <p className="mt-0.5">{error}</p>
          </div>
        </div>
      )}

      {verifiedTicket && (
        <div className="siba-card rounded-2xl p-5 sm:p-6 space-y-4 border-[#9FD5B6]">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-[#1E754A]">
              <CheckCircle2 className="w-6 h-6" />
              <div>
                <h2 className="font-display font-bold text-lg text-[#2D1B24]">
                  Valid SIBA IET Pass
                </h2>
                <p className="text-xs text-[#1E754A] font-semibold">
                  HMAC-SHA256 QR Signature Verified ·{' '}
                  {verifiedTicket.checked_in ? 'Checked In' : 'Not Checked In'}
                </p>
              </div>
            </div>
            <span className="px-3 py-1 rounded-lg bg-[#D64576] text-white font-mono text-sm font-bold">
              Seat {verifiedTicket.seat_number}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-[#EFE0D7] text-xs">
            <div>
              <span className="text-[#8C6B77]">Event: </span>
              <span className="font-semibold text-[#2D1B24]">{verifiedTicket.event_title}</span>
            </div>
            <div>
              <span className="text-[#8C6B77]">Venue & Date: </span>
              <span className="font-semibold text-[#2D1B24]">
                {verifiedTicket.venue} · {formatDisplayDate(verifiedTicket.event_date || '')}
              </span>
            </div>
            <div>
              <span className="text-[#8C6B77]">Attendee: </span>
              <span className="font-semibold text-[#2D1B24]">
                {verifiedTicket.passenger_name} ({verifiedTicket.passenger_age} yrs)
              </span>
            </div>
            <div>
              <span className="text-[#8C6B77]">CMS ID: </span>
              <span className="font-mono font-bold text-[#C83E70]">
                {verifiedTicket.passenger_cms_id}
              </span>
            </div>
            <div className="sm:col-span-2">
              <span className="text-[#8C6B77]">IBA Email: </span>
              <span className="font-mono text-[#2D1B24]">{verifiedTicket.passenger_email}</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
