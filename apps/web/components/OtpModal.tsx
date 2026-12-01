'use client';

import { useEffect, useState } from 'react';
import { useAuth } from './AuthProvider';

export function OtpModal() {
  const { otpChallenge, verifyOtp, resendOtp } = useAuth();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (otpChallenge) setCode('');
  }, [otpChallenge?.challengeId]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!otpChallenge) return null;

  async function handleVerify() {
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
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not resend OTP');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" aria-label="Verify new sign-in">
      <div className="modal-card">
        <span className="badge warning">Security check</span>
        <h2>Verify this new sign-in</h2>
        <p className="muted">
          We detected a new {otpChallenge.channel === 'sms' ? 'mobile number' : 'email'} context (device,
          city or state). Enter the 6-digit OTP sent to <strong>{otpChallenge.target}</strong>.
        </p>
        <input
          className="input otp-input"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={6}
          placeholder="000000"
          value={code}
          onChange={(event) => setCode(event.target.value.replace(/\D/g, '').slice(0, 6))}
        />
        {error ? <p className="form-error">{error}</p> : null}
        <div className="row gap">
          <button className="btn primary" disabled={busy || code.length !== 6} onClick={handleVerify}>
            {busy ? 'Verifying…' : 'Verify OTP'}
          </button>
          <button className="btn ghost" disabled={busy} onClick={handleResend}>
            Resend OTP
          </button>
        </div>
        <p className="fine-print">
          OTP expires in 10 minutes. This extra step is skipped for your trusted devices.
        </p>
      </div>
    </div>
  );
}
