'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useApi, useAuth } from './AuthProvider';
import { formatDuration, formatRelativeTime } from '@/lib/plans';
import type { Video } from '@/lib/types';

export function VideoFeed() {
  const api = useApi();
  const { firebaseUser, loading } = useAuth();
  const [videos, setVideos] = useState<Video[]>([]);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!firebaseUser) return;
    try {
      const query = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
      const data = await api<{ videos: Video[] }>(`/videos${query}`);
      setVideos(data.videos);
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load videos');
    }
  }, [api, firebaseUser, search]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <p className="muted">Loading…</p>;
  if (!firebaseUser) {
    return (
      <div className="empty-state">
        <h2>Welcome to YourTube</h2>
        <p className="muted">Sign in to watch videos, translate comments and join watch parties.</p>
        <Link className="btn primary" href="/login">Sign in</Link>
      </div>
    );
  }

  return (
    <div>
      <div className="feed-toolbar">
        <input
          className="input"
          placeholder="Search videos…"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>
      {error ? <p className="form-error">{error}</p> : null}
      {videos.length === 0 ? <p className="muted">No videos found. Uploaded videos will appear here.</p> : null}
      <div className="video-grid-feed">
        {videos.map((video) => (
          <Link href={`/watch/${video.id}`} className="video-card" key={video.id}>
            <div className="thumbnail">
              {video.thumbnailUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={video.thumbnailUrl} alt={video.title} loading="lazy" />
              ) : (
                <span className="thumb-placeholder">▶</span>
              )}
              {video.durationSeconds ? <span className="duration">{formatDuration(video.durationSeconds)}</span> : null}
            </div>
            <div className="video-card-body">
              <h3>{video.title}</h3>
              <p className="muted">{formatRelativeTime(video.createdAt)}</p>
              {video.planRequired !== 'free' ? <span className="badge warning">{video.planRequired}</span> : null}
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
