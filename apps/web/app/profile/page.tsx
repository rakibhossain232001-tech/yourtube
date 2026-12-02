'use client';

import Link from 'next/link';
import { Suspense, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { useApi, useAuth } from '@/components/AuthProvider';
import { useToast } from '@/components/ToastProvider';
import { FALLBACK_PLANS, formatCount, formatDuration, formatRelativeTime } from '@/lib/plans';
import type { DownloadItem, Video } from '@/lib/types';

function ProfileContent() {
  const api = useApi();
  const toast = useToast();
  const searchParams = useSearchParams();
  const tab = (searchParams.get('tab') || 'history') as 'history' | 'liked' | 'downloads' | 'channel';
  const { firebaseUser, loading, profile, refreshProfile } = useAuth();
  const [downloads, setDownloads] = useState<DownloadItem[]>([]);
  const [history, setHistory] = useState<Video[]>([]);
  const [liked, setLiked] = useState<Video[]>([]);
  const [myVideos, setMyVideos] = useState<Video[]>([]);
  const [busyAction, setBusyAction] = useState('');

  const load = useCallback(async () => {
    if (!firebaseUser) return;
    try {
      const results = await Promise.allSettled([
        api<{ downloads: DownloadItem[] }>('/downloads'),
        api<{ videos: Video[] }>('/videos/history'),
        api<{ videos: Video[] }>('/videos/liked'),
        api<{ videos: Video[] }>('/videos?mine=true&limit=50'),
      ]);
      const [d, h, l, mine] = results.map((result) =>
        result.status === 'fulfilled' ? result.value : null,
      ) as Array<{ downloads?: DownloadItem[]; videos?: Video[] } | null>;
      setDownloads(d?.downloads || []);
      setHistory(h?.videos || []);
      setLiked(l?.videos || []);
      setMyVideos(mine?.videos || []);
      if (results.some((result) => result.status === 'rejected')) {
        toast.warning('Some profile data could not be loaded. Please try again.');
      }
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Could not load profile data');
    }
  }, [api, firebaseUser, toast]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <p className="muted">Loading…</p>;
  if (!firebaseUser || !profile) {
    return (
      <div className="empty-state">
        <h2>Sign in to view your profile</h2>
        <Link className="btn primary" href="/login">Sign in</Link>
      </div>
    );
  }

  const plan = FALLBACK_PLANS.find((item) => item.id === profile.plan) || FALLBACK_PLANS[0];

  async function changePrivacy(value: 'off' | 'region' | 'city') {
    setBusyAction('privacy');
    try {
      await api('/users/privacy', { method: 'PATCH', body: { locationVisibility: value } });
      await refreshProfile();
      toast.success('Comment location preference updated');
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Could not update privacy setting');
    } finally {
      setBusyAction('');
    }
  }

  async function changeThemeMode(mode: 'auto' | 'manual') {
    setBusyAction('theme');
    try {
      await api('/users/theme', { method: 'PATCH', body: { mode } });
      await refreshProfile();
      toast.success('Theme mode updated');
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Could not update theme mode');
    } finally {
      setBusyAction('');
    }
  }

  async function refreshUrl(id: string) {
    setBusyAction(`refresh-${id}`);
    try {
      const data = await api<{ download: DownloadItem }>(`/downloads/${id}/refresh`, { method: 'POST' });
      setDownloads((current) => current.map((item) => (item.id === id ? data.download : item)));
      toast.success('Fresh download link ready');
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Could not refresh download URL');
    } finally {
      setBusyAction('');
    }
  }

  const list = tab === 'liked' ? liked : tab === 'downloads' ? [] : tab === 'channel' ? myVideos : history;

  return (
    <div className="page">
      <section className="profile-header yt-profile-header">
        <div className="avatar large">{profile.displayName?.slice(0, 1).toUpperCase() || '🙂'}</div>
        <div>
          <h1>{profile.displayName || 'YourTube user'}</h1>
          <p className="muted">{profile.email} · {plan.name} plan</p>
          <div className="row gap wrap">
            <Link className="btn ghost small" href="/upload">Upload video</Link>
            <Link className="btn ghost small" href="/plans">Manage subscription</Link>
          </div>
        </div>
      </section>

      <div className="profile-grid yt-profile-grid">
        <section className="panel">
          <h2>Account & preferences</h2>
          <dl className="detail-list">
            <div><dt>Role</dt><dd>{profile.role}</dd></div>
            <div><dt>Plan</dt><dd>{plan.name}</dd></div>
            <div><dt>Downloads today</dt><dd>{formatCount(profile.downloadsToday)} / {formatCount(plan.dailyDownloads)}</dd></div>
            <div><dt>Theme</dt><dd>{profile.theme} ({profile.themeMode})</dd></div>
          </dl>
          <label className="field">
            <span>Location shown on comments</span>
            <select value={profile.locationVisibility} onChange={(event) => changePrivacy(event.target.value as 'off' | 'region' | 'city')}>
              <option value="off">Hidden (recommended)</option>
              <option value="region">Region / state only</option>
              <option value="city">City (explicit opt-in)</option>
            </select>
          </label>
          <label className="field">
            <span>Theme mode</span>
            <select value={profile.themeMode} onChange={(event) => changeThemeMode(event.target.value as 'auto' | 'manual')}>
              <option value="auto">Automatic (IST login time)</option>
              <option value="manual">Manual (my saved choice)</option>
            </select>
          </label>
        </section>

        <section className="panel yt-library-panel">
          <div className="yt-tabs">
            <Link href="/profile?tab=history" className={tab === 'history' ? 'active' : ''}>History</Link>
            <Link href="/profile?tab=liked" className={tab === 'liked' ? 'active' : ''}>Liked videos</Link>
            <Link href="/profile?tab=downloads" className={tab === 'downloads' ? 'active' : ''}>Downloads</Link>
            <Link href="/profile?tab=channel" className={tab === 'channel' ? 'active' : ''}>Your videos</Link>
          </div>

          {tab === 'downloads' ? (
            <div className="download-list">
              {downloads.length === 0 ? <p className="muted">No downloads yet.</p> : null}
              {downloads.map((download) => (
                <article key={download.id} className="download-row">
                  <div>
                    <strong>{download.title}</strong>
                    <p className="fine-print">{download.istDate} · {download.planAtDownload} plan · {formatDuration(download.durationSeconds)}</p>
                  </div>
                  <div className="row gap">
                    <a className="btn ghost small" href={download.downloadUrl} download>Download</a>
                    <button className="btn ghost small" onClick={() => refreshUrl(download.id)}>Refresh URL</button>
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <div className="related-list">
              {list.length === 0 ? <p className="muted">Nothing here yet.</p> : null}
              {list.map((video) => (
                <Link href={`/watch/${video.id}`} className="related-item" key={`${tab}-${video.id}`}>
                  <div className="related-thumb">
                    {video.thumbnailUrl ? <img src={video.thumbnailUrl} alt={video.title} /> : <span className="thumb-placeholder">▶</span>}
                    {video.durationSeconds ? <span className="duration">{formatDuration(video.durationSeconds)}</span> : null}
                  </div>
                  <div className="related-meta">
                    <strong>{video.title}</strong>
                    <span className="muted fine-print">{video.ownerName}</span>
                    <span className="muted fine-print" suppressHydrationWarning>{formatCount(video.views)} views · {formatRelativeTime(video.createdAt)}</span>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default function ProfilePage() {
  return (
    <Suspense fallback={<p className="muted">Loading…</p>}>
      <ProfileContent />
    </Suspense>
  );
}
