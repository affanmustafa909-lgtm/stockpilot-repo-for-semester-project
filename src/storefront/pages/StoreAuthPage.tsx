import React, { useState } from 'react';
import { KeyRound, Mail, ShieldCheck, UserPlus } from 'lucide-react';
import { publicApiRequest, setCustomerAccessToken, useCustomerAuth } from '../../contexts/CustomerAuthContext.tsx';
import { useToast } from '../../contexts/ToastContext.tsx';
import type { CustomerProfile, StoreRoute } from '../../types/index.ts';

interface StoreAuthPageProps {
  initialMode?: 'login' | 'register' | 'forgot';
  onNavigate: (route: StoreRoute) => void;
}

export function StoreAuthPage({ initialMode = 'login', onNavigate }: StoreAuthPageProps) {
  const { login, register, loginWithGoogle, refreshCustomer, signingIn, authError, clearAuthError } =
    useCustomerAuth();
  const { showToast } = useToast();

  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>(initialMode);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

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

  return (
    <div className="mx-auto max-w-md px-4 py-12 sm:px-6">
      <div className="rounded-2xl border border-slate-200 bg-white p-7 shadow-sm space-y-5">
        <div className="text-center space-y-1">
          <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700">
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
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => {
                clearAuthError();
                setMode('login');
              }}
              className={`rounded-md py-2 text-xs font-semibold ${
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
              className={`rounded-md py-2 text-xs font-semibold ${
                mode === 'register' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              Create Account
            </button>
          </div>
        )}

        {authError && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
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
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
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
              <input
                type="password"
                required
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={signingIn}
              className="w-full rounded-lg bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
            >
              {signingIn ? 'Signing in...' : 'Sign In'}
            </button>

            <div className="relative py-2 text-center text-[11px] text-slate-400">
              <span className="bg-white px-2 relative z-10">OR</span>
              <div className="absolute inset-x-0 top-1/2 border-t border-slate-200" />
            </div>

            <button
              type="button"
              onClick={handleGoogle}
              disabled={signingIn}
              className="w-full rounded-lg border border-slate-300 bg-white py-2.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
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
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Email Address</label>
              <input
                type="email"
                required
                value={reg.email}
                onChange={(e) => setReg({ ...reg, email: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700">Phone (+92)</label>
                <input
                  type="text"
                  required
                  value={reg.phone}
                  onChange={(e) => setReg({ ...reg, phone: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700">City</label>
                <input
                  type="text"
                  required
                  value={reg.defaultCity}
                  onChange={(e) => setReg({ ...reg, defaultCity: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Password</label>
              <input
                type="password"
                required
                minLength={8}
                value={reg.password}
                onChange={(e) => setReg({ ...reg, password: e.target.value })}
                placeholder="Min 8 chars, include a number"
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700">Confirm Password</label>
              <input
                type="password"
                required
                value={reg.confirmPassword}
                onChange={(e) => setReg({ ...reg, confirmPassword: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={signingIn}
              className="w-full rounded-lg bg-emerald-600 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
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
                    <Mail className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input
                      type="email"
                      required
                      value={forgotEmail}
                      onChange={(e) => setForgotEmail(e.target.value)}
                      className="w-full rounded-lg border border-slate-200 py-2 pr-3 pl-9 text-sm"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={resetting}
                  className="w-full rounded-lg bg-emerald-600 py-2.5 text-sm font-semibold text-white"
                >
                  {resetting ? 'Sending...' : 'Request Reset Code'}
                </button>
              </form>
            ) : (
              <form onSubmit={handleConfirmReset} className="space-y-3">
                {issuedCodeHint && (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800">
                    Verification code: <span className="font-mono font-bold">{issuedCodeHint}</span>
                  </div>
                )}
                <input
                  type="text"
                  required
                  value={resetCode}
                  onChange={(e) => setResetCode(e.target.value)}
                  placeholder="6-digit verification code"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 font-mono text-sm"
                />
                <input
                  type="password"
                  required
                  minLength={8}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New password (8+ chars with number)"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
                <input
                  type="password"
                  required
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder="Confirm new password"
                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  disabled={resetting}
                  className="w-full rounded-lg bg-emerald-600 py-2.5 text-sm font-semibold text-white"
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
  );
}
