import { useState } from 'react';
import { Check, Copy, Download } from 'lucide-react';
import type { IssuedTicket } from '../types';
import { downloadETicketPng } from '../utils/ticketCanvas';
import { formatDisplayDate } from '../utils/validation';

interface ETicketCardProps {
  ticket: IssuedTicket;
  eventFallback?: {
    title: string;
    code: string;
    venue: string;
    hall: string;
    event_date: string;
    event_time: string;
    organizer: string;
    fare_pkr: number;
    status?: 'scheduled' | 'cancelled';
  };
  transactionIdFallback?: string;
}

export function ETicketCard({
  ticket,
  eventFallback,
  transactionIdFallback,
}: ETicketCardProps) {
  const [downloading, setDownloading] = useState(false);
  const [copied, setCopied] = useState(false);

  const eventTitle = ticket.event_title || eventFallback?.title || 'Campus Event';
  const eventCode = ticket.event_code || eventFallback?.code || 'SIBA-EV';
  const venue = ticket.venue || eventFallback?.venue || 'IBA IET Khairpur';
  const hall = ticket.hall || eventFallback?.hall || 'Main Hall';
  const eventDate = ticket.event_date || eventFallback?.event_date || '';
  const eventTime = ticket.event_time || eventFallback?.event_time || '';
  const organizer = ticket.organizer || eventFallback?.organizer || 'SIBA IET Khairpur';
  const farePkr = ticket.fare_pkr ?? eventFallback?.fare_pkr ?? 0;
  const transactionId = ticket.transaction_id || transactionIdFallback || 'PAID';
  const isCancelled =
    ticket.booking_status === 'cancelled' ||
    ticket.event_status === 'cancelled' ||
    eventFallback?.status === 'cancelled';

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await downloadETicketPng(ticket, {
        eventTitle,
        eventCode,
        venue,
        hall,
        eventDate,
        eventTime,
        organizer,
        transactionId,
        farePkr,
      });
    } finally {
      setDownloading(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(ticket.ticket_code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  return (
    <article className="siba-card rounded-2xl overflow-hidden">
      {/* Colored top bar matching Screenshot 8 in Pink & Beige */}
      <div
        className={`h-7 w-full ${
          isCancelled
            ? 'bg-gradient-to-r from-[#8D6E76] to-[#B69B9E]'
            : 'siba-featured-gradient'
        }`}
      />

      <div className="p-5 space-y-4">
        {/* Title + status pill + venue/date/ref */}
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h3 className="font-display font-bold text-lg text-[#2D1B24]">
              {eventTitle}
            </h3>
            <span
              className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                isCancelled
                  ? 'bg-[#F4E3E7] text-[#8E2A48]'
                  : 'bg-[#E5F6EC] text-[#1E754A]'
              }`}
            >
              {isCancelled ? 'cancelled' : 'confirmed'}
            </span>
          </div>
          <p className="text-xs sm:text-sm text-[#6E4D59] mt-1">
            {venue} · {formatDisplayDate(eventDate)}, {eventTime} · Ref{' '}
            <span className="font-mono font-semibold text-[#2D1B24]">{ticket.booking_ref}</span>
          </p>
        </div>

        {/* Main body: QR on left, Seat + Attendee details on right (matching Screenshot 8) */}
        <div className="flex flex-col sm:flex-row items-start gap-5">
          <div className="bg-white border border-[#EAD7CB] rounded-xl p-2.5 shadow-xs shrink-0">
            {ticket.qr_data_url ? (
              <img
                src={ticket.qr_data_url}
                alt={`QR code for ${ticket.ticket_code}`}
                className="w-28 h-28 object-contain"
              />
            ) : (
              <div className="w-28 h-28 flex items-center justify-center text-xs font-mono text-[#7D5B67]">
                {ticket.ticket_code}
              </div>
            )}
          </div>

          <div className="flex-1 min-w-0 space-y-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-display font-bold text-base text-[#2D1B24]">
                Seat {ticket.seat_number}
              </span>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold ${
                  ticket.checked_in
                    ? 'bg-[#FFF0F5] border border-[#E5A7BE] text-[#A82454]'
                    : 'bg-[#E5F6EC] text-[#1E754A]'
                }`}
              >
                {ticket.checked_in ? 'Checked in' : 'Not checked in'}
              </span>
              <span className="text-xs font-mono text-[#8C6B77]">{ticket.ticket_code}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1.5 text-xs text-[#6B4D58] bg-[#FDF6F0] border border-[#EFE0D7] rounded-xl p-3">
              <div>
                <span className="text-[#8C6B77]">Attendee: </span>
                <span className="font-semibold text-[#2D1B24]">
                  {ticket.passenger_name} ({ticket.passenger_age} yrs)
                </span>
              </div>
              <div>
                <span className="text-[#8C6B77]">CMS ID: </span>
                <span className="font-mono font-semibold text-[#C83E70]">
                  {ticket.passenger_cms_id}
                </span>
              </div>
              <div className="sm:col-span-2 truncate">
                <span className="text-[#8C6B77]">IBA Email: </span>
                <span className="font-mono text-[#2D1B24]">{ticket.passenger_email}</span>
              </div>
              <div>
                <span className="text-[#8C6B77]">Preference: </span>
                <span className="font-medium text-[#2D1B24]">{ticket.seat_preference}</span>
              </div>
              <div>
                <span className="text-[#8C6B77]">Contact: </span>
                <span className="font-mono text-[#2D1B24]">{ticket.contact_phone}</span>
              </div>
            </div>

            <div className="no-print flex flex-wrap items-center gap-2 pt-0.5">
              <button
                type="button"
                disabled={downloading}
                onClick={handleDownload}
                className="siba-btn-primary inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5" />
                {downloading ? 'Preparing PNG...' : 'Download E-Ticket (PNG)'}
              </button>
              <button
                type="button"
                onClick={handleCopy}
                className="siba-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5 text-[#1E754A]" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy Code'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}
