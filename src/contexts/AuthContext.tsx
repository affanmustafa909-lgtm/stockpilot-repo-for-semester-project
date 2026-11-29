import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import { apiRequest, ApiError, setSessionAccessToken } from '../services/apiClient.ts';
import type { AdminProfile } from '../types/index.ts';

interface AuthContextValue {
  firebaseUser: User | null;
  adminProfile: AdminProfile | null;
  loading: boolean;
  signingIn: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (
    fullName: string,
    email: string,
    password: string,
    confirmPassword: string
  ) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [adminProfile, setAdminProfile] = useState<AdminProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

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

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    setSigningIn(true);
    setAuthError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok || !payload?.token || !payload?.profile) {
        setAuthError(
          typeof payload?.error === 'string'
            ? payload.error
            : 'Invalid email or password.'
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

  const signUpWithEmail = useCallback(
    async (fullName: string, email: string, password: string, confirmPassword: string) => {
      setSigningIn(true);
      setAuthError(null);
      try {
        const res = await fetch('/api/auth/signup', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ fullName, email, password, confirmPassword }),
        });
        const payload = await res.json().catch(() => ({}));
        if (!res.ok || !payload?.token || !payload?.profile) {
          setAuthError(
            typeof payload?.error === 'string'
              ? payload.error
              : 'Could not create account. Please check your details.'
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
    },
    []
  );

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
        loading,
        signingIn,
        authError,
        signInWithGoogle,
        signInWithEmail,
        signUpWithEmail,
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
