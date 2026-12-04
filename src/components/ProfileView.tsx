import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, ShieldCheck, Ticket, UserCheck } from 'lucide-react';
import { api, setAuthToken } from '../api/client';
import {
  IBA_IET_DEPARTMENTS,
  IBA_IET_SEMESTERS,
  type AppView,
  type UserProfile,
  type UserStats,
} from '../types';
import { formatPkr, isValidAge, isValidPhone } from '../utils/validation';

interface ProfileViewProps {
  user: UserProfile;
  stats: UserStats;
  onProfileUpdated: (user: UserProfile, stats: UserStats) => void;
  onNavigate: (view: AppView) => void;
}

export function ProfileView({
  user,
  stats,
  onProfileUpdated,
  onNavigate,
}: ProfileViewProps) {
  const [fullName, setFullName] = useState(user.full_name);
  const [department, setDepartment] = useState(user.department);
  const [semester, setSemester] = useState(user.semester);
  const [age, setAge] = useState(String(user.age));
  const [phone, setPhone] = useState(user.phone);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  // One-time Admin setup state
  const [adminStatus, setAdminStatus] = useState<{ hasAdmin: boolean; passcodeConfigured: boolean } | null>(null);
  const [adminPasscode, setAdminPasscode] = useState('');
  const [claimingAdmin, setClaimingAdmin] = useState(false);
  const [adminNotice, setAdminNotice] = useState<string | null>(null);

  useEffect(() => {
    setFullName(user.full_name);
    setDepartment(user.department);
    setSemester(user.semester);
    setAge(String(user.age));
    setPhone(user.phone);
  }, [user]);

  useEffect(() => {
    api
      .getAdminStatus()
      .then(setAdminStatus)
      .catch(() => setAdminStatus(null));
  }, [user.role]);

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setSavedNotice(null);

    if (!fullName.trim() || fullName.trim().length < 2) {
      setError('Full name must be at least 2 characters.');
      return;
    }
    if (!isValidAge(age)) {
      setError('Age must be between 16 and 80.');
      return;
    }
    if (!isValidPhone(phone)) {
      setError('Enter a valid contact phone number (e.g., 0300-1234567).');
      return;
    }

    setSaving(true);
    try {
      const res = await api.updateProfile({
        fullName: fullName.trim(),
        department,
        semester,
        age: Number(age),
        phone: phone.trim(),
      });
      onProfileUpdated(res.user, res.stats);
      setSavedNotice('Your SIBA IET Khairpur profile has been saved.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleClaimAdmin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setAdminNotice(null);
    setClaimingAdmin(true);
    try {
      const res = await api.claimAdmin(adminPasscode);
      setAuthToken(res.token);
      onProfileUpdated(res.user, res.stats);
      setAdminNotice('Admin access activated. You can now open the Admin and Scan entry tabs.');
      setAdminStatus({ hasAdmin: true, passcodeConfigured: Boolean(adminStatus?.passcodeConfigured) });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to claim admin access.');
    } finally {
      setClaimingAdmin(false);
    }
  };

  const showAdminBootstrap =
    user.role !== 'admin' && adminStatus && (!adminStatus.hasAdmin || adminStatus.passcodeConfigured);

  return (
    <div className="max-w-[880px] mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#2D1B24]">
            Student profile
          </h1>
          <p className="text-sm text-[#6E4D59] mt-0.5">
            Verified IBA IET Khairpur identity used to pre-fill event bookings and prevent duplicate passes.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => onNavigate('events')}
            className="siba-btn-primary px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer"
          >
            Browse events
          </button>
          <button
            type="button"
            onClick={() => onNavigate('tickets')}
            className="siba-btn-secondary px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer"
          >
            My tickets
          </button>
        </div>
      </div>

      {/* Verified Primary Key & Metrics Strip */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="siba-card rounded-2xl p-5 md:col-span-2 flex flex-col justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#C83E70] to-[#E78AA8] text-white font-display font-bold text-lg flex items-center justify-center shrink-0">
                {user.full_name.charAt(0).toUpperCase()}
              </div>
              <div>
                <div className="font-display font-bold text-lg text-[#2D1B24] leading-tight">
                  {user.full_name}
                </div>
                <div className="text-xs text-[#7D5B67] mt-0.5">
                  {user.department} · {user.semester}
                </div>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#FFF0F5] border border-[#EBC0D0] text-[11px] font-semibold text-[#A82454] capitalize">
              <UserCheck className="w-3.5 h-3.5" />
              {user.role}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#EFE0D7]">
            <div className="rounded-xl bg-[#FDF6F0] border border-[#EAD7CB] px-3.5 py-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#8C6B77]">
                CMS ID (Primary Key)
              </div>
              <div className="font-mono font-semibold text-sm text-[#2D1B24] mt-0.5">
                {user.cms_id}
              </div>
            </div>
            <div className="rounded-xl bg-[#FDF6F0] border border-[#EAD7CB] px-3.5 py-2.5">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[#8C6B77]">
                IBA Email (Primary Key)
              </div>
              <div className="font-mono font-semibold text-sm text-[#C83E70] mt-0.5 break-all">
                {user.email}
              </div>
            </div>
          </div>
        </div>

        {/* Summary Stats */}
        <div className="siba-card rounded-2xl p-5 flex flex-col justify-between gap-3">
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-[#8C6B77]">
            <Ticket className="w-4 h-4 text-[#C83E70]" />
            Portal Activity
          </div>
          <div className="space-y-2.5">
            <div className="flex items-center justify-between text-sm">
              <span className="text-[#6E4D59]">Confirmed tickets</span>
              <span className="font-mono font-bold text-[#2D1B24]">{stats.activeTickets}</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-[#6E4D59]">Completed bookings</span>
              <span className="font-mono font-bold text-[#2D1B24]">{stats.totalOrders}</span>
            </div>
            <div className="flex items-center justify-between text-sm pt-2 border-t border-[#EFE0D7]">
              <span className="text-[#6E4D59]">Total paid</span>
              <span className="font-mono font-bold text-[#C83E70]">
                {formatPkr(stats.totalSpentPkr)}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Editable Profile Info Card (Clean student fields only) */}
      <form onSubmit={handleSave} className="siba-card rounded-2xl p-6 space-y-5">
        <div>
          <h2 className="font-display font-bold text-lg text-[#2D1B24]">
            Personal & academic details
          </h2>
          <p className="text-xs text-[#7D5B67] mt-0.5">
            Your CMS ID and @iba-suk.edu.pk email are locked as your campus primary key.
          </p>
        </div>

        {error && (
          <div className="rounded-lg border border-[#E89EB0] bg-[#FFF1F3] px-3.5 py-2.5 text-sm text-[#A51D44]">
            {error}
          </div>
        )}

        {savedNotice && (
          <div className="rounded-lg border border-[#B5DEC8] bg-[#EFFAF3] px-3.5 py-2.5 text-sm text-[#1E6A44] flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {savedNotice}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label htmlFor="prof-name" className="block text-xs font-semibold text-[#6B4D58] mb-1.5">
              Full Name
            </label>
            <input
              id="prof-name"
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="siba-input w-full rounded-lg px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label htmlFor="prof-phone" className="block text-xs font-semibold text-[#6B4D58] mb-1.5">
              Contact Phone
            </label>
            <input
              id="prof-phone"
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="siba-input w-full rounded-lg px-3.5 py-2.5 text-sm"
            />
          </div>

          <div>
            <label htmlFor="prof-dept" className="block text-xs font-semibold text-[#6B4D58] mb-1.5">
              Department
            </label>
            <select
              id="prof-dept"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="siba-input w-full rounded-lg px-3.5 py-2.5 text-sm"
            >
              {IBA_IET_DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="prof-sem" className="block text-xs font-semibold text-[#6B4D58] mb-1.5">
                Semester
              </label>
              <select
                id="prof-sem"
                value={semester}
                onChange={(e) => setSemester(e.target.value)}
                className="siba-input w-full rounded-lg px-3 py-2.5 text-sm"
              >
                {IBA_IET_SEMESTERS.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="prof-age" className="block text-xs font-semibold text-[#6B4D58] mb-1.5">
                Age
              </label>
              <input
                id="prof-age"
                type="number"
                min={16}
                max={80}
                required
                value={age}
                onChange={(e) => setAge(e.target.value)}
                className="siba-input w-full rounded-lg px-3 py-2.5 text-sm"
              />
            </div>
          </div>
        </div>

        <div className="pt-1">
          <button
            type="submit"
            disabled={saving}
            className="siba-btn-primary px-5 py-2.5 rounded-lg text-sm font-semibold cursor-pointer disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save profile'}
          </button>
        </div>
      </form>

      {adminNotice && (
        <div className="rounded-xl border border-[#B5DEC8] bg-[#EFFAF3] px-4 py-3 text-sm text-[#1E6A44] flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          {adminNotice}
        </div>
      )}

      {/* First-Run Admin Portal Setup Card (locks automatically once claimed) */}
      {showAdminBootstrap && (
        <form onSubmit={handleClaimAdmin} className="siba-card rounded-2xl p-5 sm:p-6 space-y-3">
          <div className="flex items-center gap-2 text-[#A82454]">
            <ShieldCheck className="w-5 h-5" />
            <h2 className="font-display font-bold text-base text-[#2D1B24]">
              Portal Admin Setup
            </h2>
          </div>
          <p className="text-xs text-[#6E4D59]">
            {adminStatus?.passcodeConfigured
              ? 'Enter the portal admin passcode to unlock event creation, sales analytics, CSV attendance export, and entry-staff management.'
              : 'No administrator has been assigned yet. You can claim initial Admin access on this account to manage events, sales stats, and entry staff.'}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            {adminStatus?.passcodeConfigured && (
              <input
                type="password"
                required
                value={adminPasscode}
                onChange={(e) => setAdminPasscode(e.target.value)}
                placeholder="Admin setup passcode"
                className="siba-input rounded-lg px-3.5 py-2 text-sm w-56"
              />
            )}
            <button
              type="submit"
              disabled={claimingAdmin}
              className="siba-btn-secondary px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer"
            >
              {claimingAdmin ? 'Activating...' : 'Activate Admin access'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
