'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { apiFetch } from '@/lib/api';
import { formatDuration, formatRelativeTime } from '@/lib/plans';
import type { Video } from '@/lib/types';

export function VideoFeed() {
  const searchParams = useSearchParams();
  const urlQ = searchParams.get('q') || '';
  const [videos, setVideos] = useState<Video[]>([]);
  const [search, setSearch] = useState(urlQ);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setSearch(urlQ);
  }, [urlQ]);

  const load = useCallback(async (term: string) => {
    setLoading(true);
    try {
      const query = term.trim() ? `?search=${encodeURIComponent(term.trim())}` : '';
      const data = await apiFetch<{ videos: Video[] }>(`/videos${query}`);
      setVideos(data.videos);
      setError('');
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load videos');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(search), 250);
    return () => window.clearTimeout(timer);
  }, [load, search]);

  return (
    <div className="yt-home">
      <div className="feed-toolbar yt-toolbar">
        <div className="search-wrap">
          <input
            className="input search-input"
            placeholder="Search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            aria-label="Search videos"
          />
        </div>
      </div>
      {error ? <p className="form-error">{error}</p> : null}
      {loading ? <p className="muted">Loading videos…</p> : null}
      {!loading && videos.length === 0 ? (
        <div className="empty-state">
          <h2>No videos found</h2>
          <p className="muted">Try a different search, or upload the first video to your channel.</p>
        </div>
      ) : null}
      <div className="video-grid-feed yt-grid">
        {videos.map((video) => (
          <Link href={`/watch/${video.id}`} className="video-card yt-card" key={video.id}>
            <div className="thumbnail">
              {video.thumbnailUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={video.thumbnailUrl} alt={video.title} loading="lazy" />
              ) : (
                <span className="thumb-placeholder">▶</span>
              )}
              {video.durationSeconds ? <span className="duration">{formatDuration(video.durationSeconds)}</span> : null}
            </div>
            <div className="yt-card-meta">
              <div className="avatar tiny" aria-hidden="true">
                {video.ownerName?.slice(0, 1).toUpperCase() || 'Y'}
              </div>
              <div className="video-card-body">
                <h3 className="yt-title">{video.title}</h3>
                <p className="muted yt-channel">{video.ownerName || 'YourTube creator'}</p>
                <p className="muted yt-subline">
                  {video.views.toLocaleString()} views · {formatRelativeTime(video.createdAt)}
                  {video.planRequired !== 'free' ? <span className="badge warning inline-badge">{video.planRequired}</span> : null}
                </p>
              </div>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
