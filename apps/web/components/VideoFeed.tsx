'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { apiFetch, optionalAuthedFetch } from '@/lib/api';
import { formatCount } from '@/lib/plans';
import { formatDuration, formatRelativeTime } from '@/lib/plans';
import type { Video } from '@/lib/types';

export function VideoFeed() {
  const searchParams = useSearchParams();
  const urlQ = searchParams.get('q') || '';
  const [videos, setVideos] = useState<Video[]>([]);
  const [search, setSearch] = useState(urlQ);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const requestIdRef = useRef(0);

  useEffect(() => {
    setSearch(urlQ);
  }, [urlQ]);

  const load = useCallback(async (term: string, nextPage: number, replace: boolean) => {
    const requestId = ++requestIdRef.current;
    if (replace) setLoading(true);
    else setLoadingMore(true);
    try {
      const query = new URLSearchParams();
      if (term.trim()) query.set('search', term.trim().slice(0, 120));
      query.set('page', String(nextPage));
      query.set('limit', '20');
      const data = await optionalAuthedFetch<{ videos: Video[] }>(`/videos?${query.toString()}`);
      if (requestId !== requestIdRef.current) return;
      setVideos((current) => (replace ? data.videos : [...current, ...data.videos]));
      setHasMore(data.videos.length === 20);
      setError('');
    } catch (reason) {
      if (requestId !== requestIdRef.current) return;
      setError(reason instanceof Error ? reason.message : 'Could not load videos');
    } finally {
      if (requestId === requestIdRef.current) {
        setLoading(false);
        setLoadingMore(false);
      }
    }
  }, []);

  useEffect(() => {
    setPage(1);
    const timer = window.setTimeout(() => void load(search, 1, true), 250);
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
            maxLength={120}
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
                <p className="muted yt-subline" suppressHydrationWarning>
                  {formatCount(video.views)} views · {formatRelativeTime(video.createdAt)}
                  {video.planRequired !== 'free' ? <span className="badge warning inline-badge">{video.planRequired}</span> : null}
                </p>
              </div>
            </div>
          </Link>
        ))}
      </div>
      {hasMore ? (
        <button
          className="btn ghost"
          disabled={loadingMore}
          onClick={async () => {
            if (loadingMore) return;
            const next = page + 1;
            setPage(next);
            await load(search, next, false);
          }}
        >
          {loadingMore ? 'Loading…' : 'Load more'}
        </button>
      ) : null}
    </div>
  );
}
