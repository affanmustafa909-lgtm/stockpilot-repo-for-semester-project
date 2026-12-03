import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { Logo } from '../components/ui/Logo.tsx';
import { useAuth } from '../contexts/AuthContext.tsx';

export function LoginPage({ onOpenStorefront }: { onOpenStorefront?: () => void } = {}) {
  const {
    adminSetupStatus,
    signInWithGoogle,
    signInWithEmail,
    setupSingleAdmin,
    signingIn,
    authError,
    clearAuthError,
  } = useAuth();

  const [imgBroken, setImgBroken] = useState(false);
  const [preferStandardLogin, setPreferStandardLogin] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const showSetupForm = Boolean(adminSetupStatus?.setupRequired) && !preferStandardLogin;
  const effectiveEmail =
    showSetupForm && adminSetupStatus?.emailLockedToEnv && adminSetupStatus?.configuredEmail
      ? adminSetupStatus.configuredEmail
      : email;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearAuthError();

    const trimmedLoginId = effectiveEmail.trim().toLowerCase();
    if (!trimmedLoginId || trimmedLoginId.length < 3) {
      setLocalError('Please enter your Admin Login ID.');
      return;
    }

    if (!password) {
      setLocalError('Please enter your password.');
      return;
    }

    if (showSetupForm) {
      if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
        setLocalError('Password must be at least 8 characters and include both letters and numbers.');
        return;
      }
      if (password !== confirmPassword) {
        setLocalError('Password and confirmation do not match.');
        return;
      }
      await setupSingleAdmin({
        fullName: fullName.trim() || 'Store Administrator',
        loginId: trimmedLoginId,
        password,
        confirmPassword,
      });
      return;
    }

    await signInWithEmail(trimmedLoginId, password);
  };

  const displayedError = localError || authError;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:grid lg:grid-cols-2 lg:items-stretch">
      {/* Left Brand & Authentication Column */}
      <div className="flex flex-col justify-between bg-white px-6 py-8 sm:px-12 lg:px-16 lg:py-10 border-b lg:border-b-0 lg:border-r border-slate-200">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Logo size="lg" />
          <div className="flex items-center gap-3">
            {onOpenStorefront && (
              <button
                type="button"
                onClick={onOpenStorefront}
                className="text-xs font-semibold text-emerald-700 hover:underline"
              >
                ← Online Store
              </button>
            )}
            <span className="text-xs font-medium text-slate-400">PKR · Asia/Karachi</span>
          </div>
        </div>

        <div className="my-8 max-w-md w-full mx-auto lg:mx-0">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700">
            <Lock className="h-3.5 w-3.5" />
            <span>
              {showSetupForm
                ? 'One-Time Single-Admin Setup'
                : 'Authorized Administrator Portal'}
            </span>
          </div>

          <h1 className="mt-2.5 text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl [text-wrap:balance]">
            {showSetupForm
              ? 'Set your Admin Login ID & password.'
              : 'Sign in to manage your store.'}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            {showSetupForm
              ? 'Configure the single authorized Login ID and password for your StockPilot Admin Panel. Once saved, setup locks automatically and only this account can enter.'
              : 'Restricted access for the single authorized StockPilot administrator. Public registration and customer accounts are not permitted here.'}
          </p>

          {displayedError && (
            <div
              role="alert"
              className="mt-5 flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-3.5 text-sm text-red-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <div className="flex-1">
                <p className="font-semibold">
                  {showSetupForm ? 'Setup Validation Error' : 'Administrator Access Denied'}
                </p>
                <p className="mt-0.5 text-xs leading-relaxed text-red-700">{displayedError}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setLocalError(null);
                  clearAuthError();
                }}
                className="text-xs font-semibold text-red-700 underline hover:text-red-900"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Admin Login ID & Password Form */}
          <form onSubmit={handleSubmit} className="mt-6 space-y-3.5" noValidate>
            {showSetupForm && (
              <div>
                <label htmlFor="auth-fullname" className="block text-xs font-semibold text-slate-700">
                  Administrator Name
                </label>
                <input
                  id="auth-fullname"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Store Administrator"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-email" className="block text-xs font-semibold text-slate-700">
                Admin Login ID
              </label>
              <div className="relative mt-1">
                <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="auth-email"
                  type="text"
                  required
                  autoComplete="username"
                  readOnly={
                    showSetupForm &&
                    Boolean(adminSetupStatus?.emailLockedToEnv && adminSetupStatus?.configuredEmail)
                  }
                  value={effectiveEmail}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Enter authorized Admin Login ID"
                  className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pr-3 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none read-only:bg-slate-50 read-only:text-slate-600"
                />
              </div>
            </div>

            <div>
              <label htmlFor="auth-password" className="block text-xs font-semibold text-slate-700">
                {showSetupForm ? 'Create Admin Password (8+ chars with letters & numbers)' : 'Password'}
              </label>
              <div className="relative mt-1">
                <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  id="auth-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete={showSetupForm ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={showSetupForm ? 'Create strong password' : 'Enter administrator password'}
                  className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pr-10 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {showSetupForm && (
              <div>
                <label
                  htmlFor="auth-confirm-password"
                  className="block text-xs font-semibold text-slate-700"
                >
                  Confirm Admin Password
                </label>
                <div className="relative mt-1">
                  <Lock className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    id="auth-confirm-password"
                    type={showConfirmPassword ? 'text' : 'password'}
                    required
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Confirm password"
                    className="w-full rounded-lg border border-slate-200 bg-white py-2.5 pr-10 pl-9 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPassword((prev) => !prev)}
                    aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-slate-400 hover:text-slate-700"
                  >
                    {showConfirmPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={signingIn}
              className="w-full rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {signingIn
                ? showSetupForm
                  ? 'Saving Single Admin...'
                  : 'Verifying Access...'
                : showSetupForm
                  ? 'Save Single Admin & Enter Portal'
                  : 'Sign In to Admin Portal'}
            </button>
          </form>

          {adminSetupStatus?.setupRequired && (
            <div className="mt-3 text-center">
              <button
                type="button"
                onClick={() => {
                  setLocalError(null);
                  clearAuthError();
                  setPreferStandardLogin((prev) => !prev);
                }}
                className="text-xs font-semibold text-emerald-700 hover:underline"
              >
                {showSetupForm
                  ? 'Already have an authorized Google account? Sign in instead'
                  : 'Need to set your single Admin email & password? Open initial setup'}
              </button>
            </div>
          )}

          {/* Divider */}
          <div className="my-5 flex items-center gap-3">
            <div className="h-px flex-1 bg-slate-200" />
            <span className="text-[11px] font-medium text-slate-400 uppercase tracking-wider">
              or continue with
            </span>
            <div className="h-px flex-1 bg-slate-200" />
          </div>

          {/* Google Workspace Sign In */}
          <button
            type="button"
            onClick={signInWithGoogle}
            disabled={signingIn}
            className="flex w-full items-center justify-center gap-3 rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fill="#EA4335"
                d="M12 5c1.6 0 3 .6 4.1 1.7l3.1-3.1C17.3 1.8 14.8 1 12 1 7.4 1 3.5 3.6 1.6 7.4l3.7 2.8C6.2 7.2 8.9 5 12 5z"
              />
              <path
                fill="#4285F4"
                d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6l3.7 2.9c2.2-2 3.7-5 3.7-8.7z"
              />
              <path
                fill="#FBBC05"
                d="M5.3 14.8c-.2-.8-.4-1.8-.4-2.8s.2-2 .4-2.8L1.6 6.4C.6 8.4 0 10.6 0 13s.6 4.6 1.6 6.6l3.7-2.8z"
              />
              <path
                fill="#34A853"
                d="M12 24c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3.1 0-5.8-2.1-6.7-5L1.6 17.1C3.5 21.1 7.4 24 12 24z"
              />
            </svg>
            <span>Sign in with Authorized Google Account</span>
          </button>

          <div className="mt-5 space-y-2 border-t border-slate-100 pt-4 text-xs text-slate-500">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>Single-administrator security policy active · public signup disabled</span>
            </div>
            <div className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>Server-verified sessions on every protected Admin Portal route</span>
            </div>
          </div>
        </div>

        <p className="text-xs text-slate-400">
          StockPilot Inventory &amp; Sales Management System · Pakistan Retail Edition
        </p>
      </div>

      {/* Right Editorial Showcase Column */}
      <div className="relative hidden lg:flex flex-col justify-end bg-slate-900 overflow-hidden">
        {!imgBroken ? (
          <img
            src="/src/assets/images/stockpilot_login_showcase_1795882748860.jpg"
            alt="Organized StockPilot retail inventory warehouse shelving"
            referrerPolicy="no-referrer"
            onError={() => setImgBroken(true)}
            className="absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-slate-800 to-emerald-950" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/90 via-slate-950/40 to-transparent" />

        <div className="relative z-10 p-12 text-white">
          <p className="text-xs font-semibold tracking-wide text-emerald-400">
            Transactional Stock Integrity
          </p>
          <h2 className="mt-2 max-w-lg text-2xl font-bold leading-snug">
            Every purchase restock, retail invoice, and manual adjustment stays synchronized in real
            time.
          </h2>
          <div className="mt-6 grid max-w-lg grid-cols-3 gap-4 border-t border-white/15 pt-5 text-xs">
            <div>
              <p className="font-semibold text-white">Atomic Sales</p>
              <p className="mt-0.5 text-slate-300">Prevents overselling</p>
            </div>
            <div>
              <p className="font-semibold text-white">PKR Invoices</p>
              <p className="mt-0.5 text-slate-300">Print & PDF ready</p>
            </div>
            <div>
              <p className="font-semibold text-white">Audit Ledger</p>
              <p className="mt-0.5 text-slate-300">Full stock history</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
