'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useAuth } from './AuthProvider';

export function OtpModal() {
  const { otpChallenge, verifyOtp, resendOtp, startFreshOtpChallenge, logout } = useAuth();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!otpChallenge) return;
    setCode('');
    setError('');
    inputRef.current?.focus();
  }, [otpChallenge?.challengeId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!otpChallenge) return null;

  const exhausted = /exhaust|too many|expired/i.test(error);

  async function handleVerify(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await verifyOtp(code.trim());
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Verification failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleResend() {
    setBusy(true);
    setError('');
    try {
      await resendOtp();
      inputRef.current?.focus();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not resend OTP');
    } finally {
      setBusy(false);
    }
  }

  async function handleFreshChallenge() {
    setBusy(true);
    setError('');
    try {
      await startFreshOtpChallenge();
      inputRef.current?.focus();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not start a fresh verification');
    } finally {
      setBusy(false);
    }
  }

  async function handleSignOut() {
    setBusy(true);
    setError('');
    try {
      await logout();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not sign out');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="otp-title">
      <div className="modal-card">
        <span className="badge warning">Security check</span>
        <h2 id="otp-title">Verify this new sign-in</h2>
        <p className="muted" id="otp-description">
          We detected a new {otpChallenge.channel === 'sms' ? 'mobile number' : 'email'} context (device,
          city or state). Enter the 6-digit OTP sent to <strong>{otpChallenge.target}</strong>.
        </p>
        <form onSubmit={handleVerify}>
          <label className="field">
            <span>Verification code</span>
            <input
              ref={inputRef}
              className="input otp-input"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              placeholder="000000"
              aria-describedby="otp-description"
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
            />
          </label>
          {error ? <p className="form-error" role="alert">{error}</p> : null}
          <div className="row gap wrap">
            <button className="btn primary" type="submit" disabled={busy || code.length !== 6}>
              {busy ? 'Verifying…' : 'Verify OTP'}
            </button>
            <button className="btn ghost" type="button" disabled={busy} onClick={handleResend}>
              Resend OTP
            </button>
            {exhausted ? (
              <button className="btn ghost" type="button" disabled={busy} onClick={handleFreshChallenge}>
                Request a fresh code
              </button>
            ) : null}
            <button className="btn ghost" type="button" disabled={busy} onClick={handleSignOut}>
              Use another account
            </button>
          </div>
        </form>
        <p className="fine-print">
          OTP expires in 10 minutes. This extra step is skipped for your trusted devices.
        </p>
      </div>
    </div>
  );
}
