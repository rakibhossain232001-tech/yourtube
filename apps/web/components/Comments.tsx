'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { apiFetch, optionalAuthedFetch } from '@/lib/api';
import { useApi, useAuth } from './AuthProvider';
import { useToast } from './ToastProvider';
import { formatRelativeTime } from '@/lib/plans';
import type { CommentItem } from '@/lib/types';

const LANGUAGES = [
  ['en', 'English'], ['hi', 'हिन्दी'], ['bn', 'বাংলা'], ['mr', 'मराठी'],
  ['ta', 'தமிழ்'], ['te', 'తెలుగు'], ['fr', 'Français'], ['de', 'Deutsch'],
  ['es', 'Español'], ['ja', '日本語'], ['ko', '한국어'], ['ar', 'العربية'],
];

interface ReactionResponse {
  likes: number;
  dislikes: number;
  liked: boolean;
  disliked: boolean;
}

export function Comments({ videoId }: { videoId: string }) {
  const api = useApi();
  const toast = useToast();
  const { profile, firebaseUser } = useAuth();
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [translationEnabled, setTranslationEnabled] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [preferredLanguage, setPreferredLanguage] = useState('en');
  const [text, setText] = useState('');
  const [language, setLanguage] = useState('en');
  const [locationVisibility, setLocationVisibility] = useState<'off' | 'region' | 'city'>('off');
  const [busy, setBusy] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const load = useCallback(
    async (nextPage: number, replace: boolean) => {
      try {
        const data = await optionalAuthedFetch<{ comments: CommentItem[] }>(
          `/videos/${videoId}/comments?page=${nextPage}&limit=20&lang=${preferredLanguage}`,
        );
        setComments((current) => (replace ? data.comments : [...current, ...data.comments]));
        setHasMore(data.comments.length === 20);
      } catch (reason) {
        toast.error(reason instanceof Error ? reason.message : 'Could not load comments');
      }
    },
    [firebaseUser?.uid, preferredLanguage, videoId, toast],
  );

  useEffect(() => {
    setPage(1);
    void load(1, true);
  }, [load]);

  useEffect(() => {
    apiFetch<{ enabled: boolean }>('/translation-config')
      .then((config) => setTranslationEnabled(config.enabled))
      .catch(() => setTranslationEnabled(false));
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!text.trim()) return;
    if (!profile) {
      toast.info('Please sign in to comment.');
      return;
    }
    setBusy(true);
    try {
      const data = await api<{ comment: CommentItem }>(`/videos/${videoId}/comments`, {
        method: 'POST',
        body: { text, language, locationVisibility },
      });
      setComments((current) => [data.comment, ...current]);
      setText('');
      toast.success('Comment posted');
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Could not post comment');
    } finally {
      setBusy(false);
    }
  }

  async function react(id: string, type: 'like' | 'dislike') {
    if (!profile) {
      toast.info('Please sign in to react to comments.');
      return;
    }
    try {
      const data = await api<ReactionResponse>(`/comments/${id}/${type}`, { method: 'POST' });
      setComments((current) =>
        current.map((comment) => (comment.id === id ? { ...comment, ...data } : comment)),
      );
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Could not update reaction');
    }
  }

  async function report(comment: CommentItem) {
    if (!profile) {
      toast.info('Please sign in to report comments.');
      return;
    }
    const reason = window.prompt(
      'Why are you reporting this comment? (abusive / spam / misinformation / harassment / other)',
      'spam',
    );
    if (!reason) return;
    const allowed = ['abusive', 'spam', 'misinformation', 'harassment', 'other'];
    const cleaned = reason.trim().toLowerCase();
    const normalized = allowed.includes(cleaned) ? cleaned : 'other';
    try {
      await api(`/comments/${comment.id}/report`, {
        method: 'POST',
        body: { reason: normalized },
      });
      setComments((current) =>
        current.map((item) =>
          item.id === comment.id ? { ...item, reported: true, status: 'flagged' } : item,
        ),
      );
      toast.success('Report submitted for moderation');
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not report comment');
    }
  }

  return (
    <section className="comments-section">
      <div className="section-heading">
        <h2>Comments</h2>
        {translationEnabled ? (
          <label className="translate-select">
            Translate to{' '}
            <select value={preferredLanguage} onChange={(event) => setPreferredLanguage(event.target.value)}>
              {LANGUAGES.map(([code, label]) => (
                <option key={code} value={code}>{label}</option>
              ))}
            </select>
          </label>
        ) : (
          <span className="fine-print">Translation is not configured on this server.</span>
        )}
      </div>

      <form className="comment-form" onSubmit={submit}>
        <div className="avatar">{profile?.displayName?.slice(0, 1).toUpperCase() || '🙂'}</div>
        <div className="comment-form-body">
          <textarea
            className="input"
            rows={3}
            placeholder={profile ? 'Add a comment in any language…' : 'Sign in to add a comment…'}
            value={text}
            maxLength={2000}
            onChange={(event) => setText(event.target.value)}
            disabled={!profile}
          />
          <div className="row wrap gap">
            <select value={language} onChange={(event) => setLanguage(event.target.value)} aria-label="Comment language" disabled={!profile}>
              {LANGUAGES.map(([code, label]) => (
                <option key={code} value={code}>{label}</option>
              ))}
            </select>
            <select
              value={locationVisibility}
              onChange={(event) => setLocationVisibility(event.target.value as typeof locationVisibility)}
              aria-label="Location visibility"
              disabled={!profile}
            >
              <option value="off">Hide my location</option>
              <option value="region">Show region only</option>
              <option value="city">Show city (opt-in)</option>
            </select>
            <button className="btn primary" disabled={busy || !text.trim() || !profile}>Post comment</button>
          </div>
        </div>
      </form>

      <div className="comment-list">
        {comments.length === 0 ? <p className="muted">Be the first to comment.</p> : null}
        {comments.map((comment) => (
          <article key={comment.id} className="comment-item">
            <div className="avatar">{comment.author.username.slice(0, 1).toUpperCase()}</div>
            <div className="comment-body">
              <div className="comment-meta">
                <strong>{comment.author.username}</strong>
                <span suppressHydrationWarning>{formatRelativeTime(comment.createdAt)}</span>
                {comment.location ? <span className="location-chip">📍 {comment.location}</span> : null}
                {comment.status === 'flagged' ? <span className="badge warning">Under review</span> : null}
              </div>
              <p>{comment.translatedText || comment.text}</p>
              {comment.translatedText ? (
                <p className="fine-print">Translated from {comment.language}</p>
              ) : null}
              {comment.translationUnavailable ? (
                <p className="fine-print">Translation is unavailable right now; showing the original.</p>
              ) : null}
              <div className="comment-actions">
                <button
                  className={comment.liked ? 'active' : ''}
                  aria-label={comment.liked ? `Unlike comment (${comment.likes})` : `Like comment (${comment.likes})`}
                  aria-pressed={comment.liked}
                  onClick={() => react(comment.id, 'like')}
                >
                  👍 {comment.likes}
                </button>
                <button
                  className={comment.disliked ? 'active' : ''}
                  aria-label={comment.disliked ? `Remove dislike (${comment.dislikes})` : `Dislike comment (${comment.dislikes})`}
                  aria-pressed={comment.disliked}
                  onClick={() => react(comment.id, 'dislike')}
                >
                  👎 {comment.dislikes}
                </button>
                <button disabled={comment.reported} onClick={() => report(comment)}>
                  {comment.reported ? 'Reported' : 'Report'}
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>

      {hasMore ? (
        <button
          className="btn ghost"
          disabled={loadingMore}
          onClick={async () => {
            if (loadingMore) return;
            const next = page + 1;
            setLoadingMore(true);
            setPage(next);
            try {
              await load(next, false);
            } finally {
              setLoadingMore(false);
            }
          }}
        >
          {loadingMore ? 'Loading…' : 'Load more comments'}
        </button>
      ) : null}
    </section>
  );
}
