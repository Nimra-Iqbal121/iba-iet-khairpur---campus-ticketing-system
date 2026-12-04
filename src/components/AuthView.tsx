import { useState, type FormEvent } from 'react';
import { api, setAuthToken } from '../api/client';
import {
  IBA_IET_DEPARTMENTS,
  IBA_IET_SEMESTERS,
  type UserProfile,
  type UserStats,
} from '../types';
import { isValidAge, isValidCmsId, isValidIbaIetEmail, isValidPhone } from '../utils/validation';

interface AuthViewProps {
  notice?: string | null;
  onAuthSuccess: (user: UserProfile, stats: UserStats) => void;
}

export function AuthView({ notice, onAuthSuccess }: AuthViewProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [forgotMode, setForgotMode] = useState(false);
  const [forgotEmail, setForgotEmail] = useState('');
  const [forgotMessage, setForgotMessage] = useState<string | null>(null);

  // Login fields
  const [identifier, setIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Create account fields (strictly @iba-suk.edu.pk + CMS ID, no seat preference / residence / emergency contact)
  const [cmsId, setCmsId] = useState('');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [department, setDepartment] = useState<string>(IBA_IET_DEPARTMENTS[0]);
  const [semester, setSemester] = useState<string>(IBA_IET_SEMESTERS[5]);
  const [age, setAge] = useState('21');
  const [phone, setPhone] = useState('');

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await api.login(identifier.trim(), loginPassword);
      setAuthToken(res.token);
      onAuthSuccess(res.user, res.stats);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to log in.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!isValidCmsId(cmsId)) {
      setError('Enter a valid IBA IET Khairpur CMS ID (e.g., 023-22-0145).');
      return;
    }
    if (!isValidIbaIetEmail(email)) {
      setError('Account email must end with @iba-suk.edu.pk (official IBA university email).');
      return;
    }
    if (!fullName.trim() || fullName.trim().length < 2) {
      setError('Enter your full name.');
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
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setLoading(true);
    try {
      const res = await api.register({
        cmsId: cmsId.trim(),
        email: email.trim(),
        password,
        fullName: fullName.trim(),
        department,
        semester,
        age: Number(age),
        phone: phone.trim(),
      });
      setAuthToken(res.token);
      onAuthSuccess(res.user, res.stats);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create account.');
    } finally {
      setLoading(false);
    }
  };

  const handleForgotSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setForgotMessage(null);
    setLoading(true);
    try {
      const res = await api.forgotPassword(forgotEmail.trim());
      setForgotMessage(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to send reset request.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="max-w-[540px] mx-auto px-4 sm:px-6 py-10 sm:py-14">
      <h1 className="font-display font-extrabold text-2xl sm:text-3xl text-[#2D1B24] mb-5">
        {forgotMode ? 'Reset password' : mode === 'login' ? 'Log in' : 'Create account'}
      </h1>

      {notice && (
        <div className="mb-4 rounded-xl border border-[#E7B5C8] bg-[#FFF0F5] px-4 py-3 text-sm text-[#8E204B]">
          {notice}
        </div>
      )}

      <div className="siba-card rounded-2xl p-5 sm:p-6">
        {/* Top-left tabs matching Screenshots 3 & 4 */}
        <div className="flex items-center gap-2 mb-5">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setForgotMode(false);
              setError(null);
            }}
            className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
              mode === 'login' && !forgotMode
                ? 'bg-[#FFF0F5] border border-[#D64576] text-[#A82454]'
                : 'bg-[#FDF5EE] border border-[#E5CEC2] text-[#6A4C58] hover:text-[#2D1B24]'
            }`}
          >
            Log in
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setForgotMode(false);
              setError(null);
            }}
            className={`px-3.5 py-1.5 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
              mode === 'register' && !forgotMode
                ? 'bg-[#FFF0F5] border border-[#D64576] text-[#A82454]'
                : 'bg-[#FDF5EE] border border-[#E5CEC2] text-[#6A4C58] hover:text-[#2D1B24]'
            }`}
          >
            Create account
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-lg border border-[#E89EB0] bg-[#FFF1F3] px-3.5 py-2.5 text-sm text-[#A51D44]">
            {error}
          </div>
        )}

        {forgotMode ? (
          <form onSubmit={handleForgotSubmit} className="space-y-4">
            <p className="text-sm text-[#6B4D58]">
              Enter your registered IBA university email ending in{' '}
              <span className="font-mono font-semibold text-[#C83E70]">@iba-suk.edu.pk</span>.
            </p>
            <div>
              <label htmlFor="forgot-email" className="block text-xs font-semibold text-[#6B4D58] mb-1.5">
                Email
              </label>
              <input
                id="forgot-email"
                type="email"
                required
                value={forgotEmail}
                onChange={(e) => setForgotEmail(e.target.value)}
                placeholder="name@iba-suk.edu.pk"
                className="siba-input w-full rounded-lg px-3.5 py-2.5 text-sm"
              />
            </div>

            {forgotMessage && (
              <div className="rounded-lg border border-[#B5DEC8] bg-[#EFFAF3] px-3.5 py-2.5 text-sm text-[#1E6A44]">
                {forgotMessage}
              </div>
            )}

            <div className="flex items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={loading}
                className="siba-btn-primary px-4 py-2 rounded-lg text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {loading ? 'Sending...' : 'Request reset'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setForgotMode(false);
                  setError(null);
                  setForgotMessage(null);
                }}
                className="text-sm font-medium text-[#C83E70] hover:underline cursor-pointer"
              >
                Back to log in
              </button>
            </div>
          </form>
        ) : mode === 'login' ? (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label htmlFor="login-email" className="block text-xs font-semibold text-[#6B4D58] mb-1.5">
                Email or CMS ID
              </label>
              <input
                id="login-email"
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="ayesha.memon@iba-suk.edu.pk"
                className="siba-input w-full rounded-lg px-3.5 py-2.5 text-sm"
              />
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-semibold text-[#6B4D58] mb-1.5">
                Password
              </label>
              <input
                id="login-password"
                type="password"
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="••••••••••"
                className="siba-input w-full rounded-lg px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-1">
              <button
                type="submit"
                disabled={loading}
                className="siba-btn-primary px-5 py-2 rounded-lg text-sm font-semibold cursor-pointer disabled:opacity-60"
              >
                {loading ? 'Logging in...' : 'Log in'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setForgotMode(true);
                  setForgotEmail(identifier.includes('@') ? identifier : '');
                  setError(null);
                }}
                className="text-sm font-medium text-[#C83E70] underline underline-offset-2 hover:text-[#9E2450] cursor-pointer"
              >
                Forgot password?
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleRegister} className="space-y-4">
            <p className="text-xs text-[#7D5B67] bg-[#FDF5EE] border border-[#EAD7CB] rounded-lg px-3 py-2">
              Exclusive to <strong className="text-[#2D1B24]">IBA IET Khairpur</strong>. Your{' '}
              <span className="font-mono font-semibold text-[#C83E70]">CMS ID</span> and{' '}
              <span className="font-mono font-semibold text-[#C83E70]">@iba-suk.edu.pk</span> email form your unique primary key.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="reg-cms" className="block text-xs font-semibold text-[#6B4D58] mb-1">
                  CMS ID *
                </label>
                <input
                  id="reg-cms"
                  type="text"
                  required
                  value={cmsId}
                  onChange={(e) => setCmsId(e.target.value)}
                  placeholder="023-22-0145"
                  className="siba-input w-full rounded-lg px-3 py-2 text-sm font-mono"
                />
              </div>

              <div>
                <label htmlFor="reg-email" className="block text-xs font-semibold text-[#6B4D58] mb-1">
                  IBA Email (@iba-suk.edu.pk) *
                </label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@iba-suk.edu.pk"
                  className="siba-input w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="reg-name" className="block text-xs font-semibold text-[#6B4D58] mb-1">
                  Full Name *
                </label>
                <input
                  id="reg-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Rabia Shaikh"
                  className="siba-input w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label htmlFor="reg-phone" className="block text-xs font-semibold text-[#6B4D58] mb-1">
                  Contact Phone *
                </label>
                <input
                  id="reg-phone"
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="0300-1234567"
                  className="siba-input w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label htmlFor="reg-dept" className="block text-xs font-semibold text-[#6B4D58] mb-1">
                  Department
                </label>
                <select
                  id="reg-dept"
                  value={department}
                  onChange={(e) => setDepartment(e.target.value)}
                  className="siba-input w-full rounded-lg px-3 py-2 text-sm"
                >
                  {IBA_IET_DEPARTMENTS.map((d) => (
                    <option key={d} value={d}>
                      {d}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="reg-sem" className="block text-xs font-semibold text-[#6B4D58] mb-1">
                  Semester
                </label>
                <select
                  id="reg-sem"
                  value={semester}
                  onChange={(e) => setSemester(e.target.value)}
                  className="siba-input w-full rounded-lg px-3 py-2 text-sm"
                >
                  {IBA_IET_SEMESTERS.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="reg-age" className="block text-xs font-semibold text-[#6B4D58] mb-1">
                  Age *
                </label>
                <input
                  id="reg-age"
                  type="number"
                  min={16}
                  max={80}
                  required
                  value={age}
                  onChange={(e) => setAge(e.target.value)}
                  className="siba-input w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label htmlFor="reg-password" className="block text-xs font-semibold text-[#6B4D58] mb-1">
                Password *
              </label>
              <input
                id="reg-password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 6 characters"
                className="siba-input w-full rounded-lg px-3 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="siba-btn-primary px-5 py-2.5 rounded-lg text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              {loading ? 'Creating account...' : 'Create account'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
