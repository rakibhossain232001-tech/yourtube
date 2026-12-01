'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { VideoPlayer } from '@/components/VideoPlayer';
import { WatchParty, type PartySummary } from '@/components/WatchParty';
import { useApi } from '@/components/AuthProvider';
import type { PlayerSyncEvent, Video } from '@/lib/types';

interface PartyResponse {
  party: PartySummary & { video: Video };
}

export default function PartyPage() {
  const params = useParams<{ id: string }>();
  const api = useApi();
  const [video, setVideo] = useState<Video | null>(null);
  const [party, setParty] = useState<PartySummary | null>(null);
  const [syncEvent, setSyncEvent] = useState<PlayerSyncEvent | null>(null);
  const syncEmitterRef = useRef<((event: PlayerSyncEvent) => void) | null>(null);
  const [error, setError] = useState('');

  const registerSyncEmitter = useCallback((emitter: ((event: PlayerSyncEvent) => void) | null) => {
    syncEmitterRef.current = emitter;
  }, []);

  const handleLocalSync = useCallback((event: PlayerSyncEvent) => {
    syncEmitterRef.current?.(event);
  }, []);

  useEffect(() => {
    api<PartyResponse>(`/parties/${params.id}`)
      .then((data) => {
        setVideo(data.party.video);
        setParty({
          id: data.party.id,
          inviteCode: data.party.inviteCode,
          title: data.party.title,
          recordingEnabled: data.party.recordingEnabled,
          video: data.party.video,
        });
      })
      .catch((reason) => setError(reason instanceof Error ? reason.message : 'Could not load party'));
  }, [api, params.id]);

  if (error) return <div className="page"><p className="form-error">{error}</p></div>;
  if (!video || !party) return <div className="page"><p className="muted">Loading party…</p></div>;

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
