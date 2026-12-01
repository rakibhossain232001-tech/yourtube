'use client';

import { useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useApi } from './AuthProvider';
import type { PlanId, Video } from '@/lib/types';

interface UploadSignature {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  folder: string;
  publicId: string;
  signature: string;
  uploadUrl: string;
}

export function UploadForm() {
  const api = useApi();
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [planRequired, setPlanRequired] = useState<PlanId>('free');
  const [downloadable, setDownloadable] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [progressMessage, setProgressMessage] = useState('');

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!file || !title.trim()) {
      setError('Choose a video file and enter a title');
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
        const body = await uploadResponse.text().catch(() => '');
        throw new Error(`Cloudinary upload failed: ${body.slice(0, 200)}`);
      }

      setProgressMessage('Publishing video metadata…');
      const saved = await api<{ video: Video }>('/videos', {
        method: 'POST',
        body: {
          publicId: signature.publicId,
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
        <textarea className="input" rows={4} value={description} onChange={(event) => setDescription(event.target.value)} />
      </label>
      <div className="row gap wrap">
        <label className="field">
          <span>Unlock for plan</span>
          <select value={planRequired} onChange={(event) => setPlanRequired(event.target.value as PlanId)}>
            <option value="free">Free</option>
            <option value="bronze">Bronze</option>
            <option value="silver">Silver</option>
            <option value="gold">Gold</option>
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
