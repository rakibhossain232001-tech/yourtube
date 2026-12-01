'use client';

import { useEffect, useRef, useState, type MouseEvent } from 'react';
import { FALLBACK_PLANS, formatDuration } from '@/lib/plans';
import type { Video } from '@/lib/types';
import { useAuth } from './AuthProvider';

interface VideoPlayerProps {
  video: Video;
  nextVideo?: Video | null;
  onNext?: () => void;
}

export function VideoPlayer({ video, nextVideo, onNext }: VideoPlayerProps) {
  const { profile } = useAuth();
  const mediaRef = useRef<HTMLVideoElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(video.durationSeconds || 0);
  const [volume, setVolume] = useState(0.8);
  const [muted, setMuted] = useState(false);
  const [buffering, setBuffering] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const [limitReached, setLimitReached] = useState(false);

  const plan = FALLBACK_PLANS.find((item) => item.id === profile?.plan) || FALLBACK_PLANS[0];
  const maxSeconds = plan.maxWatchMinutes > 0 ? plan.maxWatchMinutes * 60 : Infinity;

  useEffect(() => {
    const handleFullscreenChange = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  useEffect(() => {
    setCurrentTime(0);
    setDuration(video.durationSeconds || 0);
    setLimitReached(false);
    setBuffering(true);
  }, [video.id, video.durationSeconds]);

  function togglePlay() {
    const media = mediaRef.current;
    if (!media) return;
    if (media.paused) {
      if (limitReached) return;
      void media.play().catch(() => setPlaying(false));
    } else {
      media.pause();
    }
  }

  function seekBy(seconds: number) {
    const media = mediaRef.current;
    if (!media) return;
    media.currentTime = Math.min(Math.max(media.currentTime + seconds, 0), duration || 0);
  }

  function handleDoubleClick(event: MouseEvent<HTMLDivElement>) {
    const rect = surfaceRef.current?.getBoundingClientRect();
    if (!rect) return;
    if (event.clientX - rect.left < rect.width / 2) seekBy(-10);
    else seekBy(10);
  }

  async function toggleFullscreen() {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await surfaceRef.current?.requestFullscreen();
  }

  const progress = duration > 0 ? (currentTime / duration) * 100 : 0;

  return (
    <section className="player-card">
      <div ref={surfaceRef} className="player-surface" onDoubleClick={handleDoubleClick}>
        {video.secureUrl ? (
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
            muted={muted}
          />
        ) : (
          <div className="locked-player-placeholder">
            {video.thumbnailUrl ? <img src={video.thumbnailUrl} alt={video.title} /> : null}
          </div>
        )}

        {buffering ? <div className="player-spinner" aria-label="Loading video" /> : null}
        {!playing && !buffering ? (
          <button className="player-big-play" onClick={togglePlay} aria-label="Play video">
            ▶
          </button>
        ) : null}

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
              <button onClick={() => setMuted((value) => !value)} aria-label="Mute or unmute">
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
                  if (mediaRef.current) {
                    mediaRef.current.volume = next;
                    mediaRef.current.muted = next === 0;
                  }
                }}
                aria-label="Volume"
              />
            </div>

            <button onClick={toggleFullscreen} aria-label="Toggle fullscreen">
              {fullscreen ? '⤡' : '⛶'}
            </button>
            {nextVideo ? (
              <button className="next-btn" onClick={onNext} aria-label="Play next video">
                Next ▶
              </button>
            ) : null}
          </div>
        </div>
      </div>

      {limitReached ? (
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
