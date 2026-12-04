import { useMemo, useState } from 'react';
import { EVENT_CATEGORIES, type CampusEvent } from '../types';
import { formatDisplayDate, formatRs } from '../utils/validation';

interface ScheduleCatalogProps {
  events: CampusEvent[];
  loading: boolean;
  onSelectEvent: (event: CampusEvent) => void;
}

function getBannerClass(category: string): string {
  switch (category) {
    case 'Seminar':
      return 'siba-card-banner-seminar';
    case 'Competition':
      return 'siba-card-banner-competition';
    case 'Cultural':
      return 'siba-card-banner-cultural';
    default:
      return 'siba-card-banner-general';
  }
}

function getEventStatusText(event: CampusEvent): string {
  if (event.status === 'cancelled') return 'Cancelled';
  if (event.available_seats <= 0) return 'Sold out';
  return 'Available';
}

export function ScheduleCatalog({ events, loading, onSelectEvent }: ScheduleCatalogProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('All');
  const [priceFilter, setPriceFilter] = useState<string>('any');

  const featuredEvent = useMemo(() => {
    return (
      events.find((e) => e.is_featured === 1 && e.status !== 'cancelled') ||
      events.find((e) => e.status !== 'cancelled') ||
      events[0] ||
      null
    );
  }, [events]);

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return events.filter((ev) => {
      if (categoryFilter !== 'All' && ev.category !== categoryFilter) {
        return false;
      }
      if (priceFilter === 'free' && ev.fare_pkr !== 0) return false;
      if (priceFilter === 'under1000' && ev.fare_pkr >= 1000) return false;
      if (priceFilter === '1000to2500' && (ev.fare_pkr < 1000 || ev.fare_pkr > 2500)) return false;
      if (priceFilter === 'over2500' && ev.fare_pkr <= 2500) return false;

      if (!q) return true;
      return (
        ev.title.toLowerCase().includes(q) ||
        ev.venue.toLowerCase().includes(q) ||
        ev.organizer.toLowerCase().includes(q) ||
        ev.category.toLowerCase().includes(q)
      );
    });
  }, [events, searchQuery, categoryFilter, priceFilter]);

  return (
    <div className="max-w-[880px] mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      {/* Featured Event Banner matching Screenshots 1, 2, 9 */}
      {featuredEvent && (
        <section className="siba-featured-gradient rounded-2xl p-6 sm:p-8 text-white shadow-[0_18px_40px_-18px_rgba(180,52,96,0.45)] relative overflow-hidden">
          <div className="relative z-10 space-y-3">
            <span className="inline-block px-2.5 py-0.5 rounded-full bg-white/25 backdrop-blur-xs text-[11px] font-semibold tracking-wide text-white">
              Featured
            </span>
            <h1 className="font-display font-extrabold text-3xl sm:text-4xl tracking-tight text-white">
              {featuredEvent.title}
            </h1>
            <p className="text-sm sm:text-[15px] text-white/95 font-medium">
              {featuredEvent.venue} · {formatDisplayDate(featuredEvent.event_date)}, {featuredEvent.event_time} ·{' '}
              {featuredEvent.status === 'cancelled' ? 'Cancelled' : 'Open for booking'}
            </p>
            <div className="pt-1">
              <button
                type="button"
                disabled={featuredEvent.status === 'cancelled' || featuredEvent.available_seats <= 0}
                onClick={() => onSelectEvent(featuredEvent)}
                className="px-5 py-2.5 rounded-lg bg-[#FFFDFB] text-[#B83260] hover:bg-[#FFF0F5] font-semibold text-sm shadow-sm transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Book seats
              </button>
            </div>
          </div>
        </section>
      )}

      {/* 3-Control Filter Row matching Screenshots 1, 2, 9 */}
      <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search events"
          aria-label="Search events"
          className="siba-input rounded-lg px-3.5 py-2.5 text-sm w-full"
        />
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          aria-label="Filter by category"
          className="siba-input rounded-lg px-3.5 py-2.5 text-sm w-full cursor-pointer"
        >
          <option value="All">All</option>
          {EVENT_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
        <select
          value={priceFilter}
          onChange={(e) => setPriceFilter(e.target.value)}
          aria-label="Filter by price"
          className="siba-input rounded-lg px-3.5 py-2.5 text-sm w-full cursor-pointer"
        >
          <option value="any">Any price</option>
          <option value="free">Free</option>
          <option value="under1000">Under Rs 1,000</option>
          <option value="1000to2500">Rs 1,000 – Rs 2,500</option>
          <option value="over2500">Above Rs 2,500</option>
        </select>
      </section>

      {/* Event Cards Grid matching Screenshot 1 */}
      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((n) => (
            <div key={n} className="siba-card rounded-xl overflow-hidden animate-pulse">
              <div className="h-24 bg-[#F1DCE2]" />
              <div className="p-4 space-y-2.5">
                <div className="h-4 w-2/3 bg-[#F1E2D8] rounded" />
                <div className="h-3 w-4/5 bg-[#F4E9E1] rounded" />
                <div className="h-3 w-3/5 bg-[#F4E9E1] rounded" />
                <div className="h-9 w-28 bg-[#F1DCE2] rounded-lg mt-3" />
              </div>
            </div>
          ))}
        </div>
      ) : filteredEvents.length === 0 ? (
        <div className="siba-card rounded-xl p-8 text-center">
          <p className="font-display font-bold text-[#2D1B24]">No matching events found</p>
          <p className="text-sm text-[#7B5A66] mt-1">
            Try clearing your search or selecting another category or price range.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearchQuery('');
              setCategoryFilter('All');
              setPriceFilter('any');
            }}
            className="mt-4 siba-btn-secondary px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer"
          >
            Reset filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredEvents.map((ev) => {
            const statusText = getEventStatusText(ev);
            const disabled = ev.status === 'cancelled' || ev.available_seats <= 0;
            return (
              <article
                key={ev.id}
                className="siba-card rounded-xl overflow-hidden flex flex-col justify-between transition-transform duration-150 hover:-translate-y-0.5"
              >
                <div>
                  {/* Card Top Gradient Header with Available Badge */}
                  <div className={`${getBannerClass(ev.category)} h-24 p-3 flex justify-end items-start`}>
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold shadow-xs ${
                        ev.status === 'cancelled'
                          ? 'bg-[#6D283D] text-white'
                          : ev.available_seats <= 0
                            ? 'bg-[#7A635C] text-white'
                            : 'bg-[#FFFDFB]/95 text-[#2F6F4E]'
                      }`}
                    >
                      {statusText}
                    </span>
                  </div>

                  {/* Card Details */}
                  <div className="p-4 space-y-1">
                    <h2 className="font-display font-bold text-[16px] text-[#2D1B24] leading-snug">
                      {ev.title}
                    </h2>
                    <p className="text-[13px] text-[#6B4D58]">
                      {ev.category} · {ev.organizer}
                    </p>
                    <p className="text-[13px] text-[#6B4D58]">
                      {ev.venue} · {formatDisplayDate(ev.event_date)}
                    </p>
                    <p className="text-[13px] font-medium text-[#3A222D]">
                      {ev.status === 'cancelled' ? 'Cancelled' : 'Open'} · from{' '}
                      <span className="font-mono font-semibold">{formatRs(ev.fare_pkr)}</span>
                    </p>

                    {ev.early_bird_remaining > 0 && ev.early_bird_discount_pct > 0 && ev.status !== 'cancelled' && (
                      <p className="text-[12.5px] font-semibold text-[#B45309] pt-1 leading-snug">
                        Early bird: {ev.early_bird_remaining} discounted booking(s) left,{' '}
                        {ev.early_bird_discount_pct}% off
                      </p>
                    )}

                    {ev.early_bird_remaining === 0 && ev.student_discount_pct > 0 && ev.status !== 'cancelled' && (
                      <p className="text-[12.5px] font-semibold text-[#C83E70] pt-1 leading-snug">
                        Student/faculty discount: {ev.student_discount_pct}% off
                      </p>
                    )}
                  </div>
                </div>

                <div className="px-4 pb-4 pt-1">
                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => onSelectEvent(ev)}
                    className="siba-btn-primary px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Choose seats
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
