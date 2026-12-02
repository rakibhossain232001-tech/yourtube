'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useApi, useAuth } from './AuthProvider';
import type { PlanId, Video } from '@/lib/types';

const PLAN_RANK: Record<PlanId, number> = { free: 0, bronze: 1, silver: 2, gold: 3 };
const PLAN_ORDER: PlanId[] = ['free', 'bronze', 'silver', 'gold'];
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024;

interface UploadSignature {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  folder: string;
  publicId: string;
  signature: string;
  fileName: string;
  contentType: string;
  maxSizeBytes: number;
  expiresAt: number;
  uploadTicket: string;
  uploadUrl: string;
}

export function UploadForm() {
  const api = useApi();
  const { profile } = useAuth();
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [planRequired, setPlanRequired] = useState<PlanId>('free');
  const [downloadable, setDownloadable] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [progressMessage, setProgressMessage] = useState('');

  const accountPlan = profile?.plan || 'free';
  const allowedPlans = PLAN_ORDER.filter((id) => PLAN_RANK[id] <= PLAN_RANK[accountPlan]);

  useEffect(() => {
    if (!allowedPlans.includes(planRequired)) setPlanRequired(accountPlan);
  }, [accountPlan, planRequired]); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!file || !title.trim()) {
      setError('Choose a video file and enter a title');
      return;
    }
    if (!file.type.startsWith('video/')) {
      setError('Please choose a video file');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      setError('Video files must be 2 GB or smaller');
      return;
    }
    if (description.length > 5000) {
      setError('Description must be 5000 characters or fewer');
      return;
    }
    if (!allowedPlans.includes(planRequired)) {
      setError('You cannot restrict a video to a plan above your own');
      return;
    }

    setBusy(true);
    setError('');
    setProgressMessage('Requesting a signed upload…');

    try {
      const signature = await api<UploadSignature>('/videos/upload-signature', {
        method: 'POST',
        body: { fileName: file.name, contentType: file.type, sizeBytes: file.size },
      });

      setProgressMessage('Uploading to Cloudinary…');
      const formData = new FormData();
      formData.append('file', file);
      formData.append('api_key', signature.apiKey);
      formData.append('timestamp', String(signature.timestamp));
      formData.append('folder', signature.folder);
      formData.append('public_id', signature.publicId);
      formData.append('signature', signature.signature);

      const uploadResponse = await fetch(signature.uploadUrl, {
        method: 'POST',
        body: formData,
      });
      if (!uploadResponse.ok) {
        const detail = await uploadResponse.json().catch(() => null);
        throw new Error(
          detail?.error?.message ||
            `Cloudinary upload failed (${uploadResponse.status}). Check the file type/size and your Cloudinary plan limits.`,
        );
      }

      setProgressMessage('Publishing video metadata…');
      const saved = await api<{ video: Video }>('/videos', {
        method: 'POST',
        body: {
          publicId: signature.publicId,
          fileName: signature.fileName,
          contentType: signature.contentType,
          sizeBytes: signature.maxSizeBytes,
          expiresAt: signature.expiresAt,
          uploadTicket: signature.uploadTicket,
          title: title.trim(),
          description,
          planRequired,
          downloadable,
          language: 'en',
          tags: [],
        },
      });

      router.push(`/watch/${saved.video.id}`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Upload failed');
    } finally {
      setBusy(false);
      setProgressMessage('');
    }
  }

  return (
    <form className="upload-form" onSubmit={handleSubmit}>
      <label className="field">
        <span>Video file</span>
        <input
          type="file"
          accept="video/*"
          onChange={(event) => setFile(event.target.files?.[0] || null)}
        />
      </label>
      <label className="field">
        <span>Title</span>
        <input className="input" value={title} maxLength={180} onChange={(event) => setTitle(event.target.value)} />
      </label>
      <label className="field">
        <span>Description</span>
        <textarea className="input" rows={4} maxLength={5000} value={description} onChange={(event) => setDescription(event.target.value)} />
      </label>
      <div className="row gap wrap">
        <label className="field">
          <span>Unlock for plan</span>
          <select value={planRequired} onChange={(event) => setPlanRequired(event.target.value as PlanId)}>
            {allowedPlans.map((id) => (
              <option key={id} value={id}>{id[0].toUpperCase() + id.slice(1)}</option>
            ))}
          </select>
        </label>
        <label className="checkbox-field">
          <input type="checkbox" checked={downloadable} onChange={(event) => setDownloadable(event.target.checked)} />
          Allow controlled downloads
        </label>
      </div>
      <button className="btn primary" disabled={busy}>{busy ? 'Uploading…' : 'Upload video'}</button>
      {progressMessage ? <p className="fine-print">{progressMessage}</p> : null}
      {error ? <p className="form-error">{error}</p> : null}
    </form>
  );
}
