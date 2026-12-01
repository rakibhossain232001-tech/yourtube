'use client';

import { useEffect, useState } from 'react';
import { apiFetch } from '@/lib/api';
import { FALLBACK_PLANS } from '@/lib/plans';
import type { Plan, PlanId } from '@/lib/types';
import { useApi, useAuth } from './AuthProvider';

interface RazorpayOrder {
  orderId: string;
  amount: number;
  currency: string;
  keyId: string;
}

interface RazorpayResponse {
  razorpay_order_id: string;
  razorpay_payment_id: string;
  razorpay_signature: string;
}

interface RazorpayInstance {
  open: () => void;
}

declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => RazorpayInstance;
  }
}

function loadRazorpayScript() {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);

  return new Promise<boolean>((resolve) => {
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });
}

export function PlanCards() {
  const api = useApi();
  const { profile, refreshProfile } = useAuth();
  const [plans, setPlans] = useState<Plan[]>(FALLBACK_PLANS);
  const [busyPlan, setBusyPlan] = useState<PlanId | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    apiFetch<{ plans: Plan[] }>('/plans')
      .then((data) => setPlans(data.plans))
      .catch(() => undefined);
  }, []);

  async function upgrade(planId: PlanId) {
    if (planId === 'free') return;
    setMessage('');
    setBusyPlan(planId);

    try {
      const ready = await loadRazorpayScript();
      if (!ready || !window.Razorpay) throw new Error('Razorpay checkout could not load');

      const order = await api<RazorpayOrder>('/payments/orders', {
        method: 'POST',
        body: { planId },
      });

      const checkout = new window.Razorpay({
        key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID || order.keyId,
        amount: Math.round(order.amount * 100),
        currency: order.currency || 'INR',
        name: 'YourTube',
        description: `${planId.toUpperCase()} subscription`,
        order_id: order.orderId,
        prefill: { email: profile?.email || '' },
        theme: { color: '#ff4d4d' },
        handler: async (response: RazorpayResponse) => {
          try {
            await api('/payments/verify', {
              method: 'POST',
              body: {
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
              },
            });
            await refreshProfile();
            setMessage(`Payment successful. Your ${planId} plan is active; invoice sent by email.`);
          } catch (error) {
            setMessage(error instanceof Error ? error.message : 'Payment verification failed');
          }
        },
      });

      checkout.open();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Could not start checkout');
    } finally {
      setBusyPlan(null);
    }
  }

  return (
    <div>
      {message ? <p className="notice">{message}</p> : null}
      <div className="plan-grid">
        {plans.map((plan) => {
          const current = profile?.plan === plan.id;
          return (
            <article key={plan.id} className={`plan-card ${current ? 'current' : ''}`}>
              <div className="plan-head">
                <h3>{plan.name}</h3>
                {current ? <span className="badge success">Current plan</span> : null}
              </div>
              <p className="plan-price">
                {plan.priceINR === 0 ? '₹0' : `₹${plan.priceINR}`}
                <span>/ 30 days</span>
              </p>
              <ul>
                {plan.perks.map((perk) => <li key={perk}>{perk}</li>)}
              </ul>
              <button
                className={`btn ${current ? 'ghost' : 'primary'}`}
                disabled={current || plan.id === 'free' || busyPlan === plan.id}
                onClick={() => upgrade(plan.id)}
              >
                {busyPlan === plan.id ? 'Opening checkout…' : current ? 'Active' : `Upgrade to ${plan.name}`}
              </button>
            </article>
          );
        })}
      </div>
      <p className="fine-print">
        Razorpay must be in TEST mode for this project. The server verifies the payment signature
        before changing the plan, and Brevo sends the invoice confirmation.
      </p>
    </div>
  );
}
