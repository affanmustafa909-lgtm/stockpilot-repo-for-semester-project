import React, { useState } from 'react';
import { Eye, EyeOff, KeyRound, Mail, ShieldCheck, UserPlus } from 'lucide-react';
import { publicApiRequest, setCustomerAccessToken, useCustomerAuth } from '../../contexts/CustomerAuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import type { CustomerProfile, StoreRoute } from '../../types/index.ts';

interface StoreAuthPageProps {
  initialMode?: 'login' | 'register' | 'forgot';
  onNavigate: (route: StoreRoute) => void;
}

export function StoreAuthPage({ initialMode = 'login', onNavigate }: StoreAuthPageProps) {
  const {
    customer,
    loading: authLoading,
    login,
    register,
    loginWithGoogle,
    logout,
    refreshCustomer,
    signingIn,
    authError,
    clearAuthError,
  } = useCustomerAuth();
  const { showToast } = useToast();

  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>(initialMode);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showRegPassword, setShowRegPassword] = useState(false);
  const [showRegConfirmPassword, setShowRegConfirmPassword] = useState(false);
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [showResetConfirmPassword, setShowResetConfirmPassword] = useState(false);

  const [reg, setReg] = useState({
    fullName: '',
    email: '',
    phone: '+92 ',
    defaultCity: 'Sahiwal',
    password: '',
    confirmPassword: '',
  });

  const [forgotEmail, setForgotEmail] = useState('');
  const [resetStep, setResetStep] = useState<'request' | 'confirm'>('request');
  const [issuedCodeHint, setIssuedCodeHint] = useState<string | null>(null);
  const [resetCode, setResetCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [resetting, setResetting] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthError();
    const ok = await login(loginEmail, loginPassword);
    if (ok) {
      showToast('Welcome back to StockPilot Store!', 'success');
      onNavigate({ page: 'account', tab: 'orders' });
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAuthError();
    const ok = await register(reg);
    if (ok) {
      showToast('Customer account created successfully!', 'success');
      onNavigate({ page: 'account', tab: 'orders' });
    }
  };

  const handleGoogle = async () => {
    clearAuthError();
    const ok = await loginWithGoogle();
    if (ok) {
      showToast('Signed in with Google.', 'success');
      onNavigate({ page: 'account', tab: 'orders' });
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetting(true);
    try {
      const res = await publicApiRequest<{
        message: string;
        previewMode?: boolean;
        verificationCode?: string;
      }>('/api/store/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email: forgotEmail.trim() }),
      });
      setIssuedCodeHint(res.previewMode && res.verificationCode ? res.verificationCode : null);
      setResetStep('confirm');
      showToast(res.message || 'Check your email for the 6-digit verification code.', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not request password reset.', 'error');
    } finally {
      setResetting(false);
    }
  };

  const handleConfirmReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setResetting(true);
    try {
      const res = await publicApiRequest<{ token: string; profile: CustomerProfile }>(
        '/api/store/auth/reset-password',
        {
          method: 'POST',
          body: JSON.stringify({
            email: forgotEmail.trim(),
            resetCode: resetCode.trim(),
            newPassword,
            confirmPassword: confirmNewPassword,
          }),
        }
      );
      setCustomerAccessToken(res.token);
      await refreshCustomer();
      showToast('Password updated and signed in!', 'success');
      onNavigate({ page: 'account', tab: 'orders' });
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Failed to reset password.', 'error');
    } finally {
      setResetting(false);
    }
  };

  const inputClass =
    'mt-1 w-full rounded-xl border border-slate-200 bg-slate-50/75 px-3.5 py-2.5 text-sm text-slate-900 shadow-inner transition-colors focus:border-emerald-500 focus:bg-white focus:outline-none';

  if (!authLoading && customer) {
    return (
      <div className="relative overflow-hidden py-12 sm:py-16">
        <div className="relative mx-auto max-w-md px-4 sm:px-6">
          <div className="sp-3d-panel rounded-3xl border border-slate-200/85 bg-white p-7 sm:p-8 text-center space-y-4">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-100 text-emerald-700">
              <ShieldCheck className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-slate-900">Already Signed In</h1>
              <p className="mt-1 text-xs text-slate-500">
                Signed in as <strong className="text-slate-800">{customer.fullName}</strong> ({customer.email})
              </p>
            </div>
            <div className="flex flex-col gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => onNavigate({ page: 'account', tab: 'orders' })}
                className="w-full rounded-xl bg-emerald-600 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
              >
                Go to My Account &amp; Orders
              </button>
              <button
                type="button"
                onClick={() => onNavigate({ page: 'shop' })}
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Continue Shopping
              </button>
              <button
                type="button"
                onClick={() => logout()}
                className="text-xs font-semibold text-red-600 hover:underline pt-1"
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden py-12 sm:py-16">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 left-1/2 h-80 w-80 -translate-x-1/2 rounded-full bg-emerald-200/30 blur-3xl"
      />
      <div className="relative mx-auto max-w-md px-4 sm:px-6">
        <div className="sp-3d-panel rounded-3xl border border-slate-200/85 bg-white p-7 sm:p-8 space-y-5">
          <div className="text-center space-y-1.5">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-50 to-emerald-100/80 text-emerald-700 shadow-inner">
              {mode === 'register' ? (
                <UserPlus className="h-5 w-5" />
              ) : mode === 'forgot' ? (
                <KeyRound className="h-5 w-5" />
              ) : (
                <ShieldCheck className="h-5 w-5" />
              )}
            </div>
            <h1 className="text-xl font-bold text-slate-900">
              {mode === 'register'
                ? 'Create Customer Account'
                : mode === 'forgot'
                  ? 'Reset Your Password'
                  : 'Customer Sign In'}
            </h1>
            <p className="text-xs text-slate-500">
              Track online orders, manage delivery addresses, and checkout faster.
            </p>
          </div>

          {mode !== 'forgot' && (
            <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => {
                  clearAuthError();
                  setMode('login');
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition-all ${
                  mode === 'login' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  clearAuthError();
                  setMode('register');
                }}
                className={`rounded-lg py-2 text-xs font-semibold transition-all ${
                  mode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          {authError && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {authError}
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-3.5">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Email Address</label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <div className="flex items-center justify-between">
                  <label className="block text-xs font-semibold text-slate-700">Password</label>
                  <button
                    type="button"
                    onClick={() => {
                      clearAuthError();
                      setMode('forgot');
                      setResetStep('request');
                    }}
                    className="text-[11px] font-semibold text-emerald-700 hover:underline"
                  >
                    Forgot password?
                  </button>
                </div>
                <div className="relative mt-1">
                  <input
                    type={showLoginPassword ? 'text' : 'password'}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    className={`${inputClass} mt-0 pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowLoginPassword((prev) => !prev)}
                    aria-label={showLoginPassword ? 'Hide password' : 'Show password'}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-slate-400 transition-colors hover:text-slate-700"
                  >
                    {showLoginPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={signingIn}
                className="w-full rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white shadow-[0_10px_22px_-6px_rgba(5,150,105,0.5)] transition-all hover:-translate-y-0.5 hover:bg-emerald-700 disabled:translate-y-0 disabled:opacity-50"
              >
                {signingIn ? 'Signing in...' : 'Sign In'}
              </button>

              <div className="relative py-2 text-center text-[11px] text-slate-400">
                <span className="relative z-10 bg-white px-2">OR</span>
                <div className="absolute inset-x-0 top-1/2 border-t border-slate-200" />
              </div>

              <button
                type="button"
                onClick={handleGoogle}
                disabled={signingIn}
                className="w-full rounded-xl border border-slate-200 bg-white py-2.5 text-xs font-semibold text-slate-800 shadow-sm transition-colors hover:border-emerald-300 hover:bg-slate-50"
              >
                Continue with Google
              </button>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Full Name</label>
                <input
                  type="text"
                  required
                  value={reg.fullName}
                  onChange={(e) => setReg({ ...reg, fullName: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Email Address</label>
                <input
                  type="email"
                  required
                  value={reg.email}
                  onChange={(e) => setReg({ ...reg, email: e.target.value })}
                  className={inputClass}
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-semibold text-slate-700">Phone (+92)</label>
                  <input
                    type="text"
                    required
                    value={reg.phone}
                    onChange={(e) => setReg({ ...reg, phone: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700">City</label>
                  <input
                    type="text"
                    required
                    value={reg.defaultCity}
                    onChange={(e) => setReg({ ...reg, defaultCity: e.target.value })}
                    className={inputClass}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Password</label>
                <div className="relative mt-1">
                  <input
                    type={showRegPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    value={reg.password}
                    onChange={(e) => setReg({ ...reg, password: e.target.value })}
                    placeholder="Min 8 chars, include a number"
                    className={`${inputClass} mt-0 pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegPassword((prev) => !prev)}
                    aria-label={showRegPassword ? 'Hide password' : 'Show password'}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-slate-400 transition-colors hover:text-slate-700"
                  >
                    {showRegPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">Confirm Password</label>
                <div className="relative mt-1">
                  <input
                    type={showRegConfirmPassword ? 'text' : 'password'}
                    required
                    value={reg.confirmPassword}
                    onChange={(e) => setReg({ ...reg, confirmPassword: e.target.value })}
                    className={`${inputClass} mt-0 pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowRegConfirmPassword((prev) => !prev)}
                    aria-label={showRegConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                    className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-slate-400 transition-colors hover:text-slate-700"
                  >
                    {showRegConfirmPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={signingIn}
                className="w-full rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white shadow-[0_10px_22px_-6px_rgba(5,150,105,0.5)] transition-all hover:-translate-y-0.5 hover:bg-emerald-700 disabled:translate-y-0 disabled:opacity-50"
              >
                {signingIn ? 'Creating Account...' : 'Create Customer Account'}
              </button>
            </form>
          )}

          {mode === 'forgot' && (
            <div className="space-y-4">
              {resetStep === 'request' ? (
                <form onSubmit={handleRequestReset} className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700">Account Email</label>
                    <div className="relative mt-1">
                      <Mail className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400" />
                      <input
                        type="email"
                        required
                        value={forgotEmail}
                        onChange={(e) => setForgotEmail(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-slate-50/75 py-2.5 pr-3 pl-10 text-sm shadow-inner focus:border-emerald-500 focus:bg-white focus:outline-none"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={resetting}
                    className="w-full rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
                  >
                    {resetting ? 'Sending...' : 'Request Reset Code'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleConfirmReset} className="space-y-3">
                  {issuedCodeHint && (
                    <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                      Verification code: <span className="font-mono font-bold">{issuedCodeHint}</span>
                    </div>
                  )}
                  <input
                    type="text"
                    required
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value)}
                    placeholder="6-digit verification code"
                    className={`${inputClass} font-mono`}
                  />
                  <div className="relative mt-1">
                    <input
                      type={showResetPassword ? 'text' : 'password'}
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="New password (8+ chars with number)"
                      className={`${inputClass} mt-0 pr-10`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowResetPassword((prev) => !prev)}
                      aria-label={showResetPassword ? 'Hide new password' : 'Show new password'}
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-slate-400 transition-colors hover:text-slate-700"
                    >
                      {showResetPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                  <div className="relative mt-1">
                    <input
                      type={showResetConfirmPassword ? 'text' : 'password'}
                      required
                      value={confirmNewPassword}
                      onChange={(e) => setConfirmNewPassword(e.target.value)}
                      placeholder="Confirm new password"
                      className={`${inputClass} mt-0 pr-10`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowResetConfirmPassword((prev) => !prev)}
                      aria-label={
                        showResetConfirmPassword ? 'Hide confirm new password' : 'Show confirm new password'
                      }
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-slate-400 transition-colors hover:text-slate-700"
                    >
                      {showResetConfirmPassword ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                  <button
                    type="submit"
                    disabled={resetting}
                    className="w-full rounded-xl bg-emerald-600 py-3 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
                  >
                    {resetting ? 'Updating...' : 'Reset Password & Sign In'}
                  </button>
                </form>
              )}

              <button
                type="button"
                onClick={() => setMode('login')}
                className="w-full text-center text-xs font-semibold text-slate-600 hover:text-slate-900"
              >
                ← Back to Sign In
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
