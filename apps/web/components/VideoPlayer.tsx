'use client';

import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import { FALLBACK_PLANS, formatDuration } from '@/lib/plans';
import type { PlayerSyncEvent, Video } from '@/lib/types';
import { useAuth } from './AuthProvider';

interface VideoPlayerProps {
  video: Video;
  nextVideo?: Video | null;
  onNext?: () => void;
  onSyncEvent?: (event: PlayerSyncEvent) => void;
  syncEvent?: PlayerSyncEvent | null;
}

export function VideoPlayer({
  video,
  nextVideo,
  onNext,
  onSyncEvent,
  syncEvent,
}: VideoPlayerProps) {
  const { profile } = useAuth();
  const mediaRef = useRef<HTMLVideoElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const applyingSyncRef = useRef(false);
  const syncSeqRef = useRef(0);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(video.durationSeconds || 0);
  const [volume, setVolume] = useState(0.8);
  const [muted, setMuted] = useState(false);
  const [buffering, setBuffering] = useState(Boolean(video.secureUrl));
  const [fullscreen, setFullscreen] = useState(false);
  const [limitReached, setLimitReached] = useState(false);

  const plan = FALLBACK_PLANS.find((item) => item.id === profile?.plan) || FALLBACK_PLANS[0];
  const maxSeconds = plan.maxWatchMinutes > 0 ? plan.maxWatchMinutes * 60 : Infinity;
  const hasSource = Boolean(video.secureUrl);

  useEffect(() => {
    const handleFullscreenChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  useEffect(() => {
    setCurrentTime(0);
    setDuration(video.durationSeconds || 0);
    setLimitReached(false);
    setBuffering(hasSource);
    setPlaying(false);
  }, [video.id, video.durationSeconds, hasSource]);

  useEffect(() => {
    setLimitReached(false);
  }, [profile?.plan]);

  useEffect(() => {
    const media = mediaRef.current;
    if (!media) return;
    media.volume = volume;
    media.muted = muted || volume === 0;
  }, [video.id, hasSource, volume, muted]);

  const emitSync = useCallback(
    (type: PlayerSyncEvent['type'], time: number) => {
      if (applyingSyncRef.current || !onSyncEvent) return;
      onSyncEvent({
        type,
        time: Math.max(0, Number.isFinite(time) ? time : 0),
        seq: ++syncSeqRef.current,
      });
    },
    [onSyncEvent],
  );

  useEffect(() => {
    if (!syncEvent || !hasSource) return;
    const media = mediaRef.current;
    if (!media) return;

    applyingSyncRef.current = true;
    const finish = () => {
      applyingSyncRef.current = false;
    };
    const boundedTime = Math.min(
      Math.max(0, syncEvent.time || 0),
      Number.isFinite(media.duration) && media.duration > 0 ? media.duration : duration || 0,
    );

    if (syncEvent.type === 'seek') {
      media.currentTime = boundedTime;
      setCurrentTime(boundedTime);
      finish();
      return;
    }
    if (syncEvent.type === 'pause') {
      media.pause();
      setPlaying(false);
      finish();
      return;
    }
    void media.play().then(() => setPlaying(true)).catch(() => setPlaying(false)).finally(finish);
  }, [syncEvent?.seq, syncEvent?.type, syncEvent?.time, hasSource, duration]); // eslint-disable-line react-hooks/exhaustive-deps

  function togglePlay() {
    const media = mediaRef.current;
    if (!media) return;
    if (media.paused) {
      if (limitReached) return;
      void media.play()
        .then(() => emitSync('play', media.currentTime))
        .catch(() => setPlaying(false));
    } else {
      media.pause();
      emitSync('pause', media.currentTime);
    }
  }

  function seekBy(seconds: number) {
    const media = mediaRef.current;
    if (!media) return;
    const upper = Number.isFinite(media.duration) && media.duration > 0 ? media.duration : duration || 0;
    const next = Math.min(Math.max(media.currentTime + seconds, 0), upper);
    media.currentTime = next;
    setCurrentTime(next);
    emitSync('seek', next);
  }

  function handleDoubleClick(event: MouseEvent<HTMLDivElement>) {
    const rect = surfaceRef.current?.getBoundingClientRect();
    if (!rect) return;
    if (event.clientX - rect.left < rect.width / 2) seekBy(-10);
    else seekBy(10);
  }

  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await surfaceRef.current?.requestFullscreen();
    } catch {
      // Fullscreen is unsupported or blocked in some embedded browsers.
    }
  }

  return (
    <section className="player-card">
      <div ref={surfaceRef} className="player-surface" onDoubleClick={handleDoubleClick}>
        {hasSource ? (
          <video
            ref={mediaRef}
            src={video.secureUrl}
            poster={video.thumbnailUrl || undefined}
            playsInline
            preload="metadata"
            onClick={togglePlay}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onWaiting={() => setBuffering(true)}
            onPlaying={() => setBuffering(false)}
            onCanPlay={() => setBuffering(false)}
            onLoadedMetadata={(event) => setDuration(event.currentTarget.duration || video.durationSeconds)}
            onDurationChange={(event) => setDuration(event.currentTarget.duration || video.durationSeconds)}
            onTimeUpdate={(event) => {
              const time = event.currentTarget.currentTime;
              setCurrentTime(time);
              if (time >= maxSeconds && !limitReached) {
                event.currentTarget.pause();
                setLimitReached(true);
              }
            }}
            onEnded={() => setPlaying(false)}
            muted={muted || volume === 0}
          />
        ) : (
          <div className="locked-player-placeholder">
            {video.thumbnailUrl ? <img src={video.thumbnailUrl} alt={video.title} /> : null}
          </div>
        )}

        {hasSource && buffering ? <div className="player-spinner" aria-label="Loading video" /> : null}
        {hasSource && !playing && !buffering ? (
          <button className="player-big-play" onClick={togglePlay} aria-label="Play video">
            ▶
          </button>
        ) : null}

        {hasSource ? (
          <div className="player-controls">
            <input
              className="progress"
              type="range"
              min={0}
              max={duration || 0}
              step={0.1}
              value={Math.min(currentTime, duration || 0)}
              onChange={(event) => {
                const value = Number(event.target.value);
                if (mediaRef.current) mediaRef.current.currentTime = value;
                setCurrentTime(value);
                emitSync('seek', value);
              }}
              aria-label="Seek"
            />
            <div className="control-row">
              <button onClick={togglePlay} aria-label={playing ? 'Pause' : 'Play'}>
                {playing ? '❚❚' : '▶'}
              </button>
              <button onClick={() => seekBy(-10)} aria-label="Rewind 10 seconds">↺10</button>
              <button onClick={() => seekBy(10)} aria-label="Skip forward 10 seconds">10↻</button>

              <span className="time-label">
                {formatDuration(currentTime)} / {formatDuration(duration)}
              </span>

              <div className="volume-control">
                <button
                  onClick={() => {
                    if (muted) {
                      if (volume === 0) setVolume(0.8);
                      setMuted(false);
                    } else {
                      setMuted(true);
                    }
                  }}
                  aria-label={muted || volume === 0 ? 'Unmute' : 'Mute'}
                >
                  {muted || volume === 0 ? '🔇' : '🔊'}
                </button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={muted ? 0 : volume}
                  onChange={(event) => {
                    const next = Number(event.target.value);
                    setVolume(next);
                    setMuted(next === 0);
                  }}
                  aria-label="Volume"
                />
              </div>

              <button onClick={() => void toggleFullscreen()} aria-label="Toggle fullscreen">
                {fullscreen ? '⤡' : '⛶'}
              </button>
              {nextVideo ? (
                <button className="next-btn" onClick={onNext} aria-label="Play next video">
                  Next ▶
                </button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      {hasSource && limitReached ? (
        <div className="notice">
          Your {plan.name} plan allows {plan.maxWatchMinutes} minutes per video.{' '}
          <a href="/plans">Upgrade to keep watching.</a>
        </div>
      ) : null}
      <p className="fine-print">
        Tip: double-tap the left side to rewind 10s and the right side to skip forward 10s.
      </p>
    </section>
  );
}
