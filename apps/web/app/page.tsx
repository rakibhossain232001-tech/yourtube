import { Suspense } from 'react';
import { JoinPartyForm } from '@/components/JoinPartyForm';
import { VideoFeed } from '@/components/VideoFeed';

export default function HomePage() {
  return (
    <div className="page">
      <section className="join-party-banner" id="join-party">
        <div className="join-party-copy">
          <span className="badge success">🎬 Watch party</span>
          <h2>Join a watch party</h2>
          <p className="muted">
            Got an invite code from a friend? Enter it here to join their live room.
          </p>
        </div>
        <JoinPartyForm compact />
      </section>
      <Suspense fallback={<p className="muted">Loading videos…</p>}>
        <VideoFeed />
      </Suspense>
    </div>
  );
}
