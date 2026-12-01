'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { useApi, useAuth } from '@/components/AuthProvider';
import { FALLBACK_PLANS, formatDuration } from '@/lib/plans';
import type { DownloadItem } from '@/lib/types';

export default function ProfilePage() {
  const api = useApi();
  const { firebaseUser, loading, profile, refreshProfile } = useAuth();
  const [downloads, setDownloads] = useState<DownloadItem[]>([]);
  const [error, setError] = useState('');

  const loadDownloads = useCallback(async () => {
    if (!firebaseUser) return;
    try {
      const data = await api<{ downloads: DownloadItem[] }>('/downloads');
      setDownloads(data.downloads);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not load downloads');
    }
  }, [api, firebaseUser]);

  useEffect(() => {
    void loadDownloads();
  }, [loadDownloads]);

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
    await api('/users/privacy', { method: 'PATCH', body: { locationVisibility: value } });
    await refreshProfile();
  }

  async function changeThemeMode(mode: 'auto' | 'manual') {
    await api('/users/theme', { method: 'PATCH', body: { mode } });
    await refreshProfile();
  }

  async function refreshUrl(id: string) {
    const data = await api<{ download: DownloadItem }>(`/downloads/${id}/refresh`, { method: 'POST' });
    setDownloads((current) =>
      current.map((item) => (item.id === id ? data.download : item)),
    );
  }

  return (
    <div className="page">
      <section className="profile-header">
        <div className="avatar large">{profile.displayName?.slice(0, 1).toUpperCase() || '🙂'}</div>
        <div>
          <h1>{profile.displayName || 'YourTube user'}</h1>
          <p className="muted">{profile.email}</p>
          <span className="badge success">{plan.name} plan</span>
        </div>
      </section>

      {error ? <p className="form-error">{error}</p> : null}

      <div className="profile-grid">
        <section className="panel">
          <h2>Account & preferences</h2>
          <dl className="detail-list">
            <div><dt>Role</dt><dd>{profile.role}</dd></div>
            <div><dt>Plan</dt><dd>{plan.name}</dd></div>
            <div><dt>Valid until</dt><dd>{profile.planExpiresAt ? new Date(profile.planExpiresAt).toLocaleDateString() : 'Free plan'}</dd></div>
            <div><dt>Downloads today</dt><dd>{profile.downloadsToday} / {plan.dailyDownloads}</dd></div>
            <div><dt>Last known region</dt><dd>{profile.lastLoginContext.state || 'Unknown'}</dd></div>
            <div><dt>Theme</dt><dd>{profile.theme} ({profile.themeMode})</dd></div>
          </dl>

          <label className="field">
            <span>Location shown on comments</span>
            <select
              value={profile.locationVisibility}
              onChange={(event) => changePrivacy(event.target.value as 'off' | 'region' | 'city')}
            >
              <option value="off">Hidden (recommended)</option>
              <option value="region">Region / state only</option>
              <option value="city">City (explicit opt-in)</option>
            </select>
          </label>

          <label className="field">
            <span>Theme mode</span>
            <select
              value={profile.themeMode}
              onChange={(event) => changeThemeMode(event.target.value as 'auto' | 'manual')}
            >
              <option value="auto">Automatic (IST login time)</option>
              <option value="manual">Manual (my saved choice)</option>
            </select>
          </label>

          <Link className="btn secondary" href="/plans">Manage subscription</Link>
        </section>

        <section className="panel">
          <h2>Downloads</h2>
          {downloads.length === 0 ? <p className="muted">No downloads yet.</p> : null}
          <div className="download-list">
            {downloads.map((download) => (
              <article key={download.id} className="download-row">
                <div>
                  <strong>{download.title}</strong>
                  <p className="fine-print">
                    {download.istDate} · {download.planAtDownload} plan · {formatDuration(download.durationSeconds)}
                  </p>
                </div>
                <div className="row gap">
                  <a className="btn ghost small" href={download.downloadUrl} download>Download</a>
                  <button className="btn ghost small" onClick={() => refreshUrl(download.id)}>Refresh URL</button>
                </div>
              </article>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
