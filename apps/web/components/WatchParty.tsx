'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { io, type Socket } from 'socket.io-client';
import { SOCKET_URL } from '@/lib/api';
import { getFirebaseAuth } from '@/lib/firebase';
import type { PlayerSyncEvent } from '@/lib/types';
import { useApi, useAuth } from './AuthProvider';
import { useToast } from './ToastProvider';

export interface PartySummary {
  id: string;
  inviteCode: string;
  title: string;
  recordingEnabled: boolean;
  video?: { title: string };
}

interface Participant {
  socketId: string;
  username: string;
  avatarUrl: string;
  isHost: boolean;
  muted: boolean;
  cameraOff: boolean;
  screenSharing: boolean;
}

interface ChatMessage {
  id: string;
  username: string;
  text: string;
  createdAt: string;
}

interface MediaState {
  socketId: string;
  muted: boolean;
  cameraOff: boolean;
  screenSharing: boolean;
}

interface RtcConfig {
  iceServers: RTCIceServer[];
}

interface WatchPartyProps {
  videoId: string;
  videoTitle?: string;
  initialPartyId?: string;
  initialParty?: PartySummary | null;
  onRemoteSync?: (event: PlayerSyncEvent) => void;
  registerSyncEmitter?: (emitter: ((event: PlayerSyncEvent) => void) | null) => void;
}

const DEFAULT_ICE_SERVERS: RTCIceServer[] = [{ urls: 'stun:stun.l.google.com:19302' }];

export function WatchParty({
  videoId,
  videoTitle,
  initialPartyId,
  initialParty,
  onRemoteSync,
  registerSyncEmitter,
}: WatchPartyProps) {
  const api = useApi();
  const toast = useToast();
  const router = useRouter();
  const { firebaseUser } = useAuth();
  const [party, setParty] = useState<PartySummary | null>(null);
  const [inviteCode, setInviteCode] = useState('');
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messageText, setMessageText] = useState('');
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [mediaReady, setMediaReady] = useState(0);
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingUrl, setRecordingUrl] = useState('');

  const socketRef = useRef<Socket | null>(null);
  const localVideoRef = useRef<HTMLVideoElement | null>(null);
  const mySocketIdRef = useRef('');
  const isHostRef = useRef(false);
  const localStreamRef = useRef<MediaStream | null>(null);
  const cameraTrackRef = useRef<MediaStreamTrack | null>(null);
  const displayTrackRef = useRef<MediaStreamTrack | null>(null);
  const peersRef = useRef<Record<string, RTCPeerConnection>>({});
  const pendingIceRef = useRef<Record<string, RTCIceCandidateInit[]>>({});
  const offeringRef = useRef<Record<string, boolean>>({});
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordingUrlRef = useRef('');
  const screenSharingRef = useRef(false);
  const iceServersRef = useRef<RTCIceServer[]>(DEFAULT_ICE_SERVERS);
  const rtcConfigReadyRef = useRef<Promise<void> | null>(null);
  const autoJoinRef = useRef(false);
  const onRemoteSyncRef = useRef(onRemoteSync);

  useEffect(() => {
    onRemoteSyncRef.current = onRemoteSync;
  }, [onRemoteSync]);

  rtcConfigReadyRef.current ||= api<RtcConfig>('/parties/rtc-config')
    .then((data) => {
      if (data.iceServers?.length) iceServersRef.current = data.iceServers;
    })
    .catch(() => undefined);

  useEffect(() => {
    if (localVideoRef.current) localVideoRef.current.srcObject = localStreamRef.current;
  }, [mediaReady]);

  // The <video> element only mounts once the party state is set, which happens
  // after getUserMedia. Attach the stream when the element appears too, instead
  // of only when the stream changes — otherwise the preview stays black.
  useEffect(() => {
    const element = localVideoRef.current;
    if (!element || !localStreamRef.current) return;
    element.srcObject = localStreamRef.current;
    void element.play().catch(() => undefined);
  }, [party, mediaReady]);

  const releaseRecordingUrl = useCallback(() => {
    if (recordingUrlRef.current) URL.revokeObjectURL(recordingUrlRef.current);
    recordingUrlRef.current = '';
    setRecordingUrl('');
  }, []);

  const stopRecorder = useCallback(() => {
    const recorder = recorderRef.current;
    if (!recorder) return;
    recorder.onstop = null;
    if (recorder.state !== 'inactive') recorder.stop();
    recorderRef.current = null;
    setRecording(false);
  }, []);

  const resetMedia = useCallback(() => {
    stopRecorder();
    releaseRecordingUrl();
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;
    cameraTrackRef.current = null;
    displayTrackRef.current = null;
    Object.values(peersRef.current).forEach((connection) => connection.close());
    peersRef.current = {};
    pendingIceRef.current = {};
    offeringRef.current = {};
    screenSharingRef.current = false;
    isHostRef.current = false;
    setMuted(false);
    setCameraOff(false);
    setScreenSharing(false);
    setRemoteStreams({});
    setParticipants([]);
    setMediaReady((value) => value + 1);
  }, [releaseRecordingUrl, stopRecorder]);

  const sendSync = useCallback((event: PlayerSyncEvent) => {
    const socket = socketRef.current;
    if (!socket?.connected || !isHostRef.current) return;
    socket.emit('party:sync', {
      type: event.type,
      time: event.time,
      seq: event.seq || Date.now(),
    });
  }, []);

  useEffect(() => {
    registerSyncEmitter?.(sendSync);
    return () => registerSyncEmitter?.(null);
  }, [registerSyncEmitter, sendSync]);

  const ensureLocalStream = useCallback(async () => {
    if (localStreamRef.current) {
      const tracks = localStreamRef.current.getTracks();
      if (tracks.length && tracks.every((track) => track.readyState === 'live')) {
        return localStreamRef.current;
      }
      tracks.forEach((track) => track.stop());
      localStreamRef.current = null;
      cameraTrackRef.current = null;
      displayTrackRef.current = null;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('Camera and microphone are not supported in this browser');
    }
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    localStreamRef.current = stream;
    cameraTrackRef.current = stream.getVideoTracks()[0] || null;
    setMediaReady((value) => value + 1);
    return stream;
  }, []);

  const getPeer = useCallback((socketId: string) => {
    if (peersRef.current[socketId]) return peersRef.current[socketId];
    const connection = new RTCPeerConnection({ iceServers: iceServersRef.current });
    const stream = localStreamRef.current;
    stream?.getTracks().forEach((track) => {
      if (track.readyState === 'live') connection.addTrack(track, stream);
    });

    connection.onicecandidate = (event) => {
      if (event.candidate) {
        socketRef.current?.emit('webrtc:ice', { to: socketId, candidate: event.candidate.toJSON() });
      }
    };
    connection.ontrack = (event) => {
      const remote = event.streams[0];
      if (remote) setRemoteStreams((current) => ({ ...current, [socketId]: remote }));
    };

    peersRef.current[socketId] = connection;
    return connection;
  }, []);

  const flushIce = useCallback(async (socketId: string, connection: RTCPeerConnection) => {
    const queued = pendingIceRef.current[socketId] || [];
    for (const candidate of queued) await connection.addIceCandidate(candidate).catch(() => undefined);
    pendingIceRef.current[socketId] = [];
  }, []);

  const createOffer = useCallback(
    async (to: string) => {
      const socket = socketRef.current;
      if (!socket || peersRef.current[to] || offeringRef.current[to]) return;
      offeringRef.current[to] = true;
      try {
        const connection = getPeer(to);
        const offer = await connection.createOffer();
        await connection.setLocalDescription(offer);
        socket.emit('webrtc:offer', { to, offer: connection.localDescription });
      } catch {
        // A peer can disappear between the participants event and offer creation.
      } finally {
        offeringRef.current[to] = false;
      }
    },
    [getPeer],
  );

  const applyParticipants = useCallback((list: Participant[]) => {
    setParticipants(list);
    const me = mySocketIdRef.current;
    isHostRef.current = Boolean(list.find((participant) => participant.socketId === me)?.isHost);
  }, []);

  const connect = useCallback(
    async (partyId: string, summary: PartySummary) => {
      socketRef.current?.disconnect();
      socketRef.current = null;
      resetMedia();
      await rtcConfigReadyRef.current?.catch(() => undefined);

      const user = getFirebaseAuth().currentUser;
      if (!user) {
        toast.error('Please sign in before joining a party');
        return;
      }
      let token: string;
      try {
        token = await user.getIdToken();
      } catch {
        toast.error('Your session expired. Please sign in again.');
        return;
      }

      try {
        await ensureLocalStream();
      } catch {
        toast.warning('Camera or microphone unavailable. You can still use party chat.');
      }

      const socket = io(SOCKET_URL, { auth: { token } });
      socketRef.current = socket;

      socket.on('connect', () => {
        socket.emit('party:join', { partyId }, (ack: {
          ok: boolean;
          error?: string;
          you?: string;
          participants?: Participant[];
          sync?: PlayerSyncEvent | null;
        }) => {
          if (!ack.ok) {
            toast.error(ack.error || 'Could not join the party');
            socket.disconnect();
            return;
          }
          mySocketIdRef.current = ack.you || socket.id || '';
          applyParticipants(ack.participants || []);
          setParty(summary);
          if (ack.sync) onRemoteSyncRef.current?.(ack.sync);
          toast.success('You joined the watch party');
        });
      });

      socket.on('party:participants', (list: Participant[]) => {
        applyParticipants(list);
        const me = mySocketIdRef.current || socket.id || '';
        list.forEach((participant) => {
          if (participant.socketId !== me && participant.socketId < me) void createOffer(participant.socketId);
        });
      });

      socket.on('party:media-state', (state: MediaState) => {
        setParticipants((current) =>
          current.map((participant) =>
            participant.socketId === state.socketId
              ? {
                  ...participant,
                  muted: state.muted,
                  cameraOff: state.cameraOff,
                  screenSharing: state.screenSharing,
                }
              : participant,
          ),
        );
      });

      socket.on('party:sync', (event: PlayerSyncEvent) => {
        if (event && event.by !== socket.id) onRemoteSyncRef.current?.(event);
      });

      socket.on('party:participant-left', ({ socketId }: { socketId: string }) => {
        setRemoteStreams((current) => {
          const next = { ...current };
          delete next[socketId];
          return next;
        });
        peersRef.current[socketId]?.close();
        delete peersRef.current[socketId];
        delete pendingIceRef.current[socketId];
        delete offeringRef.current[socketId];
      });

      socket.on('webrtc:offer', async ({ from, offer }: { from: string; offer: RTCSessionDescriptionInit }) => {
        try {
          const connection = getPeer(from);
          await connection.setRemoteDescription(offer);
          await flushIce(from, connection);
          const answer = await connection.createAnswer();
          await connection.setLocalDescription(answer);
          socket.emit('webrtc:answer', { to: from, answer: connection.localDescription });
        } catch {
          // Ignore stale signaling messages from peers that already left.
        }
      });

      socket.on('webrtc:answer', async ({ from, answer }: { from: string; answer: RTCSessionDescriptionInit }) => {
        try {
          const connection = peersRef.current[from] || getPeer(from);
          await connection.setRemoteDescription(answer);
          await flushIce(from, connection);
        } catch {
          // Ignore stale signaling messages.
        }
      });

      socket.on('webrtc:ice', async ({ from, candidate }: { from: string; candidate: RTCIceCandidateInit }) => {
        const connection = peersRef.current[from];
        if (!connection) {
          pendingIceRef.current[from] = [...(pendingIceRef.current[from] || []), candidate];
          return;
        }
        if (connection.remoteDescription) await connection.addIceCandidate(candidate).catch(() => undefined);
        else pendingIceRef.current[from] = [...(pendingIceRef.current[from] || []), candidate];
      });

      socket.on('party:chat', (message: ChatMessage) => {
        setMessages((current) => [...current, message]);
      });
      socket.on('party:chat-error', ({ error: chatError }: { error: string }) => toast.error(chatError));
      socket.on('party:recording', ({ by, enabled }: { by: string; enabled: boolean }) => {
        setMessages((current) => [
          ...current,
          {
            id: `system-${Date.now()}`,
            username: 'System',
            text: `${by} ${enabled ? 'started' : 'stopped'} local recording.`,
            createdAt: new Date().toISOString(),
          },
        ]);
      });
      socket.on('connect_error', () => toast.error('Could not connect to the party server'));
    },
    [applyParticipants, createOffer, ensureLocalStream, flushIce, getPeer, resetMedia, toast],
  );

  useEffect(() => {
    if (!initialPartyId || !initialParty || autoJoinRef.current) return;
    autoJoinRef.current = true;
    void connect(initialPartyId, initialParty);
  }, [connect, initialParty, initialPartyId]);

  useEffect(() => {
    return () => {
      autoJoinRef.current = false;
      socketRef.current?.disconnect();
      resetMedia();
    };
  }, [resetMedia]);

  async function createParty() {
    if (!firebaseUser) {
      toast.info('Sign in to host a watch party');
      const next = `${window.location.pathname}${window.location.search}`;
      router.push(`/login?next=${encodeURIComponent(next)}`);
      return;
    }
    if (!videoId) {
      toast.error('Open a video before starting a party');
      return;
    }
    try {
      const data = await api<{ party: PartySummary }>('/parties', {
        method: 'POST',
        body: { videoId, title: videoTitle, recordingEnabled: true },
      });
      await connect(data.party.id, data.party);
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Could not create party');
    }
  }

  async function joinParty(event: FormEvent) {
    event.preventDefault();
    if (!firebaseUser) {
      toast.info('Sign in to join a watch party');
      const next = `${window.location.pathname}${window.location.search}`;
      router.push(`/login?next=${encodeURIComponent(next)}`);
      return;
    }
    const code = inviteCode.trim().toUpperCase();
    if (!code) {
      toast.error('Enter a party invite code');
      return;
    }
    try {
      const data = await api<{ party: PartySummary }>(`/parties/${encodeURIComponent(code)}`);
      await connect(data.party.id, data.party);
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Could not join party');
    }
  }

  function sendMessage(event: FormEvent) {
    event.preventDefault();
    const text = messageText.trim();
    if (!text) return;
    socketRef.current?.emit('party:chat', { text });
    setMessageText('');
  }

  function toggleMute() {
    const next = !muted;
    localStreamRef.current?.getAudioTracks().forEach((track) => { track.enabled = !next; });
    setMuted(next);
    socketRef.current?.emit('party:media-state', { muted: next });
  }

  function toggleCamera() {
    const next = !cameraOff;
    localStreamRef.current?.getVideoTracks().forEach((track) => { track.enabled = !next; });
    setCameraOff(next);
    socketRef.current?.emit('party:media-state', { cameraOff: next });
  }

  const stopScreenShare = useCallback(() => {
    if (!screenSharingRef.current) return;
    displayTrackRef.current?.stop();
    const local = localStreamRef.current;
    const displayTrack = displayTrackRef.current;
    if (local && displayTrack) local.removeTrack(displayTrack);
    if (local && cameraTrackRef.current?.readyState === 'live') local.addTrack(cameraTrackRef.current);
    Object.values(peersRef.current).forEach((connection) => {
      const sender = connection.getSenders().find((item) => item.track?.kind === 'video');
      if (cameraTrackRef.current?.readyState === 'live') sender?.replaceTrack(cameraTrackRef.current);
    });
    displayTrackRef.current = null;
    screenSharingRef.current = false;
    setScreenSharing(false);
    socketRef.current?.emit('party:media-state', { screenSharing: false });
    setMediaReady((value) => value + 1);
  }, []);

  async function toggleScreenShare() {
    if (!socketRef.current) return;
    if (screenSharingRef.current) {
      stopScreenShare();
      return;
    }
    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const displayTrack = display.getVideoTracks()[0];
      const local = localStreamRef.current;
      cameraTrackRef.current = local?.getVideoTracks()[0] || cameraTrackRef.current;
      displayTrackRef.current = displayTrack;
      if (local && cameraTrackRef.current) {
        local.removeTrack(cameraTrackRef.current);
        local.addTrack(displayTrack);
      }
      Object.values(peersRef.current).forEach((connection) => {
        const sender = connection.getSenders().find((item) => item.track?.kind === 'video');
        sender?.replaceTrack(displayTrack);
      });
      // Browser "Stop sharing" must reset state regardless of stale React values.
      displayTrack.onended = () => stopScreenShare();
      screenSharingRef.current = true;
      setScreenSharing(true);
      setMediaReady((value) => value + 1);
      socketRef.current?.emit('party:media-state', { screenSharing: true });
    } catch {
      toast.error('Screen sharing was cancelled or is unavailable');
    }
  }

  function toggleRecording() {
    if (!localStreamRef.current) return;
    const socket = socketRef.current;

    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      recorderRef.current = null;
      setRecording(false);
      socket?.emit('party:recording', { enabled: false });
      return;
    }

    try {
      const recorder = new MediaRecorder(localStreamRef.current);
      const chunks: BlobPart[] = [];
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunks.push(event.data);
      };
      recorder.onstop = () => {
        if (!chunks.length) return;
        const blob = new Blob(chunks, { type: recorder.mimeType || 'video/webm' });
        if (recordingUrlRef.current) URL.revokeObjectURL(recordingUrlRef.current);
        recordingUrlRef.current = URL.createObjectURL(blob);
        setRecordingUrl(recordingUrlRef.current);
        toast.success('Recording saved on this device');
      };
      recorder.start();
      recorderRef.current = recorder;
      setRecording(true);
      socket?.emit('party:recording', { enabled: true });
    } catch {
      toast.error('Recording is not supported in this browser');
    }
  }

  function leaveParty() {
    socketRef.current?.emit('party:leave');
    socketRef.current?.disconnect();
    socketRef.current = null;
    mySocketIdRef.current = '';
    resetMedia();
    setParty(null);
    setMessages([]);
    setInviteCode('');
    toast.info('You left the watch party');
  }

  async function copyInviteLink(inviteCodeValue: string) {
    const link = `${window.location.origin}/party/${inviteCodeValue}`;
    try {
      await navigator.clipboard?.writeText(link);
      toast.success('Invite link copied');
    } catch {
      toast.error(`Could not copy automatically. Invite link: ${link}`);
    }
  }

  const me = participants.find((participant) => participant.socketId === mySocketIdRef.current);
  const remoteParticipants = participants.filter(
    (participant) => participant.socketId !== mySocketIdRef.current,
  );

  return (
    <section className="party-card">
      <div className="section-heading">
        <h2>🎬 Watch party</h2>
        {party ? <span className="badge success">Live</span> : null}
      </div>

      {!party ? (
        <div className="party-setup">
          <button className="btn primary" onClick={createParty}>Create a party for this video</button>
          <form className="row gap" onSubmit={joinParty}>
            <input
              className="input"
              placeholder="Enter invite code"
              value={inviteCode}
              onChange={(event) => setInviteCode(event.target.value.toUpperCase())}
            />
            <button className="btn secondary" type="submit">Join with code</button>
          </form>
        </div>
      ) : (
        <>
          <div className="party-meta">
            <span>Invite code: <strong>{party.inviteCode}</strong></span>
            <button
              className="btn ghost small"
              type="button"
              onClick={() => void copyInviteLink(party.inviteCode)}
            >
              Copy invite link
            </button>
          </div>

          <div className="video-grid">
            <div className="video-tile">
              <video
                autoPlay
                playsInline
                muted
                ref={(element) => {
                  localVideoRef.current = element;
                  if (element && localStreamRef.current) {
                    element.srcObject = localStreamRef.current;
                    void element.play().catch(() => undefined);
                  }
                }}
              />
              <span className="tile-label">You {muted ? '🔇' : ''}{cameraOff ? '📷 off' : ''}</span>
            </div>
            {remoteParticipants.map((participant) => (
              <div className="video-tile" key={participant.socketId}>
                <video autoPlay playsInline ref={(element) => {
                  const stream = remoteStreams[participant.socketId];
                  if (!element || !stream) return;
                  element.srcObject = stream;
                  void element.play().catch(() => undefined);
                }} />
                <span className="tile-label">
                  {participant.username} {participant.muted ? '🔇' : ''}
                  {participant.cameraOff ? '📷 off' : ''}
                  {participant.screenSharing ? '🖥 sharing' : ''}
                </span>
              </div>
            ))}
          </div>

          <div className="call-controls">
            <button className={muted ? 'control active' : 'control'} onClick={toggleMute}>
              {muted ? '🔇 Unmute' : '🎙 Mute'}
            </button>
            <button className={cameraOff ? 'control active' : 'control'} onClick={toggleCamera}>
              {cameraOff ? '📷 Camera on' : '📷 Camera off'}
            </button>
            <button className={screenSharing ? 'control active' : 'control'} onClick={() => void toggleScreenShare()}>
              {screenSharing ? '🖥 Stop share' : '🖥 Share screen'}
            </button>
            {me?.isHost ? (
              <button className={recording ? 'control active' : 'control'} onClick={toggleRecording}>
                {recording ? '⏹ Stop recording' : '⏺ Record locally'}
              </button>
            ) : null}
            <button className="control danger" onClick={leaveParty}>📞 Leave</button>
          </div>

          {recordingUrl ? (
            <p className="fine-print">
              Recording saved locally (host only).{' '}
              <a href={recordingUrl} download="yourtube-watch-party.webm">Download recording</a>
            </p>
          ) : null}

          <div className="party-lower">
            <div className="participant-panel">
              <h3>Participants ({participants.length})</h3>
              <ul>
                {participants.map((participant) => (
                  <li key={participant.socketId}>
                    <span className="avatar tiny">{participant.username.slice(0, 1).toUpperCase()}</span>
                    <span>{participant.username}</span>
                    {participant.isHost ? <span className="badge">Host</span> : null}
                    {participant.muted ? <span title="Muted">🔇</span> : null}
                    {participant.cameraOff ? <span title="Camera off">📷</span> : null}
                    {participant.screenSharing ? <span title="Sharing screen">🖥</span> : null}
                  </li>
                ))}
              </ul>
            </div>

            <div className="party-chat">
              <h3>Party chat</h3>
              <div className="chat-log">
                {messages.length === 0 ? <p className="muted">Say hello to the group.</p> : null}
                {messages.map((message) => (
                  <p key={message.id}>
                    <strong>{message.username}</strong>: {message.text}
                  </p>
                ))}
              </div>
              <form className="row gap" onSubmit={sendMessage}>
                <input
                  className="input"
                  placeholder="Type a message…"
                  value={messageText}
                  onChange={(event) => setMessageText(event.target.value)}
                />
                <button className="btn primary" type="submit">Send</button>
              </form>
            </div>
          </div>
        </>
      )}

      <p className="fine-print">
        Peer-to-peer WebRTC is designed for small groups. Add an SFU and TURN server for larger parties.
      </p>
    </section>
  );
}
