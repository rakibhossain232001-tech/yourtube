import { Suspense } from 'react';
import { VideoFeed } from '@/components/VideoFeed';

export default function HomePage() {
  return (
    <div className="page">
      <Suspense fallback={<p className="muted">Loading videos…</p>}>
        <VideoFeed />
      </Suspense>
    </div>
  );
}
