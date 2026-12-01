import { env } from '../config/env.js';
import { escapeHtml } from '../utils/privacy.js';
import { logger } from '../utils/logger.js';

export async function sendBrevoEmail({ to, subject, htmlContent, textContent }) {
  if (!env.BREVO_API_KEY || !env.BREVO_SENDER_EMAIL) {
    if (env.NODE_ENV === 'production') {
      throw new Error('Brevo email is not configured');
    }
    logger.warn('Brevo not configured; email preview follows', {
      to,
      subject,
      preview: textContent?.slice(0, 180),
    });
    return { delivered: false, reason: 'BREVO_NOT_CONFIGURED' };
  }

  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'api-key': env.BREVO_API_KEY,
      Accept: 'application/json',
    },
    body: JSON.stringify({
      sender: { email: env.BREVO_SENDER_EMAIL, name: env.BREVO_SENDER_NAME },
      to: [{ email: to }],
      subject,
      htmlContent,
      textContent,
    }),
  });

  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`Brevo email failed (${response.status}): ${body.slice(0, 300)}`);
  }

  return { delivered: true, messageId: response.headers.get('x-message-id') };
}

export function otpEmail({ name, code, context, channelLabel }) {
  const safeName = escapeHtml(name || 'there');
  const safeCity = escapeHtml(context?.city || 'a new city');
  const safeState = escapeHtml(context?.state || 'a new region');
  const safeDevice = escapeHtml(context?.deviceLabel || 'a new device');

  const text = `Hi ${name || 'there'},

A sign-in from ${safeCity}, ${safeState} on ${safeDevice} needs verification.
Your One-Time Password is ${code}. It expires in 10 minutes.
If this was not you, ignore this email and secure your account.`;

  return {
    subject: 'Verify your new sign-in — YourTube',
    textContent: text,
    htmlContent: `
      <div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;background:#0f172a;color:#e2e8f0;padding:32px;border-radius:16px">
        <h1 style="color:#ff4d4d;font-size:22px">New sign-in detected</h1>
        <p>Hi ${safeName},</p>
        <p>We detected a sign-in from <strong>${safeCity}, ${safeState}</strong> using <strong>${safeDevice}</strong> (${escapeHtml(channelLabel || 'email')}).</p>
        <div style="background:#1e293b;padding:20px;border-radius:12px;text-align:center;margin:24px 0">
          <div style="font-size:13px;letter-spacing:2px;color:#94a3b8">YOUR OTP</div>
          <div style="font-size:34px;letter-spacing:10px;font-weight:700;color:#fff">${code}</div>
        </div>
        <p style="color:#94a3b8;font-size:13px">This OTP expires in 10 minutes and can be used once. Never share it with anyone.</p>
      </div>`,
  };
}

export function invoiceEmail({ name, plan, amountINR, invoiceNumber, orderId, paymentId, date }) {
  const safeName = escapeHtml(name || 'there');
  const safePlan = escapeHtml(plan?.name || 'plan');
  const perks = (plan?.perks || [])
    .map((perk) => `<li>${escapeHtml(perk)}</li>`)
    .join('');

  const text = `Hi ${name || 'there'},

Your ${safePlan} subscription is active.
Invoice: ${invoiceNumber}
Amount paid: INR ${amountINR}
Razorpay order: ${orderId}
Payment ID: ${paymentId}
Date: ${date}

Thank you for subscribing to YourTube.`;

  return {
    subject: `Your ${safePlan} subscription invoice — ${invoiceNumber}`,
    textContent: text,
    htmlContent: `
      <div style="font-family:Arial,sans-serif;max-width:620px;margin:auto;background:#0f172a;color:#e2e8f0;padding:32px;border-radius:16px">
        <h1 style="color:#22c55e;font-size:22px">Payment successful</h1>
        <p>Hi ${safeName},</p>
        <p>Your <strong>${safePlan}</strong> plan is now active on YourTube.</p>
        <table style="width:100%;border-collapse:collapse;margin:24px 0;font-size:14px">
          <tr><td style="padding:10px;color:#94a3b8">Invoice</td><td style="padding:10px">${escapeHtml(invoiceNumber)}</td></tr>
          <tr><td style="padding:10px;color:#94a3b8">Amount paid</td><td style="padding:10px">INR ${escapeHtml(amountINR)}</td></tr>
          <tr><td style="padding:10px;color:#94a3b8">Order ID</td><td style="padding:10px">${escapeHtml(orderId)}</td></tr>
          <tr><td style="padding:10px;color:#94a3b8">Payment ID</td><td style="padding:10px">${escapeHtml(paymentId)}</td></tr>
          <tr><td style="padding:10px;color:#94a3b8">Date</td><td style="padding:10px">${escapeHtml(date)}</td></tr>
        </table>
        <h3 style="font-size:15px">Your benefits</h3>
        <ul style="color:#cbd5e1;font-size:14px">${perks}</ul>
        <p style="color:#94a3b8;font-size:13px">Keep this email for your records.</p>
      </div>`,
  };
}

export function reportNotificationEmail({ reporter, reason, videoTitle }) {
  const text = `A comment was reported.\nReporter: ${reporter}\nReason: ${reason}\nVideo: ${videoTitle}`;
  return {
    subject: 'YourTube: comment flagged for review',
    textContent: text,
    htmlContent: `<pre style="font-family:Arial,sans-serif">${escapeHtml(text)}</pre>`,
  };
}
