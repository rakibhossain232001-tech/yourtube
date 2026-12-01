import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="page">
      <div className="empty-state">
        <h1>404 — Not found</h1>
        <p className="muted">This video or page is unavailable.</p>
        <Link className="btn primary" href="/">Back to home</Link>
      </div>
    </div>
  );
}
