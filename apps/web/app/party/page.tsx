import Link from 'next/link';
import { JoinPartyForm } from '@/components/JoinPartyForm';

export default function PartyLandingPage() {
  return (
    <div className="page narrow">
      <section className="panel party-landing">
        <span className="badge">🎬 Watch party</span>
        <h1>Watch together, wherever you are</h1>
        <p className="muted">
          Paste the invite code a host shared with you to join their live room. Everyone can chat,
          share camera or screen, and the host keeps playback in sync.
        </p>
        <JoinPartyForm />
        <p className="fine-print">
          Want to host? Open any video you can watch and choose <strong>Create a party for this video</strong>.
        </p>
        <Link className="btn ghost small" href="/">Browse videos</Link>
      </section>
    </div>
  );
}
