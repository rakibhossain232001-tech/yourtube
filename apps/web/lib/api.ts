import { getFirebaseAuth } from './firebase';
import type { ApiErrorShape } from './types';

export const API_BASE = (process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1').replace(/\/$/, '');

function socketBase() {
  if (process.env.NEXT_PUBLIC_SOCKET_URL) return process.env.NEXT_PUBLIC_SOCKET_URL.replace(/\/$/, '');
  try {
    return new URL(API_BASE).origin;
  } catch {
    return '';
  }
}

export const SOCKET_URL = socketBase();

export class ApiClientError extends Error {
  status: number;
  code: string;
  details: ApiErrorShape['details'];

  constructor(status: number, code: string, message: string, details?: ApiErrorShape['details']) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export interface ApiOptions extends Omit<RequestInit, 'body'> {
  body?: unknown;
  token?: string;
}

function buildUrl(path: string) {
  return path.startsWith('http') ? path : `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
}

export async function apiFetch<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const { body, token, headers, ...rest } = options;
  const requestHeaders = new Headers(headers || {});
  requestHeaders.set('Accept', 'application/json');
  if (body !== undefined) requestHeaders.set('Content-Type', 'application/json');
  if (token) requestHeaders.set('Authorization', `Bearer ${token}`);

  const deviceId = getOrCreateDeviceId();
  requestHeaders.set('x-device-id', deviceId);

  const response = await fetch(buildUrl(path), {
    ...rest,
    headers: requestHeaders,
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: 'no-store',
  });

  const payload = await response.json().catch(() => null);
  if (!response.ok) {
    const error: ApiErrorShape = payload?.error || {};
    throw new ApiClientError(
      response.status,
      error.code || 'REQUEST_FAILED',
      error.message || `Request failed with status ${response.status}`,
      error.details,
    );
  }

  return payload?.data as T;
}

export async function authedFetch<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const user = getFirebaseAuth().currentUser;
  if (!user) throw new ApiClientError(401, 'NOT_SIGNED_IN', 'Please sign in first');
  const token = await user.getIdToken();
  return apiFetch<T>(path, { ...options, token });
}

/**
 * Sends the Firebase token when available but still allows anonymous access.
 * Used for public video/comment routes that gain owner/like/history context
 * once the viewer signs in.
 */
export async function optionalAuthedFetch<T>(path: string, options: ApiOptions = {}): Promise<T> {
  let token: string | undefined;
  if (typeof window !== 'undefined') {
    try {
      const user = getFirebaseAuth().currentUser;
      if (user) token = await user.getIdToken();
    } catch {
      // Ignore auth initialization errors; the request proceeds anonymously.
    }
  }
  return apiFetch<T>(path, { ...options, token });
}

const DEVICE_STORAGE_KEY = 'yourtube_device_id';
let memoryDeviceId = '';

function createDeviceId() {
  if (typeof globalThis.crypto?.randomUUID === 'function') return globalThis.crypto.randomUUID();
  return `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

export function getOrCreateDeviceId() {
  if (typeof window === 'undefined') return 'server';
  try {
    let id = window.localStorage.getItem(DEVICE_STORAGE_KEY);
    if (!id) {
      id = createDeviceId();
      window.localStorage.setItem(DEVICE_STORAGE_KEY, id);
    }
    return id;
  } catch {
    // Private mode or blocked storage must not break API calls.
    memoryDeviceId ||= createDeviceId();
    return memoryDeviceId;
  }
}
