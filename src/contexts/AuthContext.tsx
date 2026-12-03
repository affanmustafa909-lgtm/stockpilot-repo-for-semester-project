import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, firebasePersistenceReady, googleAuthProvider } from '../lib/firebase.ts';
import { apiRequest, ApiError, setSessionAccessToken } from '../services/apiClient.ts';
import type { AdminProfile } from '../types/index.ts';

export interface AdminSetupStatus {
  setupRequired: boolean;
  emailLockedToEnv: boolean;
  configuredEmail: string | null;
}

interface AuthContextValue {
  firebaseUser: User | null;
  adminProfile: AdminProfile | null;
  adminSetupStatus: AdminSetupStatus | null;
  loading: boolean;
  signingIn: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (loginId: string, password: string) => Promise<void>;
  setupSingleAdmin: (data: {
    fullName?: string;
    loginId?: string;
    email?: string;
    password: string;
    confirmPassword: string;
  }) => Promise<void>;
  updateAdminSession: (token: string, profile: AdminProfile) => void;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [adminProfile, setAdminProfile] = useState<AdminProfile | null>(null);
  const [adminSetupStatus, setAdminSetupStatus] = useState<AdminSetupStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadSetupStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/admin-setup-status', {
        credentials: 'include',
      });
      if (res.ok) {
        const data = (await res.json()) as AdminSetupStatus;
        setAdminSetupStatus(data);
      }
    } catch {
      // Non-blocking fallback
    }
  }, []);

  const verifyAdminSession = useCallback(async (user: User) => {
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/auth/me', {
        credentials: 'include',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        await signOut(auth);
        setSessionAccessToken(null);
        setFirebaseUser(null);
        setAdminProfile(null);
        setAuthError(
          typeof payload.error === 'string'
            ? payload.error
            : 'Unauthorized: Access restricted to authorized StockPilot administrators.'
        );
        return;
      }
      setSessionAccessToken(null);
      setFirebaseUser(user);
      setAdminProfile(payload.profile as AdminProfile);
      setAuthError(null);
    } catch {
      setAuthError('Unable to verify administrator session with the server.');
      setAdminProfile(null);
    }
  }, []);

  const restoreCookieSession = useCallback(async () => {
    try {
      const res = await fetch('/api/auth/session', {
        credentials: 'include',
      });
      const payload = await res.json().catch(() => ({}));
      if (res.ok && payload?.authenticated && payload?.token && payload?.profile) {
        setSessionAccessToken(payload.token as string);
        setAdminProfile(payload.profile as AdminProfile);
        setAuthError(null);
        return;
      }
    } catch {
      // Unauthenticated session simply shows login page
    }
    setSessionAccessToken(null);
    setAdminProfile(null);
  }, []);

  useEffect(() => {
    loadSetupStatus();
  }, [loadSetupStatus]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      setLoading(true);
      if (!user) {
        setFirebaseUser(null);
        await restoreCookieSession();
        setLoading(false);
        return;
      }
      await verifyAdminSession(user);
      setLoading(false);
    });
    return () => unsubscribe();
  }, [verifyAdminSession, restoreCookieSession]);

  const signInWithGoogle = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await firebasePersistenceReady;
      const cred = await signInWithPopup(auth, googleAuthProvider);
      await verifyAdminSession(cred.user);
    } catch (err) {
      const msg =
        err instanceof Error && err.message.includes('popup-closed-by-user')
          ? 'Sign-in window was closed before completing authentication.'
          : err instanceof Error
            ? err.message
            : 'Failed to sign in with Google.';
      setAuthError(msg);
    } finally {
      setSigningIn(false);
    }
  }, [verifyAdminSession]);

  const signInWithEmail = useCallback(async (loginId: string, password: string) => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loginId, password }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload?.token || !payload?.profile) {
        setAuthError(
          typeof payload?.error === 'string'
            ? payload.error
            : 'Invalid Admin Login ID or password.'
        );
        return;
      }
      setFirebaseUser(null);
      setSessionAccessToken(payload.token as string);
      setAdminProfile(payload.profile as AdminProfile);
      setAuthError(null);
    } catch {
      setAuthError('Network error. Unable to reach authentication server.');
    } finally {
      setSigningIn(false);
    }
  }, []);

  const setupSingleAdmin = useCallback(
    async (data: {
      fullName?: string;
      loginId?: string;
      email?: string;
      password: string;
      confirmPassword: string;
    }) => {
      setSigningIn(true);
      setAuthError(null);
      try {
        const res = await fetch('/api/auth/setup-admin', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(data),
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok || !payload?.token || !payload?.profile) {
          setAuthError(
            typeof payload?.error === 'string'
              ? payload.error
              : 'Unable to save administrator credentials.'
          );
          await loadSetupStatus();
          return;
        }
        setFirebaseUser(null);
        setSessionAccessToken(payload.token as string);
        setAdminProfile(payload.profile as AdminProfile);
        setAdminSetupStatus({
          setupRequired: false,
          emailLockedToEnv: false,
          configuredEmail: payload.profile.email,
        });
        setAuthError(null);
      } catch {
        setAuthError('Network error. Unable to save administrator credentials.');
      } finally {
        setSigningIn(false);
      }
    },
    [loadSetupStatus]
  );

  const updateAdminSession = useCallback((token: string, profile: AdminProfile) => {
    setFirebaseUser(null);
    setSessionAccessToken(token);
    setAdminProfile(profile);
    setAuthError(null);
  }, []);

  const logout = useCallback(async () => {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
    } catch {
      // Ignore network errors during cookie cleanup
    }
    try {
      await signOut(auth);
    } catch {
      // Ignore if not signed in via Firebase
    }
    setSessionAccessToken(null);
    setFirebaseUser(null);
    setAdminProfile(null);
    setAuthError(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    try {
      const data = await apiRequest<{ profile: AdminProfile }>('/api/auth/me');
      setAdminProfile(data.profile);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 401 || err.status === 403)) {
        await logout();
      }
    }
  }, [logout]);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        adminProfile,
        adminSetupStatus,
        loading,
        signingIn,
        authError,
        signInWithGoogle,
        signInWithEmail,
        setupSingleAdmin,
        updateAdminSession,
        logout,
        refreshProfile,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
