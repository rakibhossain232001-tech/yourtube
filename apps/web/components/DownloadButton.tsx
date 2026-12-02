'use client';

import { useState } from 'react';
import { useApi } from './AuthProvider';
import { useToast } from './ToastProvider';
import type { DownloadItem } from '@/lib/types';

interface DownloadResponse {
  download: DownloadItem;
  remainingToday: number;
}

export function DownloadButton({
  videoId,
  downloadable,
  locked,
  planRequired,
}: {
  videoId: string;
  downloadable: boolean;
  locked?: boolean;
  planRequired?: string;
}) {
  const api = useApi();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [remaining, setRemaining] = useState<number | null>(null);

  async function handleDownload() {
    if (!downloadable || locked) return;
    setBusy(true);
    try {
      const data = await api<DownloadResponse>(`/videos/${videoId}/download`, { method: 'POST' });
      setRemaining(data.remainingToday);
      const url = data.download.downloadUrl;
      const parsed = new URL(url, window.location.origin);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        throw new Error('Download URL is not safe');
      }
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = data.download.title || 'video';
      anchor.rel = 'noopener noreferrer';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      toast.success('Download started');
    } catch (error) {
      const err = error as { code?: string; message?: string };
      toast.error(
        err.code === 'PLAN_REQUIRED'
          ? `This video requires a ${planRequired || 'paid'} plan.`
          : err.code === 'DOWNLOAD_LIMIT_REACHED'
            ? 'Daily download limit reached for your plan.'
            : err.code === 'NOT_SIGNED_IN'
              ? 'Please sign in to download.'
              : err.message || 'Download failed',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="download-action">
      <button className="btn secondary" onClick={handleDownload} disabled={busy || !downloadable || locked}>
        {busy ? 'Preparing…' : '⬇ Download'}
      </button>
      {remaining !== null ? <span className="fine-print">{remaining} downloads left today</span> : null}
      {!downloadable ? <span className="fine-print">Downloads disabled for this video</span> : null}
      {locked ? <span className="fine-print">Upgrade plan to download</span> : null}
    </div>
  );
}
