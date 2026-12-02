'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { VideoPlayer } from '@/components/VideoPlayer';
import { WatchParty, type PartySummary } from '@/components/WatchParty';
import { useApi, useAuth } from '@/components/AuthProvider';
import { useToast } from '@/components/ToastProvider';
import type { PlayerSyncEvent, Video } from '@/lib/types';

interface PartyResponse {
  party: PartySummary & { video: Video };
}

export default function PartyPage() {
  const params = useParams<{ id: string }>();
  const partyKey = params?.id || '';
  const api = useApi();
  const toast = useToast();
  const { firebaseUser, loading, otpChallenge } = useAuth();
  const [video, setVideo] = useState<Video | null>(null);
  const [party, setParty] = useState<PartySummary | null>(null);
  const [syncEvent, setSyncEvent] = useState<PlayerSyncEvent | null>(null);
  const syncEmitterRef = useRef<((event: PlayerSyncEvent) => void) | null>(null);
  const [failed, setFailed] = useState(false);

  const registerSyncEmitter = useCallback((emitter: ((event: PlayerSyncEvent) => void) | null) => {
    syncEmitterRef.current = emitter;
  }, []);

  const handleLocalSync = useCallback((event: PlayerSyncEvent) => {
    syncEmitterRef.current?.(event);
  }, []);

  useEffect(() => {
    // Wait for Firebase to restore the session. Fetching earlier made the page
    // report "Please sign in first" even for signed-in users.
    if (loading || !firebaseUser || otpChallenge || !partyKey) return;

    let cancelled = false;
    setFailed(false);
    setParty(null);
    setVideo(null);

    api<PartyResponse>(`/parties/${encodeURIComponent(partyKey)}`)
      .then((data) => {
        if (cancelled) return;
        setVideo(data.party.video);
        setParty({
          id: data.party.id,
          inviteCode: data.party.inviteCode,
          title: data.party.title,
          recordingEnabled: data.party.recordingEnabled,
          video: data.party.video,
        });
      })
      .catch((reason) => {
        if (cancelled) return;
        setFailed(true);
        toast.error(reason instanceof Error ? reason.message : 'Could not load party');
      });

    return () => {
      cancelled = true;
    };
  }, [api, loading, firebaseUser, otpChallenge, partyKey, toast]);

  if (loading) {
    return <div className="page"><p className="muted">Checking your account…</p></div>;
  }

  if (!firebaseUser) {
    return (
      <div className="page">
        <div className="empty-state">
          <h2>Sign in to join this watch party</h2>
          <p className="muted">Watch parties need an account so the host knows who joined.</p>
          <Link className="btn primary" href={`/login?next=${encodeURIComponent(`/party/${partyKey}`)}`}>
            Sign in
          </Link>
        </div>
      </div>
    );
  }

  if (failed) {
    return (
      <div className="page">
        <div className="empty-state">
          <h2>This party is unavailable</h2>
          <p className="muted">
            The invite code may be wrong, the party may have ended, or this video needs a higher plan.
          </p>
          <div className="row gap wrap">
            <Link className="btn primary" href="/party">Try another code</Link>
            <Link className="btn ghost" href="/">Browse videos</Link>
          </div>
        </div>
      </div>
    );
  }

  if (!video || !party) {
    return <div className="page"><p className="muted">Loading party…</p></div>;
  }

  return (
    <div className="page">
      <VideoPlayer video={video} syncEvent={syncEvent} onSyncEvent={handleLocalSync} />
      <WatchParty
        videoId={video.id}
        videoTitle={video.title}
        initialPartyId={party.id}
        initialParty={party}
        onRemoteSync={setSyncEvent}
        registerSyncEmitter={registerSyncEmitter}
      />
    </div>
  );
}
