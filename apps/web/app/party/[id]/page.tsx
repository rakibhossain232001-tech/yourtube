'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { VideoPlayer } from '@/components/VideoPlayer';
import { WatchParty } from '@/components/WatchParty';
import { useApi } from '@/components/AuthProvider';
import type { Video } from '@/lib/types';

export default function PartyPage() {
  const params = useParams<{ id: string }>();
  const api = useApi();
  const [video, setVideo] = useState<Video | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api<{ party: { video: Video } }>(`/parties/${params.id}`)
      .then((data) => setVideo(data.party.video))
      .catch((reason) => setError(reason instanceof Error ? reason.message : 'Could not load party'));
  }, [api, params.id]);

  if (error) return <div className="page"><p className="form-error">{error}</p></div>;
  if (!video) return <div className="page"><p className="muted">Loading party…</p></div>;

  return (
    <div className="page">
      <VideoPlayer video={video} />
      <WatchParty videoId={video.id} videoTitle={video.title} />
    </div>
  );
}
