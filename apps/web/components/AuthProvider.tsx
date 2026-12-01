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
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User as FirebaseUser,
} from 'firebase/auth';
import { getFirebaseAuth, googleProvider } from '@/lib/firebase';
import { ApiClientError, authedFetch, type ApiOptions } from '@/lib/api';
import type { ApiErrorShape, OtpChallenge, User } from '@/lib/types';

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  profile: User | null;
  loading: boolean;
  otpChallenge: OtpChallenge | null;
  authError: string;
  loginWithGoogle: () => Promise<void>;
  loginWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  verifyOtp: (code: string) => Promise<void>;
  resendOtp: () => Promise<void>;
  apiRequest: <T>(path: string, options?: ApiOptions) => Promise<T>;
  setProfile: (user: User | null) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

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
    return onAuthStateChanged(getFirebaseAuth(), async (user) => {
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
        setAuthError(error instanceof Error ? error.message : 'Could not load profile');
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
    await signInWithPopup(getFirebaseAuth(), googleProvider);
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
    await signOut(getFirebaseAuth());
    setProfile(null);
    setOtpChallenge(null);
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
    const data = await authedFetch<OtpChallenge>('/auth/resend-otp', {
      method: 'POST',
      body: { challengeId: otpChallenge.challengeId },
    });
    setOtpChallenge((current) => (current ? { ...current, ...data } : current));
  }, [otpChallenge]);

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
