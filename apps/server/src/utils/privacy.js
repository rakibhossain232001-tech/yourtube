import crypto from 'node:crypto';
import { env } from '../config/env.js';

export function hmac(value, secret = env.DEVICE_HASH_SECRET) {
  return crypto.createHmac('sha256', secret).update(String(value)).digest('hex');
}

export function safeHexEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  const left = Buffer.from(a, 'hex');
  const right = Buffer.from(b, 'hex');
  if (left.length !== right.length || left.length === 0) return false;
  return crypto.timingSafeEqual(left, right);
}

export function maskEmail(email = '') {
  const [local, domain] = String(email).split('@');
  if (!domain) return 'your account';
  const visible = local.slice(0, Math.min(2, local.length));
  return `${visible}${'*'.repeat(Math.max(local.length - 2, 2))}@${domain}`;
}

export function maskPhone(phone = '') {
  const digits = String(phone).replace(/\D/g, '');
  if (digits.length < 4) return 'your mobile number';
  return `${'*'.repeat(digits.length - 4)}${digits.slice(-4)}`;
}

export function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}
