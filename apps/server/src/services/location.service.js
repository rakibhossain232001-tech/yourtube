import { env } from '../config/env.js';
import { hmac } from '../utils/privacy.js';

function header(req, name) {
  const value = req.headers?.[name];
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function cleanHeader(value) {
  if (!value) return undefined;
  try {
    return decodeURIComponent(value).trim();
  } catch {
    return value.trim();
  }
}

async function geolocateIp(ip) {
  if (!env.IP_GEOLOCATION_URL || !ip || ip === '::1' || ip === '127.0.0.1') return null;

  const url = env.IP_GEOLOCATION_URL.includes('{ip}')
    ? env.IP_GEOLOCATION_URL.replace('{ip}', encodeURIComponent(ip))
    : `${env.IP_GEOLOCATION_URL}${encodeURIComponent(ip)}`;

  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) return null;
    const json = await response.json();
    return {
      city: json.city || json.cityName || undefined,
      state: json.region || json.regionName || json.state || undefined,
      country: json.country_name || json.country || undefined,
    };
  } catch {
    return null;
  }
}

/**
 * City/state are used only for the new-location OTP decision. Exact city is
 * never exposed on comments unless the author explicitly opts in.
 */
export async function resolveLoginContext(req) {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  const fromGeolocation = await geolocateIp(ip);

  const fromProxyHeaders = {
    city: cleanHeader(header(req, 'x-vercel-ip-city')),
    state: cleanHeader(header(req, 'x-vercel-ip-country-region')),
    country: cleanHeader(header(req, 'x-vercel-ip-country')),
  };

  const fromTrustedClientHeaders = env.TRUST_LOCATION_HEADERS
    ? {
        city: cleanHeader(header(req, 'x-city')),
        state: cleanHeader(header(req, 'x-state')),
        country: cleanHeader(header(req, 'x-country')),
      }
    : {};

  const city = fromGeolocation?.city || fromProxyHeaders.city || fromTrustedClientHeaders.city || 'Unknown';
  const state = fromGeolocation?.state || fromProxyHeaders.state || fromTrustedClientHeaders.state || 'Unknown';
  const country = fromGeolocation?.country || fromProxyHeaders.country || fromTrustedClientHeaders.country || 'Unknown';

  const deviceId =
    header(req, 'x-device-id') ||
    `${header(req, 'user-agent') || 'unknown-agent'}|${header(req, 'x-forwarded-for') || ip}`;

  return {
    city,
    state,
    country,
    deviceHash: hmac(deviceId),
    deviceLabel: header(req, 'x-device-label') || 'this device',
    ipHash: hmac(ip),
  };
}

export function isNewLocation(user, context) {
  const trustedCities = new Set((user.trustedCities || []).map((item) => item.toLowerCase()));
  const trustedStates = new Set((user.trustedStates || []).map((item) => item.toLowerCase()));
  const trustedDevices = new Set(user.trustedDevices || []);

  return (
    (context.city !== 'Unknown' && !trustedCities.has(context.city.toLowerCase())) ||
    (context.state !== 'Unknown' && !trustedStates.has(context.state.toLowerCase())) ||
    !trustedDevices.has(context.deviceHash)
  );
}
