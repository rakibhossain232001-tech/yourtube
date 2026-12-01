import { PlanCards } from '@/components/PlanCards';

export default function PlansPage() {
  return (
    <div className="page">
      <section className="page-heading">
        <h1>Choose your plan</h1>
        <p className="muted">
          Free, Bronze, Silver and Gold. Payments use Razorpay TEST mode; signatures are verified
          server-side before your plan changes.
        </p>
      </section>
      <PlanCards />
    </div>
  );
}
