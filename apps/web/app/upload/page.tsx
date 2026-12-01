'use client';

import Link from 'next/link';
import { useAuth } from '@/components/AuthProvider';
import { UploadForm } from '@/components/UploadForm';

export default function UploadPage() {
  const { firebaseUser, loading } = useAuth();

  if (loading) return <p className="muted">Loading…</p>;
  if (!firebaseUser) {
    return (
      <div className="empty-state">
        <h2>Sign in to upload</h2>
        <Link className="btn primary" href="/login">Sign in</Link>
      </div>
    );
  }

  return (
    <div className="page narrow">
      <section className="page-heading">
        <h1>Upload a video</h1>
        <p className="muted">
          The server issues a short-lived Cloudinary signature, the file uploads directly to
          Cloudinary, and only verified assets are published.
        </p>
      </section>
      <UploadForm />
    </div>
  );
}
