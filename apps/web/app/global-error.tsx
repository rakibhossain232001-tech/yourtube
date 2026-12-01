'use client';

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body>
        <div style={{ padding: 32, fontFamily: 'system-ui, sans-serif' }}>
          <h1>Application error</h1>
          <p>Please reload the page. If the problem continues, try again later.</p>
          <button onClick={reset}>Try again</button>
        </div>
      </body>
    </html>
  );
}
