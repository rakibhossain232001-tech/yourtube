import { VideoFeed } from '@/components/VideoFeed';

export default function HomePage() {
  return (
    <div className="page">
      <section className="hero">
        <div>
          <h1>Video without borders.</h1>
          <p className="muted">
            Multilingual comments, safe moderation, controlled downloads, personalized themes and
            real-time watch parties — all in one platform.
          </p>
        </div>
      </section>
      <VideoFeed />
    </div>
  );
}
