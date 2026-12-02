'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updateProfile,
  type Auth,
  type User as FirebaseUser,
} from 'firebase/auth';
import { getFirebaseAuth, googleProvider, isFirebaseConfigured } from '@/lib/firebase';
import { ApiClientError, authedFetch, type ApiOptions } from '@/lib/api';
import { useToast } from './ToastProvider';
import type { ApiErrorShape, OtpChallenge, User } from '@/lib/types';

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: User | null;
  loading: boolean;
  otpChallenge: OtpChallenge | null;
  authError: string;
  loginWithGoogle: () => Promise<'popup' | 'redirect'>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  verifyOtp: (code: string) => Promise<void>;
  resendOtp: () => Promise<void>;
  startFreshOtpChallenge: () => Promise<void>;
  apiRequest: <T>(path: string, options?: ApiOptions) => Promise<T>;
  setProfile: (user: User | null) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

const AUTH_MESSAGES: Record<string, string> = {
  'auth/invalid-api-key': 'Authentication is not configured correctly.',
  'auth/operation-not-supported-in-this-environment': 'This browser blocks popup sign-in. Use the email form or try another browser.',
  'auth/popup-blocked': 'Popup sign-in was blocked. Use the email form or try another browser.',
  'auth/popup-closed-by-user': 'Google sign-in was cancelled.',
  'auth/cancelled-popup-request': 'Google sign-in was cancelled.',
  'auth/network-request-failed': 'A network error interrupted sign-in. Please try again.',
  'auth/too-many-requests': 'Too many attempts. Please wait before trying again.',
  'auth/invalid-credential': 'Email or password is incorrect.',
  'auth/email-already-in-use': 'That email is already registered. Sign in instead.',
  'auth/weak-password': 'Use a password with at least 6 characters.',
};

export function friendlyAuthError(error: unknown) {
  const code = (error as { code?: string } | null)?.code || '';
  if (code && AUTH_MESSAGES[code]) return AUTH_MESSAGES[code];
  return error instanceof Error ? error.message : 'Authentication failed';
}

function toOtpChallenge(details?: ApiErrorShape['details']): OtpChallenge | null {
  if (!details?.challengeId) return null;
  return {
    challengeId: details.challengeId,
    channel: details.channel || 'email',
    target: details.target || 'your registered contact',
    expiresAt: details.expiresAt || '',
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [profile, setProfile] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [otpChallenge, setOtpChallenge] = useState<OtpChallenge | null>(null);
  const [authError, setAuthError] = useState('');
  const toast = useToast();

  // Surface authentication problems as toasts instead of leaving text stuck in
  // the header or under a form.
  useEffect(() => {
    if (authError) toast.error(authError);
  }, [authError, toast]);

  const refreshProfile = useCallback(async () => {
    try {
      const data = await authedFetch<{ user: User }>('/auth/me');
      setProfile(data.user);
    } catch (error) {
      if (error instanceof ApiClientError && error.code === 'NEW_CONTEXT_OTP_REQUIRED') {
        setOtpChallenge(toOtpChallenge(error.details));
      } else {
        throw error;
      }
    }
  }, []);

  useEffect(() => {
    if (!isFirebaseConfigured()) {
      setAuthError('Firebase authentication is not configured for this deployment.');
      setLoading(false);
      return;
    }

    let auth: Auth;
    try {
      auth = getFirebaseAuth();
    } catch (error) {
      setAuthError(friendlyAuthError(error));
      setLoading(false);
      return;
    }

    // Handles users returning from a Firebase redirect sign-in.
    getRedirectResult(auth)
      .then((result) => {
        if (!result?.user || window.location.pathname !== '/login') return;
        const requested = new URLSearchParams(window.location.search).get('next');
        const target = requested && requested.startsWith('/') && !requested.startsWith('//')
          ? requested
          : '/';
        window.location.replace(target);
      })
      .catch((error) => setAuthError(friendlyAuthError(error)));

    return onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      setOtpChallenge(null);
      setAuthError('');
      if (!user) {
        setProfile(null);
        setLoading(false);
        return;
      }
      setLoading(true);
      try {
        await refreshProfile();
      } catch (error) {
        setAuthError(friendlyAuthError(error));
      } finally {
        setLoading(false);
      }
    });
  }, [refreshProfile]);

  const apiRequest = useCallback(async <T,>(
    path: string,
    options?: ApiOptions,
  ): Promise<T> => {
    try {
      return await authedFetch<T>(path, options);
    } catch (error) {
      if (error instanceof ApiClientError && error.code === 'NEW_CONTEXT_OTP_REQUIRED') {
        setOtpChallenge(toOtpChallenge(error.details));
      }
      throw error;
    }
  }, []);

  const loginWithGoogle = useCallback(async () => {
    setAuthError('');
    try {
      await signInWithPopup(getFirebaseAuth(), googleProvider);
    } catch (error) {
      const code = (error as { code?: string }).code;
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment'
      ) {
        // Embedded previews and strict popup blockers block Firebase popups.
        // Redirect keeps Google sign-in usable without changing auth security.
        await signInWithRedirect(getFirebaseAuth(), googleProvider);
        return 'redirect';
      }
      throw new Error(friendlyAuthError(error));
    }
    return 'popup';
  }, []);

  const loginWithEmail = useCallback(async (email: string, password: string) => {
    setAuthError('');
    await signInWithEmailAndPassword(getFirebaseAuth(), email, password);
  }, []);

  const signUpWithEmail = useCallback(async (name: string, email: string, password: string) => {
    setAuthError('');
    const credential = await createUserWithEmailAndPassword(getFirebaseAuth(), email, password);
    if (name) await updateProfile(credential.user, { displayName: name });
    await refreshProfile();
  }, [refreshProfile]);

  const logout = useCallback(async () => {
    try {
      await signOut(getFirebaseAuth());
    } catch (error) {
      setAuthError(friendlyAuthError(error));
    } finally {
      setProfile(null);
      setOtpChallenge(null);
    }
  }, []);

  const verifyOtp = useCallback(async (code: string) => {
    if (!otpChallenge) throw new Error('No active verification request');
    const data = await authedFetch<{ user: User }>('/auth/verify-otp', {
      method: 'POST',
      body: { challengeId: otpChallenge.challengeId, code },
    });
    setProfile(data.user);
    setOtpChallenge(null);
  }, [otpChallenge]);

  const resendOtp = useCallback(async () => {
    if (!otpChallenge) return;
    const data = await authedFetch<{ challenge: OtpChallenge }>('/auth/resend-otp', {
      method: 'POST',
      body: { challengeId: otpChallenge.challengeId },
    });
    setOtpChallenge(data.challenge);
  }, [otpChallenge]);

  const startFreshOtpChallenge = useCallback(async () => {
    const data = await authedFetch<{ challenge: OtpChallenge | null; trusted?: boolean }>(
      '/auth/new-context-challenge',
      { method: 'POST' },
    );
    setOtpChallenge(data.challenge);
    setAuthError('');
    if (!data.challenge) {
      // Context is already trusted; reload the profile so the app leaves the
      // "signed in but unverified" state.
      await refreshProfile();
    }
  }, [refreshProfile]);

  const value = useMemo<AuthContextValue>(
    () => ({
      firebaseUser,
      profile,
      loading,
      otpChallenge,
      authError,
      loginWithGoogle,
      loginWithEmail,
      signUpWithEmail,
      logout,
      refreshProfile,
      verifyOtp,
      resendOtp,
      startFreshOtpChallenge,
      apiRequest,
      setProfile,
    }),
    [
      firebaseUser,
      profile,
      loading,
      otpChallenge,
      authError,
      loginWithGoogle,
      loginWithEmail,
      signUpWithEmail,
      logout,
      refreshProfile,
      verifyOtp,
      resendOtp,
      startFreshOtpChallenge,
      apiRequest,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
};

export function useApi() {
  return useAuth().apiRequest;
}
