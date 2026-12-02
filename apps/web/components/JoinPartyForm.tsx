'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { useToast } from './ToastProvider';

export function JoinPartyForm({ compact = false }: { compact?: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [code, setCode] = useState('');

  function submit(event: FormEvent) {
    event.preventDefault();
    const cleaned = code.trim().toUpperCase();
    if (!cleaned) {
      toast.error('Enter the watch party invite code first');
      return;
    }
    if (!/^[A-Z0-9-]{4,32}$/.test(cleaned)) {
      toast.error('That invite code does not look valid');
      return;
    }
    router.push(`/party/${encodeURIComponent(cleaned)}`);
  }

  return (
    <form className={compact ? 'join-party-form compact' : 'join-party-form'} onSubmit={submit}>
      <input
        className="input"
        placeholder="Enter party invite code"
        aria-label="Watch party invite code"
        value={code}
        maxLength={32}
        autoCapitalize="characters"
        onChange={(event) => setCode(event.target.value.toUpperCase())}
      />
      <button className="btn primary" type="submit">Join party</button>
    </form>
  );
}
