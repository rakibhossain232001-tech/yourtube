'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { Comments } from '@/components/Comments';
import { DownloadButton } from '@/components/DownloadButton';
import { VideoPlayer } from '@/components/VideoPlayer';
import { WatchParty } from '@/components/WatchParty';
import { useApi, useAuth } from '@/components/AuthProvider';
import { useToast } from '@/components/ToastProvider';
import { optionalAuthedFetch } from '@/lib/api';
import { formatCount, formatDuration, formatRelativeTime } from '@/lib/plans';
import type { Video } from '@/lib/types';

export default function WatchPage() {
  const params = useParams<{ id: string }>();
  const videoId = params.id;
  const router = useRouter();
  const api = useApi();
  const toast = useToast();
  const { firebaseUser, profile } = useAuth();
  const [video, setVideo] = useState<Video | null>(null);
  const [related, setRelated] = useState<Video[]>([]);
  const [loadFailed, setLoadFailed] = useState(false);
  const [ownerBusy, setOwnerBusy] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editPlan, setEditPlan] = useState<Video['planRequired']>('free');
  const [editDownloadable, setEditDownloadable] = useState(true);

  const load = useCallback(async () => {
    setVideo(null);
    setRelated([]);
    setLoadFailed(false);
    try {
      const [videoData, feedData] = await Promise.all([
        optionalAuthedFetch<{ video: Video }>(`/videos/${videoId}`),
        optionalAuthedFetch<{ videos: Video[] }>('/videos?limit=20'),
      ]);
      setVideo(videoData.video);
      setEditTitle(videoData.video.title);
      setEditDescription(videoData.video.description || '');
      setEditPlan(videoData.video.planRequired);
      setEditDownloadable(videoData.video.downloadable);
      setRelated(feedData.videos.filter((item) => item.id !== videoId));
      if (videoData.video.canAccess !== false) {
        optionalAuthedFetch(`/videos/${videoId}/view`, { method: 'POST' }).catch(() => undefined);
      }
    } catch (reason) {
      const err = reason as { message?: string };
      setLoadFailed(true);
      toast.error(err.message || 'Could not load video');
    }
  }, [videoId, firebaseUser?.uid, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  async function toggleLike() {
    if (!firebaseUser) {
      router.push(`/login?next=${encodeURIComponent(`/watch/${videoId}`)}`);
      return;
    }
    try {
      const data = await api<{ liked: boolean; likes: number }>(`/videos/${videoId}/like`, { method: 'POST' });
      setVideo((current) => (current ? { ...current, liked: data.liked, likes: data.likes } : current));
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Could not like video');
    }
  }

  async function saveEdits() {
    if (!video) return;
    setOwnerBusy(true);
    try {
      const data = await api<{ video: Video }>(`/videos/${videoId}`, {
        method: 'PATCH',
        body: { title: editTitle, description: editDescription, planRequired: editPlan, downloadable: editDownloadable },
      });
      setVideo((current) => (current ? { ...current, ...data.video } : data.video));
      setEditMode(false);
      toast.success('Video details updated');
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Could not update video');
    } finally {
      setOwnerBusy(false);
    }
  }

  async function removeVideo() {
    if (!video || !window.confirm('Delete this video? This cannot be undone.')) return;
    setOwnerBusy(true);
    try {
      await api(`/videos/${videoId}`, { method: 'DELETE' });
      toast.success('Video deleted');
      router.push('/');
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Could not delete video');
      setOwnerBusy(false);
    }
  }

  if (loadFailed && !video) {
    return (
      <div className="page">
        <div className="empty-state">
          <h2>Video unavailable</h2>
          <p className="muted">It may have been removed, or the link is incorrect.</p>
          <Link className="btn primary" href="/">Back to home</Link>
        </div>
      </div>
    );
  }
  if (!video) return <div className="page"><p className="muted">Loading video…</p></div>;

  const nextVideo = related[0] || null;
  const locked = video.canAccess === false;
  const isOwner = Boolean(profile && video.isOwner);

  return (
    <div className="watch-layout yt-watch">
      <div className="watch-primary">
        {locked ? (
          <section className="panel locked-video">
            <div className="locked-thumb">
              {video.thumbnailUrl ? <img src={video.thumbnailUrl} alt={video.title} /> : <span className="thumb-placeholder">▶</span>}
            </div>
            <h2>This video requires a {video.planRequired} plan</h2>
            <p className="muted">{video.accessDeniedReason || 'Upgrade your plan to watch this premium video.'}</p>
            <Link className="btn primary" href="/plans">View plans</Link>
          </section>
        ) : (
          <VideoPlayer
            video={video}
            nextVideo={nextVideo}
            onNext={() => {
              if (nextVideo) window.location.assign(`/watch/${nextVideo.id}`);
            }}
          />
        )}

        <section className="video-info yt-video-info">
          <h1>{video.title}</h1>
          <div className="yt-watch-meta-row">
            <div className="yt-channel-row">
              <div className="avatar">{video.ownerName?.slice(0, 1).toUpperCase() || 'Y'}</div>
              <div>
                <div className="yt-channel-name">{video.ownerName || 'YourTube creator'}</div>
                <div className="muted fine-print" suppressHydrationWarning>{formatCount(video.views)} views · {formatRelativeTime(video.createdAt)}</div>
              </div>
            </div>
            <div className="row gap wrap">
              <button className={`btn ghost ${video.liked ? 'active-like' : ''}`} onClick={toggleLike}>
                {video.liked ? '👍 Liked' : '👍 Like'} {video.likes}
              </button>
              <DownloadButton videoId={video.id} downloadable={video.downloadable} locked={locked} planRequired={video.planRequired} />
            </div>
          </div>

          <div className="yt-description-box">
            <div className="row gap wrap muted fine-print">
              <strong>{formatCount(video.views)} views</strong>
              <span suppressHydrationWarning>{formatRelativeTime(video.createdAt)}</span>
              <span>{formatDuration(video.durationSeconds)}</span>
              <span className="badge">{video.language}</span>
              {video.planRequired !== 'free' ? <span className="badge warning">{video.planRequired}</span> : null}
            </div>
            <p>{video.description || 'No description provided.'}</p>
          </div>

          {isOwner ? (
            <div className="panel owner-panel">
              <div className="row gap wrap" style={{ justifyContent: 'space-between' }}>
                <h2 style={{ margin: 0 }}>Channel owner controls</h2>
                <div className="row gap wrap">
                  <button className="btn ghost small" onClick={() => setEditMode((v) => !v)}>{editMode ? 'Cancel' : 'Edit details'}</button>
                  <button className="btn ghost small" onClick={() => void saveEdits()} disabled={ownerBusy || !editMode}>Save</button>
                  <button className="btn ghost small danger-text" onClick={() => void removeVideo()} disabled={ownerBusy}>Delete</button>
                </div>
              </div>
              {editMode ? (
                <div className="upload-form owner-edit-form">
                  <label className="field"><span>Title</span><input className="input" value={editTitle} onChange={(e) => setEditTitle(e.target.value)} /></label>
                  <label className="field"><span>Description</span><textarea className="input" rows={4} value={editDescription} onChange={(e) => setEditDescription(e.target.value)} /></label>
                  <div className="row gap wrap">
                    <label className="field"><span>Plan required</span>
                      <select value={editPlan} onChange={(e) => setEditPlan(e.target.value as Video['planRequired'])}>
                        <option value="free">Free</option><option value="bronze">Bronze</option><option value="silver">Silver</option><option value="gold">Gold</option>
                      </select>
                    </label>
                    <label className="checkbox-field"><input type="checkbox" checked={editDownloadable} onChange={(e) => setEditDownloadable(e.target.checked)} /> Allow downloads</label>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

        </section>

        <Comments videoId={video.id} />
      </div>

      <aside className="watch-sidebar">
        <WatchParty videoId={video.id} videoTitle={video.title} />
        <section className="panel">
          <h2>Related videos</h2>
          <div className="related-list">
            {related.length === 0 ? <p className="muted">No related videos yet.</p> : null}
            {related.map((item) => (
              <a href={`/watch/${item.id}`} className="related-item" key={item.id}>
                <div className="related-thumb">
                  {item.thumbnailUrl ? <img src={item.thumbnailUrl} alt={item.title} /> : <span className="thumb-placeholder">▶</span>}
                  {item.durationSeconds ? <span className="duration">{formatDuration(item.durationSeconds)}</span> : null}
                </div>
                <div className="related-meta">
                  <strong>{item.title}</strong>
                  <span className="muted fine-print">{item.ownerName}</span>
                  <span className="muted fine-print" suppressHydrationWarning>{formatCount(item.views)} views · {formatRelativeTime(item.createdAt)}</span>
                </div>
              </a>
            ))}
          </div>
        </section>
      </aside>
    </div>
  );
}
