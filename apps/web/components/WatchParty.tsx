'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { io, type Socket } from 'socket.io-client';
import { SOCKET_URL } from '@/lib/api';
import { getFirebaseAuth } from '@/lib/firebase';
import { useApi } from './AuthProvider';

interface PartySummary {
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

interface RtcConfig {
  iceServers: RTCIceServer[];
}

export function WatchParty({ videoId, videoTitle }: { videoId: string; videoTitle?: string }) {
  const api = useApi();
  const [party, setParty] = useState<PartySummary | null>(null);
  const [inviteCode, setInviteCode] = useState('');
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [messageText, setMessageText] = useState('');
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream>>({});
  const [muted, setMuted] = useState(false);
  const [cameraOff, setCameraOff] = useState(false);
  const [screenSharing, setScreenSharing] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingUrl, setRecordingUrl] = useState('');
  const [error, setError] = useState('');
  const [iceServers, setIceServers] = useState<RTCIceServer[]>([{ urls: 'stun:stun.l.google.com:19302' }]);

  const socketRef = useRef<Socket | null>(null);
  const mySocketIdRef = useRef('');
  const localStreamRef = useRef<MediaStream | null>(null);
  const cameraTrackRef = useRef<MediaStreamTrack | null>(null);
  const peersRef = useRef<Record<string, RTCPeerConnection>>({});
  const pendingIceRef = useRef<Record<string, RTCIceCandidateInit[]>>({});
  const recorderRef = useRef<MediaRecorder | null>(null);

  useEffect(() => {
    api<RtcConfig>('/parties/rtc-config')
      .then((data) => setIceServers(data.iceServers))
      .catch(() => undefined);
  }, [api]);

  const ensureLocalStream = useCallback(async () => {
    if (localStreamRef.current) return localStreamRef.current;
    const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
    localStreamRef.current = stream;
    cameraTrackRef.current = stream.getVideoTracks()[0] || null;
    return stream;
  }, []);

  const getPeer = useCallback(
    (socketId: string) => {
      if (peersRef.current[socketId]) return peersRef.current[socketId];
      const connection = new RTCPeerConnection({ iceServers });
      localStreamRef.current?.getTracks().forEach((track) => {
        connection.addTrack(track, localStreamRef.current as MediaStream);
      });

      connection.onicecandidate = (event) => {
        if (event.candidate) {
          socketRef.current?.emit('webrtc:ice', { to: socketId, candidate: event.candidate.toJSON() });
        }
      };
      connection.ontrack = (event) => {
        const stream = event.streams[0];
        if (stream) setRemoteStreams((current) => ({ ...current, [socketId]: stream }));
      };

      peersRef.current[socketId] = connection;
      return connection;
    },
    [iceServers],
  );

  const flushIce = useCallback(async (socketId: string, connection: RTCPeerConnection) => {
    const queued = pendingIceRef.current[socketId] || [];
    for (const candidate of queued) await connection.addIceCandidate(candidate).catch(() => undefined);
    pendingIceRef.current[socketId] = [];
  }, []);

  const createOffer = useCallback(
    async (to: string) => {
      const socket = socketRef.current;
      if (!socket || peersRef.current[to]) return;
      const connection = getPeer(to);
      const offer = await connection.createOffer();
      await connection.setLocalDescription(offer);
      socket.emit('webrtc:offer', { to, offer: connection.localDescription });
    },
    [getPeer],
  );

  const connect = useCallback(
    async (partyId: string, summary: PartySummary) => {
      setError('');
      try {
        await ensureLocalStream();
      } catch {
        setError('Camera or microphone unavailable. You can still use party chat.');
      }

      const token = await getFirebaseAuth().currentUser?.getIdToken();
      if (!token) {
        setError('Please sign in before joining a party');
        return;
      }

      const socket = io(SOCKET_URL, { auth: { token }, transports: ['websocket'] });
      socketRef.current = socket;

      socket.on('connect', () => {
        socket.emit('party:join', { partyId }, (ack: { ok: boolean; error?: string; you?: string }) => {
          if (!ack.ok) {
            setError(ack.error || 'Could not join the party');
            socket.disconnect();
            return;
          }
          mySocketIdRef.current = ack.you || socket.id || '';
          setParty(summary);
        });
      });

      socket.on('party:participants', (list: Participant[]) => {
        setParticipants(list);
        const me = mySocketIdRef.current || socket.id || '';
        list.forEach((participant) => {
          if (participant.socketId !== me && participant.socketId < me) void createOffer(participant.socketId);
        });
      });

      socket.on('party:participant-left', ({ socketId }: { socketId: string }) => {
        setRemoteStreams((current) => {
          const next = { ...current };
          delete next[socketId];
          return next;
        });
        peersRef.current[socketId]?.close();
        delete peersRef.current[socketId];
      });

      socket.on('webrtc:offer', async ({ from, offer }: { from: string; offer: RTCSessionDescriptionInit }) => {
        const connection = getPeer(from);
        await connection.setRemoteDescription(offer);
        await flushIce(from, connection);
        const answer = await connection.createAnswer();
        await connection.setLocalDescription(answer);
        socket.emit('webrtc:answer', { to: from, answer: connection.localDescription });
      });

      socket.on('webrtc:answer', async ({ from, answer }: { from: string; answer: RTCSessionDescriptionInit }) => {
        const connection = peersRef.current[from] || getPeer(from);
        await connection.setRemoteDescription(answer);
        await flushIce(from, connection);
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
      socket.on('party:chat-error', ({ error: chatError }: { error: string }) => setError(chatError));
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
      socket.on('connect_error', () => setError('Could not connect to the party server'));
    },
    [createOffer, ensureLocalStream, flushIce, getPeer],
  );

  async function createParty() {
    setError('');
    try {
      const data = await api<{ party: PartySummary }>('/parties', {
        method: 'POST',
        body: { videoId, title: videoTitle, recordingEnabled: true },
      });
      await connect(data.party.id, data.party);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not create party');
    }
  }

  async function joinParty(event: FormEvent) {
    event.preventDefault();
    setError('');
    try {
      const data = await api<{ party: PartySummary }>(`/parties/${inviteCode.trim().toUpperCase()}`);
      await connect(data.party.id, data.party);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not join party');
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

  async function toggleScreenShare() {
    const socket = socketRef.current;
    if (!socket) return;

    if (screenSharing) {
      const displayTrack = localStreamRef.current?.getVideoTracks()[0];
      displayTrack?.stop();
      if (cameraTrackRef.current) {
        localStreamRef.current?.removeTrack(displayTrack as MediaStreamTrack);
        localStreamRef.current?.addTrack(cameraTrackRef.current);
        Object.values(peersRef.current).forEach((connection) => {
          const sender = connection.getSenders().find((item) => item.track?.kind === 'video');
          sender?.replaceTrack(cameraTrackRef.current);
        });
      }
      setScreenSharing(false);
      socket.emit('party:media-state', { screenSharing: false });
      return;
    }

    try {
      const display = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const displayTrack = display.getVideoTracks()[0];
      cameraTrackRef.current = localStreamRef.current?.getVideoTracks()[0] || null;
      if (localStreamRef.current && cameraTrackRef.current) {
        localStreamRef.current.removeTrack(cameraTrackRef.current);
        localStreamRef.current.addTrack(displayTrack);
      }
      Object.values(peersRef.current).forEach((connection) => {
        const sender = connection.getSenders().find((item) => item.track?.kind === 'video');
        sender?.replaceTrack(displayTrack);
      });
      displayTrack.onended = () => {
        if (screenSharing) void toggleScreenShare();
      };
      setScreenSharing(true);
      socket.emit('party:media-state', { screenSharing: true });
    } catch {
      setError('Screen sharing was cancelled or is unavailable');
    }
  }

  function toggleRecording() {
    if (!localStreamRef.current) return;
    const socket = socketRef.current;

    if (recording && recorderRef.current) {
      recorderRef.current.stop();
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
        const blob = new Blob(chunks, { type: recorder.mimeType || 'video/webm' });
        setRecordingUrl(URL.createObjectURL(blob));
      };
      recorder.start();
      recorderRef.current = recorder;
      setRecording(true);
      socket?.emit('party:recording', { enabled: true });
    } catch {
      setError('Recording is not supported in this browser');
    }
  }

  function leaveParty() {
    socketRef.current?.emit('party:leave');
    socketRef.current?.disconnect();
    socketRef.current = null;
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    Object.values(peersRef.current).forEach((connection) => connection.close());
    peersRef.current = {};
    setRemoteStreams({});
    setParticipants([]);
    setParty(null);
    setMessages([]);
    setScreenSharing(false);
  }

  useEffect(() => {
    return () => {
      socketRef.current?.disconnect();
      localStreamRef.current?.getTracks().forEach((track) => track.stop());
      Object.values(peersRef.current).forEach((connection) => connection.close());
    };
  }, []);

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
            <button className="btn secondary">Join with code</button>
          </form>
        </div>
      ) : (
        <>
          <div className="party-meta">
            <span>Invite code: <strong>{party.inviteCode}</strong></span>
            <button
              className="btn ghost small"
              onClick={() => navigator.clipboard?.writeText(party.inviteCode)}
            >
              Copy code
            </button>
          </div>

          <div className="video-grid">
            <div className="video-tile">
              <video autoPlay playsInline muted ref={(element) => {
                if (element && localStreamRef.current) element.srcObject = localStreamRef.current;
              }} />
              <span className="tile-label">You {muted ? '🔇' : ''}{cameraOff ? '📷 off' : ''}</span>
            </div>
            {remoteParticipants.map((participant) => (
              <div className="video-tile" key={participant.socketId}>
                <video autoPlay playsInline ref={(element) => {
                  const stream = remoteStreams[participant.socketId];
                  if (element && stream) element.srcObject = stream;
                }} />
                <span className="tile-label">
                  {participant.username} {participant.muted ? '🔇' : ''}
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
            <button className={screenSharing ? 'control active' : 'control'} onClick={toggleScreenShare}>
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
                <button className="btn primary">Send</button>
              </form>
            </div>
          </div>
        </>
      )}

      {error ? <p className="form-error">{error}</p> : null}
      <p className="fine-print">
        Peer-to-peer WebRTC is designed for small groups. Add an SFU and TURN server for larger parties.
      </p>
    </section>
  );
}
