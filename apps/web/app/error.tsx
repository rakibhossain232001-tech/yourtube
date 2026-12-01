'use client';

import { useEffect } from 'react';

export default function ErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('Page error', error);
  }, [error]);

  return (
    <div className="page">
      <div className="empty-state">
        <h1>Something went wrong</h1>
        <p className="muted">This page could not be rendered. Try again or return home.</p>
        <div className="row gap wrap">
          <button className="btn primary" onClick={reset}>Try again</button>
          <a className="btn ghost" href="/">Go home</a>
        </div>
      </div>
    </div>
  );
}
