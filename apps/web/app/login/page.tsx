'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { friendlyAuthError, useAuth } from '@/components/AuthProvider';

function getNextPath() {
  if (typeof window === 'undefined') return '/';
  const requested = new URLSearchParams(window.location.search).get('next');
  return requested && requested.startsWith('/') && !requested.startsWith('//') ? requested : '/';
}

export default function LoginPage() {
  const router = useRouter();
  const { loginWithGoogle, loginWithEmail, signUpWithEmail, authError } = useAuth();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setLocalError('');
    try {
      if (mode === 'login') await loginWithEmail(email.trim(), password);
      else await signUpWithEmail(name.trim(), email.trim(), password);
      router.push(getNextPath());
    } catch (error) {
      setLocalError(friendlyAuthError(error));
    } finally {
      setBusy(false);
    }
  }

  async function google() {
    setBusy(true);
    setLocalError('');
    try {
      const result = await loginWithGoogle();
      if (result === 'popup') router.push(getNextPath());
    } catch (error) {
      setLocalError(friendlyAuthError(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <h1>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h1>
        <p className="muted">Authentication is powered by Firebase. Your session is verified again on the server.</p>

        <button className="btn google-btn" type="button" onClick={google} disabled={busy}>
          Continue with Google
        </button>

        <div className="divider"><span>or use email</span></div>

        <form onSubmit={submit} className="auth-form">
          {mode === 'signup' ? (
            <label className="field">
              <span>Display name</span>
              <input className="input" value={name} onChange={(event) => setName(event.target.value)} required />
            </label>
          ) : null}
          <label className="field">
            <span>Email</span>
            <input className="input" type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          </label>
          <label className="field">
            <span>Password</span>
            <input
              className="input"
              type="password"
              minLength={6}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              required
            />
          </label>
          <button className="btn primary" type="submit" disabled={busy}>
            {busy ? 'Please wait…' : mode === 'login' ? 'Sign in' : 'Create account'}
          </button>
        </form>

        {localError || authError ? <p className="form-error" role="alert">{localError || authError}</p> : null}

        <p className="fine-print">
          {mode === 'login' ? 'New to YourTube?' : 'Already have an account?'}{' '}
          <button
            className="link-button"
            type="button"
            onClick={() => {
              setMode(mode === 'login' ? 'signup' : 'login');
              setLocalError('');
            }}
          >
            {mode === 'login' ? 'Create an account' : 'Sign in instead'}
          </button>
        </p>
      </div>
    </div>
  );
}
