import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { signInWithPopup } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import { ApiError } from '../services/apiClient.ts';
import type { CustomerProfile } from '../types/index.ts';

let customerMemoryToken: string | null = null;

export function setCustomerAccessToken(token: string | null) {
  customerMemoryToken = token;
}

export async function customerApiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (customerMemoryToken) {
    headers.Authorization = `Bearer ${customerMemoryToken}`;
  }

  let response: Response;
  try {
    response = await fetch(path, {
      ...options,
      credentials: 'include',
      headers: {
        ...headers,
        ...(options.headers || {}),
      },
    });
  } catch {
    throw new ApiError('Network error. Please check your connection and try again.', 0);
  }

  let data: unknown = null;
  const contentType = response.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed with status ${response.status}.`;
    throw new ApiError(message, response.status);
  }

  return data as T;
}

export async function publicApiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...options,
      credentials: 'include',
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {}),
      },
    });
  } catch {
    throw new ApiError('Network error. Please check your connection and try again.', 0);
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed with status ${response.status}.`;
    throw new ApiError(message, response.status);
  }
  return data as T;
}

interface CustomerAuthContextValue {
  customer: CustomerProfile | null;
  loading: boolean;
  signingIn: boolean;
  authError: string | null;
  login: (email: string, password: string) => Promise<boolean>;
  register: (payload: {
    fullName: string;
    email: string;
    phone: string;
    defaultCity: string;
    password: string;
    confirmPassword: string;
  }) => Promise<boolean>;
  loginWithGoogle: () => Promise<boolean>;
  logout: () => Promise<void>;
  refreshCustomer: () => Promise<void>;
  clearAuthError: () => void;
}

const CustomerAuthContext = createContext<CustomerAuthContextValue | null>(null);

export function CustomerAuthProvider({ children }: { children: React.ReactNode }) {
  const [customer, setCustomer] = useState<CustomerProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const restoreSession = useCallback(async () => {
    try {
      const res = await fetch('/api/store/auth/session', { credentials: 'include' });
      const payload = await res.json().catch(() => ({}));
      if (res.ok && payload?.authenticated && payload?.token && payload?.profile) {
        setCustomerAccessToken(payload.token as string);
        setCustomer(payload.profile as CustomerProfile);
        return;
      }
    } catch {
      // Guest user
    }
    setCustomerAccessToken(null);
    setCustomer(null);
  }, []);

  useEffect(() => {
    restoreSession().finally(() => setLoading(false));
  }, [restoreSession]);

  const login = useCallback(async (email: string, password: string) => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const res = await fetch('/api/store/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload?.token || !payload?.profile) {
        setAuthError(typeof payload?.error === 'string' ? payload.error : 'Invalid credentials.');
        return false;
      }
      setCustomerAccessToken(payload.token as string);
      setCustomer(payload.profile as CustomerProfile);
      return true;
    } catch {
      setAuthError('Network error while signing in.');
      return false;
    } finally {
      setSigningIn(false);
    }
  }, []);

  const register = useCallback(
    async (data: {
      fullName: string;
      email: string;
      phone: string;
      defaultCity: string;
      password: string;
      confirmPassword: string;
    }) => {
      setSigningIn(true);
      setAuthError(null);
      try {
        const res = await fetch('/api/store/auth/register', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok || !payload?.token || !payload?.profile) {
          setAuthError(typeof payload?.error === 'string' ? payload.error : 'Registration failed.');
          return false;
        }
        setCustomerAccessToken(payload.token as string);
        setCustomer(payload.profile as CustomerProfile);
        return true;
      } catch {
        setAuthError('Network error while creating your account.');
        return false;
      } finally {
        setSigningIn(false);
      }
    },
    []
  );

  const loginWithGoogle = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const cred = await signInWithPopup(auth, googleAuthProvider);
      const idToken = await cred.user.getIdToken();
      const res = await fetch('/api/store/auth/google', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload?.token || !payload?.profile) {
        setAuthError(
          typeof payload?.error === 'string' ? payload.error : 'Google sign-in failed.'
        );
        return false;
      }
      setCustomerAccessToken(payload.token as string);
      setCustomer(payload.profile as CustomerProfile);
      return true;
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Google sign-in cancelled.');
      return false;
    } finally {
      setSigningIn(false);
    }
  }, []);

  const logout = useCallback(async () => {
    try {
      await fetch('/api/store/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
    } catch {
      // Ignore cleanup errors
    }
    setCustomerAccessToken(null);
    setCustomer(null);
    setAuthError(null);
  }, []);

  const refreshCustomer = useCallback(async () => {
    try {
      const data = await customerApiRequest<{ profile: CustomerProfile }>('/api/customer/profile');
      setCustomer(data.profile);
    } catch {
      // Ignored if logged out
    }
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  return (
    <CustomerAuthContext.Provider
      value={{
        customer,
        loading,
        signingIn,
        authError,
        login,
        register,
        loginWithGoogle,
        logout,
        refreshCustomer,
        clearAuthError,
      }}
    >
      {children}
    </CustomerAuthContext.Provider>
  );
}

export function useCustomerAuth(): CustomerAuthContextValue {
  const ctx = useContext(CustomerAuthContext);
  if (!ctx) {
    throw new Error('useCustomerAuth must be used inside CustomerAuthProvider');
  }
  return ctx;
}
