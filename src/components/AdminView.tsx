import { useState, type FormEvent } from 'react';
import { api } from '../api/client';
import {
  EVENT_CATEGORIES,
  type CampusEvent,
  type EventSalesStats,
} from '../types';
import { formatDisplayDate, formatPkr } from '../utils/validation';

interface AdminViewProps {
  events: CampusEvent[];
  onEventsChanged: () => Promise<void>;
}

export function AdminView({ events, onEventsChanged }: AdminViewProps) {
  // Create event form matching Screenshot 10 exact fields & defaults
  const [title, setTitle] = useState('');
  const [venue, setVenue] = useState('');
  const [dateTime, setDateTime] = useState('2026-12-25T17:00');
  const [category, setCategory] = useState<string>('Seminar');
  const [organizer, setOrganizer] = useState('');
  const [studentDiscountPct, setStudentDiscountPct] = useState('0');
  const [earlyBirdLimit, setEarlyBirdLimit] = useState('0');
  const [earlyBirdDiscountPct, setEarlyBirdDiscountPct] = useState('0');
  const [rowsCount, setRowsCount] = useState('5');
  const [seatsPerRow, setSeatsPerRow] = useState('10');
  const [price, setPrice] = useState('500');
  const [creating, setCreating] = useState(false);
  const [createMsg, setCreateMsg] = useState<string | null>(null);
  const [createErr, setCreateErr] = useState<string | null>(null);

  // Give entry-staff access form matching Screenshot 10 & 11
  const [staffEmail, setStaffEmail] = useState('');
  const [staffBusy, setStaffBusy] = useState(false);
  const [staffMsg, setStaffMsg] = useState<string | null>(null);
  const [staffErr, setStaffErr] = useState<string | null>(null);

  // Sales actions state matching Screenshot 11
  const [expandedStats, setExpandedStats] = useState<Record<string, EventSalesStats>>({});
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<{
    title: string;
    venue: string;
    eventDate: string;
    eventTime: string;
    category: string;
    organizer: string;
    farePkr: string;
    studentDiscountPct: string;
    earlyBirdLimit: string;
    earlyBirdDiscountPct: string;
  } | null>(null);
  const [salesError, setSalesError] = useState<string | null>(null);
  const [salesNotice, setSalesNotice] = useState<string | null>(null);
  const [busyEventId, setBusyEventId] = useState<string | null>(null);

  const handleCreateEvent = async (e: FormEvent) => {
    e.preventDefault();
    setCreateErr(null);
    setCreateMsg(null);
    setCreating(true);
    try {
      const res = await api.createEvent({
        title: title.trim(),
        venue: venue.trim(),
        dateTime,
        category,
        organizer: organizer.trim(),
        studentDiscountPct: Number(studentDiscountPct) || 0,
        earlyBirdLimit: Number(earlyBirdLimit) || 0,
        earlyBirdDiscountPct: Number(earlyBirdDiscountPct) || 0,
        rowsCount: Number(rowsCount) || 5,
        seatsPerRow: Number(seatsPerRow) || 10,
        price: Number(price) || 0,
      });
      setCreateMsg(`Created "${res.event.title}" (${res.event.rows_count}×${res.event.seats_per_row} seats).`);
      setTitle('');
      setVenue('');
      setOrganizer('');
      await onEventsChanged();
    } catch (err) {
      setCreateErr(err instanceof Error ? err.message : 'Unable to create event.');
    } finally {
      setCreating(false);
    }
  };

  const handleMakeStaff = async (e: FormEvent) => {
    e.preventDefault();
    setStaffErr(null);
    setStaffMsg(null);
    setStaffBusy(true);
    try {
      const res = await api.makeEntryStaff(staffEmail.trim());
      setStaffMsg(res.message);
      setStaffEmail('');
    } catch (err) {
      setStaffErr(err instanceof Error ? err.message : 'Unable to grant entry-staff access.');
    } finally {
      setStaffBusy(false);
    }
  };

  const handleToggleStats = async (ev: CampusEvent) => {
    setSalesError(null);
    if (expandedStats[ev.id]) {
      setExpandedStats((prev) => {
        const next = { ...prev };
        delete next[ev.id];
        return next;
      });
      return;
    }
    setBusyEventId(ev.id);
    try {
      const res = await api.getEventStats(ev.id);
      setExpandedStats((prev) => ({ ...prev, [ev.id]: res.stats }));
    } catch (err) {
      setSalesError(err instanceof Error ? err.message : 'Unable to load stats.');
    } finally {
      setBusyEventId(null);
    }
  };

  const handleDownloadCsv = async (ev: CampusEvent) => {
    setSalesError(null);
    setBusyEventId(ev.id);
    try {
      const slug = ev.title.replace(/[^a-z0-9]+/gi, '-').toLowerCase();
      await api.downloadAttendanceCsv(ev.id, slug);
      setSalesNotice(`Downloaded attendance CSV for ${ev.title}.`);
    } catch (err) {
      setSalesError(err instanceof Error ? err.message : 'Unable to download CSV.');
    } finally {
      setBusyEventId(null);
    }
  };

  const handleStartEdit = (ev: CampusEvent) => {
    setSalesError(null);
    setSalesNotice(null);
    if (editingEventId === ev.id) {
      setEditingEventId(null);
      setEditDraft(null);
      return;
    }
    setEditingEventId(ev.id);
    setEditDraft({
      title: ev.title,
      venue: ev.venue,
      eventDate: ev.event_date,
      eventTime: ev.event_time,
      category: ev.category,
      organizer: ev.organizer,
      farePkr: String(ev.fare_pkr),
      studentDiscountPct: String(ev.student_discount_pct),
      earlyBirdLimit: String(ev.early_bird_limit),
      earlyBirdDiscountPct: String(ev.early_bird_discount_pct),
    });
  };

  const handleSaveEdit = async (e: FormEvent, eventId: string) => {
    e.preventDefault();
    if (!editDraft) return;
    setBusyEventId(eventId);
    setSalesError(null);
    try {
      await api.updateEvent(eventId, {
        title: editDraft.title,
        venue: editDraft.venue,
        eventDate: editDraft.eventDate,
        eventTime: editDraft.eventTime,
        category: editDraft.category,
        organizer: editDraft.organizer,
        farePkr: Number(editDraft.farePkr) || 0,
        studentDiscountPct: Number(editDraft.studentDiscountPct) || 0,
        earlyBirdLimit: Number(editDraft.earlyBirdLimit) || 0,
        earlyBirdDiscountPct: Number(editDraft.earlyBirdDiscountPct) || 0,
      });
      setEditingEventId(null);
      setEditDraft(null);
      setSalesNotice('Event updated successfully.');
      await onEventsChanged();
    } catch (err) {
      setSalesError(err instanceof Error ? err.message : 'Unable to update event.');
    } finally {
      setBusyEventId(null);
    }
  };

  const handleCancelEvent = async (ev: CampusEvent) => {
    setBusyEventId(ev.id);
    setSalesError(null);
    try {
      await api.cancelEvent(ev.id);
      setSalesNotice(`Marked "${ev.title}" as cancelled.`);
      await onEventsChanged();
    } catch (err) {
      setSalesError(err instanceof Error ? err.message : 'Unable to cancel event.');
    } finally {
      setBusyEventId(null);
    }
  };

  const handleDeleteEvent = async (ev: CampusEvent) => {
    setBusyEventId(ev.id);
    setSalesError(null);
    try {
      await api.deleteEvent(ev.id);
      setSalesNotice(`Deleted "${ev.title}".`);
      await onEventsChanged();
    } catch (err) {
      setSalesError(err instanceof Error ? err.message : 'Unable to delete event.');
    } finally {
      setBusyEventId(null);
    }
  };

  return (
    <div className="max-w-[820px] mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#2D1B24]">
        Admin
      </h1>

      {/* 1. Create Event Card matching Screenshot 10 */}
      <form onSubmit={handleCreateEvent} className="siba-card rounded-2xl p-5 sm:p-6 space-y-4">
        <h2 className="font-display font-bold text-base text-[#2D1B24]">
          Create event
        </h2>

        {createErr && (
          <div className="rounded-lg border border-[#E89EB0] bg-[#FFF1F3] px-3.5 py-2 text-sm text-[#A51D44]">
            {createErr}
          </div>
        )}
        {createMsg && (
          <div className="rounded-lg border border-[#B5DEC8] bg-[#EFFAF3] px-3.5 py-2 text-sm text-[#1E6A44]">
            {createMsg}
          </div>
        )}

        {/* Row 1: Title, Venue, Date and time */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div>
            <label htmlFor="adm-title" className="block text-xs font-semibold text-[#6B4D58] mb-1">
              Title
            </label>
            <input
              id="adm-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Robotics Expo"
              className="siba-input w-full rounded-lg px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="adm-venue" className="block text-xs font-semibold text-[#6B4D58] mb-1">
              Venue
            </label>
            <input
              id="adm-venue"
              type="text"
              required
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              placeholder="e.g., Fab Lab"
              className="siba-input w-full rounded-lg px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="adm-dt" className="block text-xs font-semibold text-[#6B4D58] mb-1">
              Date and time
            </label>
            <input
              id="adm-dt"
              type="datetime-local"
              required
              value={dateTime}
              onChange={(e) => setDateTime(e.target.value)}
              className="siba-input w-full rounded-lg px-3 py-2 text-sm"
            />
          </div>
        </div>

        {/* Row 2: Category, Organizer, Student/faculty discount (%) */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div>
            <label htmlFor="adm-cat" className="block text-xs font-semibold text-[#6B4D58] mb-1">
              Category
            </label>
            <select
              id="adm-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="siba-input w-full rounded-lg px-3 py-2 text-sm"
            >
              {EVENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="adm-org" className="block text-xs font-semibold text-[#6B4D58] mb-1">
              Organizer (department or society)
            </label>
            <input
              id="adm-org"
              type="text"
              required
              value={organizer}
              onChange={(e) => setOrganizer(e.target.value)}
              placeholder="Department of CS"
              className="siba-input w-full rounded-lg px-3 py-2 text-sm"
            />
          </div>

          <div>
            <label htmlFor="adm-studisc" className="block text-xs font-semibold text-[#6B4D58] mb-1">
              Student/faculty discount (%)
            </label>
            <input
              id="adm-studisc"
              type="number"
              min={0}
              max={90}
              value={studentDiscountPct}
              onChange={(e) => setStudentDiscountPct(e.target.value)}
              className="siba-input w-full rounded-lg px-3 py-2 text-sm font-mono"
            />
          </div>
        </div>

        {/* Row 3: Early-bird limit, Early-bird discount (%) */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
          <div>
            <label htmlFor="adm-eblimit" className="block text-xs font-semibold text-[#6B4D58] mb-1">
              Early-bird: first N bookings (0 = off)
            </label>
            <input
              id="adm-eblimit"
              type="number"
              min={0}
              value={earlyBirdLimit}
              onChange={(e) => setEarlyBirdLimit(e.target.value)}
              className="siba-input w-full rounded-lg px-3 py-2 text-sm font-mono"
            />
          </div>

          <div>
            <label htmlFor="adm-ebdisc" className="block text-xs font-semibold text-[#6B4D58] mb-1">
              Early-bird discount (%)
            </label>
            <input
              id="adm-ebdisc"
              type="number"
              min={0}
              max={90}
              value={earlyBirdDiscountPct}
              onChange={(e) => setEarlyBirdDiscountPct(e.target.value)}
              className="siba-input w-full rounded-lg px-3 py-2 text-sm font-mono"
            />
          </div>
        </div>

        {/* Row 4: Rows, Seats per row, Price */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
          <div>
            <label htmlFor="adm-rows" className="block text-xs font-semibold text-[#6B4D58] mb-1">
              Rows
            </label>
            <input
              id="adm-rows"
              type="number"
              min={1}
              max={20}
              value={rowsCount}
              onChange={(e) => setRowsCount(e.target.value)}
              className="siba-input w-full rounded-lg px-3 py-2 text-sm font-mono"
            />
          </div>

          <div>
            <label htmlFor="adm-spr" className="block text-xs font-semibold text-[#6B4D58] mb-1">
              Seats per row
            </label>
            <input
              id="adm-spr"
              type="number"
              min={1}
              max={16}
              value={seatsPerRow}
              onChange={(e) => setSeatsPerRow(e.target.value)}
              className="siba-input w-full rounded-lg px-3 py-2 text-sm font-mono"
            />
          </div>

          <div>
            <label htmlFor="adm-price" className="block text-xs font-semibold text-[#6B4D58] mb-1">
              Price
            </label>
            <input
              id="adm-price"
              type="number"
              min={0}
              value={price}
              onChange={(e) => setPrice(e.target.value)}
              className="siba-input w-full rounded-lg px-3 py-2 text-sm font-mono"
            />
          </div>
        </div>

        <div className="pt-1">
          <button
            type="submit"
            disabled={creating}
            className="siba-btn-primary px-5 py-2.5 rounded-lg text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {creating ? 'Creating...' : 'Create event'}
          </button>
        </div>
      </form>

      {/* 2. Give entry-staff access Card matching Screenshots 10 & 11 */}
      <form onSubmit={handleMakeStaff} className="siba-card rounded-2xl p-5 sm:p-6 space-y-3.5">
        <h2 className="font-display font-bold text-base text-[#2D1B24]">
          Give entry-staff access
        </h2>

        {staffErr && (
          <div className="rounded-lg border border-[#E89EB0] bg-[#FFF1F3] px-3.5 py-2 text-sm text-[#A51D44]">
            {staffErr}
          </div>
        )}
        {staffMsg && (
          <div className="rounded-lg border border-[#B5DEC8] bg-[#EFFAF3] px-3.5 py-2 text-sm text-[#1E6A44]">
            {staffMsg}
          </div>
        )}

        <div>
          <label htmlFor="adm-staff-email" className="block text-xs font-semibold text-[#6B4D58] mb-1.5">
            Email of a registered user
          </label>
          <input
            id="adm-staff-email"
            type="email"
            required
            value={staffEmail}
            onChange={(e) => setStaffEmail(e.target.value)}
            placeholder="rabia.shaikh@iba-suk.edu.pk"
            className="siba-input w-full rounded-lg px-3.5 py-2.5 text-sm"
          />
        </div>

        <div>
          <button
            type="submit"
            disabled={staffBusy}
            className="siba-btn-primary px-5 py-2.5 rounded-lg text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {staffBusy ? 'Updating...' : 'Make entry staff'}
          </button>
        </div>
      </form>

      {/* 3. Sales Section matching Screenshot 11 */}
      <section className="space-y-3">
        <h2 className="font-display font-bold text-base text-[#2D1B24]">Sales</h2>

        {salesError && (
          <div className="rounded-lg border border-[#E89EB0] bg-[#FFF1F3] px-3.5 py-2 text-sm text-[#A51D44]">
            {salesError}
          </div>
        )}
        {salesNotice && (
          <div className="rounded-lg border border-[#B5DEC8] bg-[#EFFAF3] px-3.5 py-2 text-sm text-[#1E6A44]">
            {salesNotice}
          </div>
        )}

        <div className="space-y-3">
          {events.map((ev) => {
            const stats = expandedStats[ev.id];
            const isEditing = editingEventId === ev.id && editDraft !== null;
            const isBusy = busyEventId === ev.id;

            return (
              <div key={ev.id} className="siba-card rounded-2xl p-4 sm:p-5 space-y-4">
                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="mr-auto">
                    <div className="flex items-center gap-2">
                      <span className="font-display font-bold text-sm sm:text-base text-[#2D1B24]">
                        {ev.title}
                      </span>
                      {ev.status === 'cancelled' && (
                        <span className="px-2 py-0.5 rounded-full bg-[#F4E3E7] text-[#8E2A48] text-[11px] font-semibold">
                          Cancelled
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-[#7D5B67]">
                      {ev.venue} · {formatDisplayDate(ev.event_date)} · {ev.booked_seats}/{ev.total_seats} seats sold
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleToggleStats(ev)}
                      className="siba-btn-secondary px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      {stats ? 'Hide stats' : 'Show stats'}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDownloadCsv(ev)}
                      className="siba-btn-secondary px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      Download attendance (CSV)
                    </button>
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleStartEdit(ev)}
                      className="siba-btn-secondary px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                    >
                      {isEditing ? 'Close edit' : 'Edit'}
                    </button>
                    {ev.status !== 'cancelled' && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleCancelEvent(ev)}
                        className="siba-btn-secondary px-3 py-1.5 rounded-lg text-xs font-semibold text-[#9A3412] cursor-pointer"
                      >
                        Cancel event
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => handleDeleteEvent(ev)}
                      className="siba-btn-secondary px-3 py-1.5 rounded-lg text-xs font-semibold text-[#A51D44] cursor-pointer"
                    >
                      Delete
                    </button>
                  </div>
                </div>

                {/* Expanded Stats */}
                {stats && (
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 pt-3 border-t border-[#EFE0D7] text-xs">
                    <div className="rounded-xl bg-[#FDF6F0] border border-[#EAD7CB] p-3">
                      <div className="text-[#8C6B77]">Bookings</div>
                      <div className="font-mono font-bold text-[#2D1B24] text-sm mt-0.5">
                        {stats.bookingsCount}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#FDF6F0] border border-[#EAD7CB] p-3">
                      <div className="text-[#8C6B77]">Seats Sold</div>
                      <div className="font-mono font-bold text-[#2D1B24] text-sm mt-0.5">
                        {stats.seatsSold} / {stats.capacity}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#FDF6F0] border border-[#EAD7CB] p-3">
                      <div className="text-[#8C6B77]">Checked In</div>
                      <div className="font-mono font-bold text-[#1E754A] text-sm mt-0.5">
                        {stats.checkedInCount}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#FDF6F0] border border-[#EAD7CB] p-3">
                      <div className="text-[#8C6B77]">Discounts</div>
                      <div className="font-mono font-bold text-[#B45309] text-sm mt-0.5">
                        {formatPkr(stats.totalDiscountPkr)}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#FFF0F5] border border-[#EBC0D0] p-3">
                      <div className="text-[#8E204B]">Net Revenue</div>
                      <div className="font-mono font-bold text-[#C83E70] text-sm mt-0.5">
                        {formatPkr(stats.netRevenuePkr)}
                      </div>
                    </div>
                  </div>
                )}

                {/* Inline Edit Form */}
                {isEditing && editDraft && (
                  <form
                    onSubmit={(e) => handleSaveEdit(e, ev.id)}
                    className="pt-3 border-t border-[#EFE0D7] space-y-3"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-[#6B4D58] mb-1">
                          Title
                        </label>
                        <input
                          type="text"
                          required
                          value={editDraft.title}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, title: e.target.value })
                          }
                          className="siba-input w-full rounded-lg px-3 py-1.5 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#6B4D58] mb-1">
                          Venue
                        </label>
                        <input
                          type="text"
                          required
                          value={editDraft.venue}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, venue: e.target.value })
                          }
                          className="siba-input w-full rounded-lg px-3 py-1.5 text-sm"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-[#6B4D58] mb-1">
                          Price (Rs)
                        </label>
                        <input
                          type="number"
                          min={0}
                          required
                          value={editDraft.farePkr}
                          onChange={(e) =>
                            setEditDraft({ ...editDraft, farePkr: e.target.value })
                          }
                          className="siba-input w-full rounded-lg px-3 py-1.5 text-sm font-mono"
                        />
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="submit"
                        disabled={isBusy}
                        className="siba-btn-primary px-4 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                      >
                        Save changes
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingEventId(null);
                          setEditDraft(null);
                        }}
                        className="siba-btn-secondary px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
