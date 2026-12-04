import { useMemo } from 'react';
import { Printer } from 'lucide-react';
import type { IssuedTicket } from '../types';
import { ETicketCard } from './ETicketCard';

interface MyTicketsViewProps {
  tickets: IssuedTicket[];
  loading: boolean;
  onBrowseEvents: () => void;
}

function isPastOrCancelled(ticket: IssuedTicket): boolean {
  if (ticket.booking_status === 'cancelled' || ticket.event_status === 'cancelled') {
    return true;
  }
  if (!ticket.event_date) return false;
  const todayIso = new Date().toISOString().slice(0, 10);
  return ticket.event_date < todayIso;
}

export function MyTicketsView({ tickets, loading, onBrowseEvents }: MyTicketsViewProps) {
  const { upcoming, pastAndCancelled } = useMemo(() => {
    const up: IssuedTicket[] = [];
    const past: IssuedTicket[] = [];
    for (const t of tickets) {
      if (isPastOrCancelled(t)) {
        past.push(t);
      } else {
        up.push(t);
      }
    }
    return { upcoming: up, pastAndCancelled: past };
  }, [tickets]);

  return (
    <div className="max-w-[820px] mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <div className="space-y-3">
        <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#2D1B24]">
          Ticket wallet
        </h1>
        <div className="no-print flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => window.print()}
            className="siba-btn-secondary inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer"
          >
            <Printer className="w-4 h-4 text-[#C83E70]" />
            Print / save as PDF
          </button>
          <button
            type="button"
            onClick={onBrowseEvents}
            className="siba-btn-primary px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer"
          >
            Browse events
          </button>
        </div>
      </div>

      {loading ? (
        <div className="siba-card rounded-2xl p-6 text-sm text-[#7D5B67]">
          Loading your ticket wallet...
        </div>
      ) : (
        <>
          {/* Upcoming section matching Screenshots 5 & 8 */}
          <section className="space-y-3">
            <h2 className="font-display font-bold text-base text-[#2D1B24]">
              Upcoming
            </h2>
            {upcoming.length === 0 ? (
              <div className="siba-card rounded-xl px-5 py-4 text-sm text-[#7D5B67]">
                No upcoming bookings.
              </div>
            ) : (
              <div className="space-y-4">
                {upcoming.map((ticket) => (
                  <ETicketCard key={ticket.ticket_code} ticket={ticket} />
                ))}
              </div>
            )}
          </section>

          {/* Past and cancelled section matching Screenshots 5 & 8 */}
          <section className="space-y-3">
            <h2 className="font-display font-bold text-base text-[#2D1B24]">
              Past and cancelled
            </h2>
            {pastAndCancelled.length === 0 ? (
              <div className="siba-card rounded-xl px-5 py-4 text-sm text-[#7D5B67]">
                Nothing here yet.
              </div>
            ) : (
              <div className="space-y-4">
                {pastAndCancelled.map((ticket) => (
                  <ETicketCard key={ticket.ticket_code} ticket={ticket} />
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
