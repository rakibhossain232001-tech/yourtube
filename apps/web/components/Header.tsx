'use client';

import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useAuth } from './AuthProvider';
import { useTheme } from './ThemeProvider';

export function Header() {
  const { profile, firebaseUser, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [q, setQ] = useState('');

  useEffect(() => {
    setQ(searchParams.get('q') || '');
  }, [searchParams]);

  function onSearch(e: React.FormEvent) {
    e.preventDefault();
    const term = q.trim();
    router.push(term ? `/?q=${encodeURIComponent(term)}` : '/');
  }

  return (
    <header className="app-header yt-header">
      <div className="header-inner yt-header-inner">
        <div className="yt-left">
          <Link href="/" className="brand" aria-label="YourTube home">
            <span className="brand-mark">▶</span>
            <span className="brand-text">YourTube</span>
          </Link>
        </div>

        <form className="yt-search" onSubmit={onSearch} role="search">
          <input
            className="input yt-search-input"
            placeholder="Search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search"
          />
          <button className="yt-search-btn" type="submit" aria-label="Search">⌕</button>
        </form>

        <div className="header-actions yt-actions">
          <Link className="icon-btn" href="/upload" title="Create" aria-label="Upload video">＋</Link>
          <button className="icon-btn" onClick={toggleTheme} title="Toggle theme" aria-label="Toggle theme">
            {theme === 'dark' ? '☀️' : '🌙'}
          </button>
          {firebaseUser ? (
            <>
              <Link className="plan-pill" href="/plans">{profile?.plan || 'free'}</Link>
              <Link className="avatar tiny yt-user" href="/profile" title={profile?.displayName || 'Profile'}>
                {profile?.displayName?.slice(0, 1).toUpperCase() || 'U'}
              </Link>
              <button className="btn ghost small" onClick={logout}>Sign out</button>
            </>
          ) : (
            <Link className="btn primary small" href="/login">Sign in</Link>
          )}
        </div>
      </div>
      <nav className="yt-subnav" aria-label="Main navigation">
        <Link href="/" className={pathname === '/' ? 'active' : ''}>Home</Link>
        <Link href="/upload" className={pathname === '/upload' ? 'active' : ''}>Upload</Link>
        <Link href="/party" className={pathname.startsWith('/party') ? 'active' : ''}>🎬 Watch party</Link>
        {firebaseUser ? <Link href="/profile?tab=history" className={pathname === '/profile' ? 'active' : ''}>You</Link> : null}
        <Link href="/plans" className={pathname === '/plans' ? 'active' : ''}>Plans</Link>
      </nav>
    </header>
  );
}
