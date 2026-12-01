import { env } from '../config/env.js';

export const SUPPORTED_LANGUAGES = [
  'en', 'hi', 'bn', 'mr', 'te', 'ta', 'gu', 'kn', 'ml', 'pa', 'ur',
  'fr', 'de', 'es', 'it', 'pt', 'ja', 'ko', 'zh', 'ar',
];

export function isSupportedLanguage(language) {
  return SUPPORTED_LANGUAGES.includes(String(language || '').toLowerCase());
}

export function isTranslationConfigured() {
  if (env.TRANSLATE_PROVIDER === 'google') return Boolean(env.GOOGLE_TRANSLATE_API_KEY);
  if (env.TRANSLATE_PROVIDER === 'libretranslate') return Boolean(env.TRANSLATE_API_URL);
  return false;
}

async function fetchWithTimeout(url, options, timeoutMs = 8000) {
  const response = await fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
  if (!response.ok) {
    const body = await response.text().catch(() => '');
    throw new Error(`Translation provider failed (${response.status}): ${body.slice(0, 200)}`);
  }
  return response.json();
}

function decodeEntities(value) {
  return String(value)
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .replaceAll('&gt;', '>')
    .replaceAll('&lt;', '<')
    .replaceAll('&amp;', '&');
}

/** Returns null when translation is not configured; callers degrade gracefully. */
export async function translateText(text, targetLanguage, sourceLanguage = 'auto') {
  const target = String(targetLanguage || '').toLowerCase();
  const source = String(sourceLanguage || 'auto').toLowerCase();
  if (!text || !isSupportedLanguage(target) || source === target) return null;
  if (!isTranslationConfigured()) return null;

  try {
    if (env.TRANSLATE_PROVIDER === 'google') {
      const url = new URL('https://translation.googleapis.com/language/translate/v2');
      url.searchParams.set('key', env.GOOGLE_TRANSLATE_API_KEY);
      url.searchParams.set('q', text);
      url.searchParams.set('target', target);
      url.searchParams.set('format', 'text');
      if (source !== 'auto') url.searchParams.set('source', source);

      const json = await fetchWithTimeout(url, { method: 'POST' });
      const translated = json?.data?.translations?.[0]?.translatedText;
      return translated ? decodeEntities(translated) : null;
    }

    const json = await fetchWithTimeout(`${env.TRANSLATE_API_URL.replace(/\/$/, '')}/translate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(env.TRANSLATE_API_KEY ? { Authorization: `Bearer ${env.TRANSLATE_API_KEY}` } : {}),
      },
      body: JSON.stringify({ q: text, source, target, format: 'text' }),
    });

    return json?.translatedText ? decodeEntities(json.translatedText) : null;
  } catch (error) {
    // Translation is an enhancement: never break comment reading if provider is down.
    console.warn(JSON.stringify({ level: 'warn', message: 'Translation failed', detail: error.message }));
    return null;
  }
}
