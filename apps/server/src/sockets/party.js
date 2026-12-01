import crypto from 'node:crypto';
import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { verifyFirebaseToken } from '../config/firebase.js';
import User from '../models/User.js';
import WatchParty from '../models/WatchParty.js';
import Video from '../models/Video.js';
import { canAccessVideo } from '../services/plan.service.js';
import { analyzeComment } from '../services/commentModeration.service.js';
import { logger } from '../utils/logger.js';

/** partyId -> Map<socketId, participant> */
const rooms = new Map();
/** partyId -> last host playback command, used to sync late joiners. */
const syncStates = new Map();

function roomMap(partyId) {
  if (!rooms.has(partyId)) rooms.set(partyId, new Map());
  return rooms.get(partyId);
}

function participantList(partyId) {
  return [...roomMap(partyId).values()];
}

function inRoom(socketId, partyId) {
  return Boolean(roomMap(partyId).has(socketId));
}

/** Small per-socket sliding-window guard for chat and WebRTC signaling floods. */
function allowEvent(socket, event, max, windowMs) {
  const limits = (socket.data.limits ||= new Map());
  const now = Date.now();
  const bucket = limits.get(event) || { start: now, count: 0 };
  if (now - bucket.start >= windowMs) {
    bucket.start = now;
    bucket.count = 0;
  }
  if (bucket.count >= max) return false;
  bucket.count += 1;
  limits.set(event, bucket);
  return true;
}

async function leaveRoom(socket, io, reason = 'left') {
  const partyId = socket.data.partyId;
  if (!partyId) return;

  const map = roomMap(partyId);
  const participant = map.get(socket.id);
  map.delete(socket.id);
  socket.leave(partyId);
  socket.data.partyId = null;

  if (participant) {
    io.to(partyId).emit('party:participant-left', { socketId: socket.id, reason });
    io.to(partyId).emit('party:participants', participantList(partyId));
  }

  if (map.size === 0) {
    rooms.delete(partyId);
    syncStates.delete(partyId);
  }
}

async function joinRoom(socket, io, payload, ack) {
  if (!allowEvent(socket, 'join', 10, 60_000)) {
    ack?.({ ok: false, error: 'Too many join attempts. Try again shortly.' });
    return;
  }

  const partyId = String(payload?.partyId || '').trim();
  if (!/^[a-f\d]{24}$/i.test(partyId)) {
    ack?.({ ok: false, error: 'Invalid party id' });
    return;
  }

  try {
    const party = await WatchParty.findOne({ _id: partyId, status: 'active' });
    if (!party) {
      ack?.({ ok: false, error: 'Party not found or ended' });
      return;
    }

    const video = await Video.findOne({ _id: party.videoId, status: 'ready' });
    const user = socket.data.user;
    if (!video || !canAccessVideo(user, video)) {
      ack?.({ ok: false, error: 'This party requires a higher plan', code: 'PLAN_REQUIRED' });
      return;
    }

    if (socket.data.partyId && socket.data.partyId !== partyId) {
      await leaveRoom(socket, io, 'switched-party');
    }

    socket.join(partyId);
    socket.data.partyId = partyId;

    roomMap(partyId).set(socket.id, {
      socketId: socket.id,
      userId: user._id.toString(),
      username: user.displayName || user.email?.split('@')[0] || 'Guest',
      avatarUrl: user.photoURL || '',
      isHost: party.hostId.toString() === user._id.toString(),
      muted: false,
      cameraOff: false,
      screenSharing: false,
      joinedAt: new Date().toISOString(),
    });

    io.to(partyId).emit('party:participants', participantList(partyId));
    ack?.({
      ok: true,
      participants: participantList(partyId),
      you: socket.id,
      sync: syncStates.get(partyId) || null,
    });
  } catch (error) {
    logger.error('Socket party join failed', { error: error.message });
    ack?.({ ok: false, error: 'Could not join party' });
  }
}

function forwardSignal(io, socket, event, payload) {
  if (!allowEvent(socket, event, 100, 1000)) return;
  if (JSON.stringify(payload || {}).length > 200_000) return;

  const partyId = socket.data.partyId;
  const to = String(payload?.to || '');
  if (!partyId || !inRoom(to, partyId)) return;

  io.to(to).emit(event, {
    ...payload,
    from: socket.id,
    fromName: socket.data.user?.displayName || 'Guest',
  });
}

export function initPartySockets(httpServer) {
  const io = new Server(httpServer, {
    cors: {
      origin: env.CLIENT_ORIGIN.length ? env.CLIENT_ORIGIN : false,
      credentials: true,
    },
    maxHttpBufferSize: 256_000,
  });

  io.use(async (socket, next) => {
    try {
      const token =
        socket.handshake.auth?.token ||
        String(socket.handshake.headers.authorization || '').replace(/^Bearer\s+/i, '');
      if (!token) return next(new Error('UNAUTHORIZED'));

      const decoded = await verifyFirebaseToken(token);
      const user = await User.findOne({ firebaseUid: decoded.uid });
      if (!user) return next(new Error('USER_NOT_FOUND'));

      socket.data.user = user;
      return next();
    } catch {
      return next(new Error('INVALID_TOKEN'));
    }
  });

  io.on('connection', (socket) => {
    socket.on('party:join', (payload, ack) => joinRoom(socket, io, payload, ack));

    socket.on('party:chat', (payload) => {
      const partyId = socket.data.partyId;
      if (!partyId || !allowEvent(socket, 'chat', 5, 1000)) return;

      const analysis = analyzeComment(String(payload?.text || '').slice(0, env.MAX_COMMENT_LENGTH));
      if (analysis.blocked) {
        socket.emit('party:chat-error', { error: analysis.reason, flags: analysis.flags });
        return;
      }

      io.to(partyId).emit('party:chat', {
        id: crypto.randomUUID(),
        socketId: socket.id,
        username: socket.data.user?.displayName || 'Guest',
        avatarUrl: socket.data.user?.photoURL || '',
        text: analysis.text,
        createdAt: new Date().toISOString(),
      });
    });

    socket.on('party:media-state', (payload = {}) => {
      const partyId = socket.data.partyId;
      if (!partyId || !allowEvent(socket, 'media-state', 20, 1000)) return;
      const participant = roomMap(partyId).get(socket.id);
      if (!participant) return;

      for (const key of ['muted', 'cameraOff', 'screenSharing']) {
        if (typeof payload[key] === 'boolean') participant[key] = payload[key];
      }

      io.to(partyId).emit('party:media-state', {
        socketId: socket.id,
        muted: participant.muted,
        cameraOff: participant.cameraOff,
        screenSharing: participant.screenSharing,
      });
    });

    socket.on('party:sync', (payload = {}) => {
      const partyId = socket.data.partyId;
      if (!partyId || !allowEvent(socket, 'sync', 20, 1000)) return;
      const participant = roomMap(partyId).get(socket.id);
      if (!participant?.isHost) return;

      const type = String(payload.type || '');
      const time = Number(payload.time);
      if (!['play', 'pause', 'seek'].includes(type) || !Number.isFinite(time) || time < 0) return;

      const command = {
        type,
        time: Math.min(time, 24 * 60 * 60),
        seq: Number.isFinite(Number(payload.seq)) ? Number(payload.seq) : Date.now(),
        by: socket.id,
      };
      syncStates.set(partyId, command);
      socket.to(partyId).emit('party:sync', command);
    });

    socket.on('party:recording', (payload = {}) => {
      const partyId = socket.data.partyId;
      if (!partyId || !allowEvent(socket, 'recording', 5, 10_000)) return;
      const participant = roomMap(partyId).get(socket.id);
      if (!participant?.isHost) return;
      socket.to(partyId).emit('party:recording', {
        by: socket.data.user?.displayName || 'Host',
        enabled: Boolean(payload.enabled),
        storage: 'local-only',
      });
    });

    socket.on('webrtc:offer', (payload) => forwardSignal(io, socket, 'webrtc:offer', payload));
    socket.on('webrtc:answer', (payload) => forwardSignal(io, socket, 'webrtc:answer', payload));
    socket.on('webrtc:ice', (payload) => forwardSignal(io, socket, 'webrtc:ice', payload));

    socket.on('party:leave', () => leaveRoom(socket, io, 'left'));
    socket.on('disconnecting', () => leaveRoom(socket, io, 'disconnected'));
  });

  return io;
}
