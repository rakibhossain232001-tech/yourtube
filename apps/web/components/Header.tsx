'use client';

import Link from 'next/link';
import { useAuth } from './AuthProvider';
import { useTheme } from './ThemeProvider';

export function Header() {
  const { profile, logout, authError } = useAuth();
  const { theme, toggleTheme } = useTheme();

  return (
    <header className="app-header">
      <div className="header-inner">
        <Link href="/" className="brand" aria-label="YourTube home">
          <span className="brand-mark">▶</span>
          <span>YourTube</span>
        </Link>

        <nav className="main-nav" aria-label="Main navigation">
          <Link href="/">Videos</Link>
          <Link href="/plans">Plans</Link>
          <Link href="/profile">Profile</Link>
        </nav>

        <div className="header-actions">
          <button className="icon-btn" onClick={toggleTheme} title="Toggle theme" aria-label="Toggle theme">
            {theme === 'dark' ? '☀️' : '🌙'}
          </button>
          {profile ? (
            <>
              <span className="plan-pill">{profile.plan}</span>
              <button className="btn ghost small" onClick={logout}>Sign out</button>
            </>
          ) : (
            <Link className="btn primary small" href="/login">Sign in</Link>
          )}
        </div>
      </div>
      {authError ? <div className="header-error">{authError}</div> : null}
    </header>
  );
}
