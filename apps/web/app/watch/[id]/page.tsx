'use client';

import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { Comments } from '@/components/Comments';
import { DownloadButton } from '@/components/DownloadButton';
import { VideoPlayer } from '@/components/VideoPlayer';
import { WatchParty } from '@/components/WatchParty';
import { useApi, useAuth } from '@/components/AuthProvider';
import { formatDuration, formatRelativeTime } from '@/lib/plans';
import type { Video } from '@/lib/types';

export default function WatchPage() {
  const params = useParams<{ id: string }>();
  const videoId = params.id;
  const api = useApi();
  const { firebaseUser } = useAuth();
  const [video, setVideo] = useState<Video | null>(null);
  const [nextVideo, setNextVideo] = useState<Video | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!firebaseUser) return;
    try {
      const [videoData, feedData] = await Promise.all([
        api<{ video: Video }>(`/videos/${videoId}`),
        api<{ videos: Video[] }>('/videos?limit=20'),
      ]);
      setVideo(videoData.video);
      const index = feedData.videos.findIndex((item) => item.id === videoId);
      setNextVideo(index >= 0 ? feedData.videos[index + 1] || null : null);
      api(`/videos/${videoId}/view`, { method: 'POST' }).catch(() => undefined);
    } catch (reason) {
      const err = reason as { code?: string; message?: string };
      setError(err.code === 'PLAN_REQUIRED' ? 'This video requires a plan upgrade.' : err.message || 'Could not load video');
    }
  }, [api, firebaseUser, videoId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) return <div className="page"><p className="form-error">{error}</p></div>;
  if (!video) return <div className="page"><p className="muted">Loading video…</p></div>;

  return (
    <div className="watch-layout">
      <div className="watch-primary">
        <VideoPlayer
          video={video}
          nextVideo={nextVideo}
          onNext={() => {
            if (nextVideo) window.location.assign(`/watch/${nextVideo.id}`);
          }}
        />
        <section className="video-info">
          <h1>{video.title}</h1>
          <div className="row gap wrap muted">
            <span>{formatRelativeTime(video.createdAt)}</span>
            <span>{video.views.toLocaleString()} views</span>
            <span>{formatDuration(video.durationSeconds)}</span>
            <span className="badge">{video.language}</span>
            {video.planRequired !== 'free' ? <span className="badge warning">{video.planRequired}</span> : null}
          </div>
          <p>{video.description || 'No description provided.'}</p>
          <DownloadButton videoId={video.id} downloadable={video.downloadable} />
        </section>

        <Comments videoId={video.id} />
      </div>

      <aside className="watch-sidebar">
        <WatchParty videoId={video.id} videoTitle={video.title} />
        {nextVideo ? (
          <section className="panel">
            <h2>Up next</h2>
            <a href={`/watch/${nextVideo.id}`} className="up-next">
              <strong>{nextVideo.title}</strong>
              <span className="fine-print">{formatDuration(nextVideo.durationSeconds)}</span>
            </a>
          </section>
        ) : null}
      </aside>
    </div>
  );
}
