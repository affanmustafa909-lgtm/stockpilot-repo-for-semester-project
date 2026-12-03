import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { signInWithPopup, signOut } from 'firebase/auth';
import { auth, firebasePersistenceReady, googleAuthProvider } from '../lib/firebase.ts';
import { ApiError } from '../services/apiClient.ts';
import type { CustomerProfile, PaymentReceiptSummary } from '../types/index.ts';

const CUSTOMER_FIREBASE_HINT_KEY = 'sp_customer_remember';
const CUSTOMER_SESSION_EXPIRED_EVENT = 'stockpilot:customer-session-expired';

let customerMemoryToken: string | null = null;

function setFirebaseCustomerHint(enabled: boolean) {
  try {
    if (typeof window === 'undefined') return;
    if (enabled) {
      window.localStorage.setItem(CUSTOMER_FIREBASE_HINT_KEY, 'firebase');
    } else {
      window.localStorage.removeItem(CUSTOMER_FIREBASE_HINT_KEY);
    }
  } catch {
    // Ignore storage access errors in restricted frames
  }
}

function hasFirebaseCustomerHint(): boolean {
  try {
    return (
      typeof window !== 'undefined' &&
      window.localStorage.getItem(CUSTOMER_FIREBASE_HINT_KEY) === 'firebase'
    );
  } catch {
    return false;
  }
}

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
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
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
  } else {
    const rawText = await response.text().catch(() => '');
    if (rawText) {
      try {
        data = JSON.parse(rawText);
      } catch {
        data = null;
      }
    }
  }

  if (!response.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed with status ${response.status}.`;
    if (response.status === 401 && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(CUSTOMER_SESSION_EXPIRED_EVENT));
    }
    throw new ApiError(message, response.status);
  }

  if (data === null || data === undefined) {
    throw new ApiError(
      'Received an empty or invalid response from the server. Please try again.',
      response.status || 502
    );
  }

  return data as T;
}

export async function uploadCustomerPaymentReceipt(
  file: File,
  metadata?: { senderBank?: string; transactionReference?: string },
  orderId?: string
): Promise<PaymentReceiptSummary> {
  const formData = new FormData();
  formData.append('receipt', file);
  if (metadata?.senderBank) {
    formData.append('senderBank', metadata.senderBank);
  }
  if (metadata?.transactionReference) {
    formData.append('transactionReference', metadata.transactionReference);
  }

  const headers: Record<string, string> = {};
  if (customerMemoryToken) {
    headers.Authorization = `Bearer ${customerMemoryToken}`;
  }

  const endpoint = orderId
    ? `/api/customer/orders/${orderId}/receipt`
    : '/api/customer/payment-receipts/upload';

  let response: Response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      credentials: 'include',
      headers,
      body: formData,
    });
  } catch {
    throw new ApiError('Network error while uploading receipt. Please try again.', 0);
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Receipt upload failed with status ${response.status}.`;
    if (response.status === 401 && typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(CUSTOMER_SESSION_EXPIRED_EVENT));
    }
    throw new ApiError(message, response.status);
  }

  if (!data || typeof data !== 'object' || !('receipt' in data)) {
    throw new ApiError('Invalid server response after receipt upload.', 502);
  }

  return (data as { receipt: PaymentReceiptSummary }).receipt;
}

export async function fetchCustomerReceiptBlob(fileUrl: string): Promise<Blob> {
  const headers: Record<string, string> = {};
  if (customerMemoryToken) {
    headers.Authorization = `Bearer ${customerMemoryToken}`;
  }
  const response = await fetch(fileUrl, {
    credentials: 'include',
    headers,
  });
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    const msg =
      payload && typeof payload === 'object' && 'error' in payload
        ? String((payload as { error: unknown }).error)
        : 'Unable to load payment receipt file.';
    throw new ApiError(msg, response.status);
  }
  return response.blob();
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
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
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
  } else {
    const rawText = await response.text().catch(() => '');
    if (rawText) {
      try {
        data = JSON.parse(rawText);
      } catch {
        data = null;
      }
    }
  }

  if (!response.ok) {
    const message =
      data && typeof data === 'object' && 'error' in data && typeof (data as { error: unknown }).error === 'string'
        ? (data as { error: string }).error
        : `Request failed with status ${response.status}.`;
    throw new ApiError(message, response.status);
  }

  if (data === null || data === undefined) {
    throw new ApiError(
      'Received an empty or invalid response from the server. Please try again.',
      response.status || 502
    );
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
      // Fall back to Firebase persistent session check if available
    }

    if (hasFirebaseCustomerHint()) {
      try {
        await firebasePersistenceReady;
        await auth.authStateReady();
        const fbUser = auth.currentUser;
        if (fbUser) {
          const idToken = await fbUser.getIdToken();
          const res = await fetch('/api/store/auth/google', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idToken }),
          });
          const payload = await res.json().catch(() => ({}));
          if (res.ok && payload?.token && payload?.profile) {
            setCustomerAccessToken(payload.token as string);
            setCustomer(payload.profile as CustomerProfile);
            return;
          }
          setFirebaseCustomerHint(false);
          await signOut(auth).catch(() => {});
        } else {
          setFirebaseCustomerHint(false);
        }
      } catch {
        // Ignore transient Firebase restoration failure
      }
    }

    setCustomerAccessToken(null);
    setCustomer(null);
  }, []);

  useEffect(() => {
    restoreSession().finally(() => setLoading(false));
  }, [restoreSession]);

  useEffect(() => {
    const handleExpired = () => {
      setFirebaseCustomerHint(false);
      setCustomerAccessToken(null);
      setCustomer(null);
      signOut(auth).catch(() => {});
    };
    window.addEventListener(CUSTOMER_SESSION_EXPIRED_EVENT, handleExpired);
    return () => window.removeEventListener(CUSTOMER_SESSION_EXPIRED_EVENT, handleExpired);
  }, []);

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
      setFirebaseCustomerHint(false);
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
        setFirebaseCustomerHint(false);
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
      await firebasePersistenceReady;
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
        await signOut(auth).catch(() => {});
        setFirebaseCustomerHint(false);
        setAuthError(
          typeof payload?.error === 'string' ? payload.error : 'Google sign-in failed.'
        );
        return false;
      }
      setFirebaseCustomerHint(true);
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
    const hadFirebaseHint = hasFirebaseCustomerHint();
    setFirebaseCustomerHint(false);
    try {
      await fetch('/api/store/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
    } catch {
      // Ignore cleanup errors
    }
    if (hadFirebaseHint || auth.currentUser) {
      await signOut(auth).catch(() => {});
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
