import sanitizeHtml from 'sanitize-html';
import { env } from '../config/env.js';

const SPECIAL_CHARACTERS = /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?~`]/g;
const SPECIAL_CHARACTER_SINGLE = /[!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?~`]/;
const EMAIL_OR_URL = /(https?:\/\/|www\.|\b[\w.+-]+@[\w-]+\.[\w.]+\b|\b\d{10,}\b)/i;
const REPEATED_WORD = /\b(\w{2,})\b(?:\s+\1\b){2,}/i;
const REPEATED_CHARACTER = /(.)\1{5,}/i;

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const abusivePatterns = env.ABUSIVE_WORDS.filter(Boolean).map(
  (word) => new RegExp(`(^|[^a-z])${escapeRegExp(word.toLowerCase())}([^a-z]|$)`, 'i'),
);

/**
 * Blocks abusive language, spam patterns and special-character spam before a
 * comment is stored. Reports are never auto-deleted by this function.
 */
export function analyzeComment(rawText) {
  const text = sanitizeHtml(String(rawText ?? ''), {
    allowedTags: [],
    allowedAttributes: {},
  })
    .replace(/\s+/g, ' ')
    .trim();

  const flags = [];
  const lower = text.toLowerCase();

  if (abusivePatterns.some((pattern) => pattern.test(lower))) flags.push('ABUSIVE_LANGUAGE');
  if (EMAIL_OR_URL.test(text) || REPEATED_WORD.test(text) || lower.length > 40 && new Set(lower.replace(/\s/g, '')).size <= 4) {
    flags.push('SPAM_PATTERN');
  }

  const specials = text.match(SPECIAL_CHARACTERS) || [];
  const specialRatio = specials.length / Math.max(text.length, 1);
  const repeatedSpecial =
    SPECIAL_CHARACTER_SINGLE.test(text) &&
    /([!@#$%^&*()_+\-=[\]{};':"\\|,.<>/?~`])\1{3,}/.test(text);
  if ((text.length >= 8 && specialRatio >= 0.4) || repeatedSpecial || REPEATED_CHARACTER.test(text)) {
    flags.push('SPECIAL_CHARACTER_SPAM');
  }

  return {
    text,
    flags,
    blocked: flags.length > 0,
    reason: flags.length
      ? `Comment blocked: ${flags.join(', ').toLowerCase().replaceAll('_', ' ')}`
      : null,
  };
}

export function moderationMessage(flags) {
  if (!flags?.length) return null;
  return `Blocked by moderation: ${[...new Set(flags)].join(', ')}`;
}
