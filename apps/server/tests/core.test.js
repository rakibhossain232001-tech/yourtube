import assert from 'node:assert/strict';
import test from 'node:test';

import { formatIstDateTime, istDateKey, themeForIstLogin } from '../src/utils/time.js';
import { hmac, safeHexEqual } from '../src/utils/privacy.js';
import { canAccessVideo, effectivePlanId, planRank } from '../src/services/plan.service.js';
import { analyzeComment } from '../src/services/commentModeration.service.js';
import { isNewLocation } from '../src/services/location.service.js';
import { serializeVideo, thumbnailImageUrl } from '../src/utils/serialize.js';
import { v2 as cloudinary } from 'cloudinary';

test('IST theme rule: light only 10:00-11:59, noon onward dark', () => {
  assert.equal(themeForIstLogin(new Date('2026-12-01T04:30:00Z')), 'light');
  assert.equal(themeForIstLogin(new Date('2026-12-01T06:29:59Z')), 'light');
  assert.equal(themeForIstLogin(new Date('2026-12-01T06:30:00Z')), 'dark');
  assert.equal(themeForIstLogin(new Date('2026-12-01T23:30:00Z')), 'dark');
});

test('IST date key and invoice timestamp are generated', () => {
  assert.equal(istDateKey(new Date('2026-12-01T04:30:00Z')), '2026-12-01');
  assert.match(formatIstDateTime(new Date('2026-12-01T04:30:00Z')), /2026/);
});

test('HMAC helper rejects altered values', () => {
  const first = hmac('context', 'unit-test-secret-123456');
  const second = hmac('context', 'unit-test-secret-123456');
  const other = hmac('different', 'unit-test-secret-123456');
  assert.equal(safeHexEqual(first, second), true);
  assert.equal(safeHexEqual(first, other), false);
  assert.equal(safeHexEqual('not-hex', first), false);
});

test('Cloudinary SDK signs upload params with api_sign_request', () => {
  assert.equal(typeof cloudinary.utils.api_sign_request, 'function');
  const signature = cloudinary.utils.api_sign_request(
    { timestamp: 1, folder: 'yourtube/videos', public_id: 'yourtube/videos/test.mp4' },
    'unit-test-api-secret',
  );
  assert.match(signature, /^[a-f0-9]{40}$/);
});

test('Cloudinary thumbnails always request an image extension', () => {
  const bare = 'https://res.cloudinary.com/ba6vrrtk/video/upload/so_2p/v1/yourtube/videos/a';
  assert.equal(thumbnailImageUrl(bare), `${bare}.jpg`);
  assert.equal(thumbnailImageUrl(`${bare}?_a=ABC`), `${bare}.jpg?_a=ABC`);
  assert.equal(
    thumbnailImageUrl('https://res.cloudinary.com/ba6vrrtk/video/upload/so_2p/v1/yourtube/videos/a.jpg'),
    'https://res.cloudinary.com/ba6vrrtk/video/upload/so_2p/v1/yourtube/videos/a.jpg',
  );
  assert.equal(thumbnailImageUrl(''), '');
  assert.equal(thumbnailImageUrl(undefined), '');
});

test('plan rank and expiry handling', () => {
  assert.ok(planRank('gold') > planRank('silver'));
  assert.equal(effectivePlanId({ plan: 'gold', planExpiresAt: new Date(Date.now() - 1000) }), 'free');
  assert.equal(effectivePlanId({ plan: 'gold', planExpiresAt: new Date(Date.now() + 60_000) }), 'gold');
});

test('premium video access allows owner and paid viewers', () => {
  const video = { planRequired: 'gold', uploadedBy: 'owner-1' };
  assert.equal(canAccessVideo(null, video), false);
  assert.equal(canAccessVideo({ _id: 'owner-1', plan: 'free' }, video), true);
  assert.equal(canAccessVideo({ _id: 'viewer-1', plan: 'silver' }, video), false);
  assert.equal(canAccessVideo({ _id: 'viewer-1', plan: 'gold' }, video), true);
});

test('serializer never leaks premium URLs to anonymous viewers', () => {
  const video = {
    _id: 'video-1',
    title: 'Premium',
    secureUrl: 'https://cdn.example/secret-video',
    planRequired: 'gold',
    uploadedBy: 'owner-1',
    likes: [],
  };

  const anonymous = serializeVideo(video, null);
  assert.equal(anonymous.canAccess, false);
  assert.equal(anonymous.secureUrl, '');

  const freeViewer = serializeVideo(video, { _id: 'viewer-1', plan: 'free' });
  assert.equal(freeViewer.secureUrl, '');

  const paidViewer = serializeVideo(video, { _id: 'viewer-1', plan: 'gold' });
  assert.equal(paidViewer.secureUrl, 'https://cdn.example/secret-video');
});

test('new device or known new city requires OTP', () => {
  const trusted = {
    trustedDevices: ['device-a'],
    trustedCities: ['Kolkata'],
    trustedStates: ['West Bengal'],
  };

  assert.equal(
    isNewLocation(trusted, { city: 'Kolkata', state: 'West Bengal', deviceHash: 'device-a' }),
    false,
  );
  assert.equal(
    isNewLocation(trusted, { city: 'Unknown', state: 'Unknown', deviceHash: 'device-a' }),
    false,
  );
  assert.equal(
    isNewLocation(trusted, { city: 'Unknown', state: 'Unknown', deviceHash: 'device-b' }),
    true,
  );
  assert.equal(
    isNewLocation(trusted, { city: 'Delhi', state: 'Delhi', deviceHash: 'device-a' }),
    true,
  );
});

test('moderation does not hard-block ordinary non-Latin comments', () => {
  const result = analyzeComment('यह बहुत अच्छा वीडियो है !!');
  assert.equal(result.blocked, false);
  assert.equal(result.text, 'यह बहुत अच्छा वीडियो है !!');
});
