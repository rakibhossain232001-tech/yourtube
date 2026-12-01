'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useAuth } from './AuthProvider';
import type { ThemeName, User } from '@/lib/types';

interface ThemeContextValue {
  theme: ThemeName;
  setTheme: (theme: ThemeName) => Promise<void>;
  toggleTheme: () => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);
const LOCAL_THEME_KEY = 'yourtube_theme';

function applyTheme(theme: ThemeName) {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}

function readStoredTheme(): ThemeName | null {
  try {
    return window.localStorage.getItem(LOCAL_THEME_KEY) === 'light' ? 'light' : null;
  } catch {
    return null;
  }
}

function saveStoredTheme(theme: ThemeName) {
  try {
    window.localStorage.setItem(LOCAL_THEME_KEY, theme);
  } catch {
    // Local storage can be unavailable in private browsing; in-memory state still works.
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { profile, apiRequest, setProfile } = useAuth();
  const [theme, setLocalTheme] = useState<ThemeName>('dark');
  const themeRequestRef = useRef(0);

  useEffect(() => {
    const next = profile?.theme || readStoredTheme() || 'dark';
    setLocalTheme(next);
    applyTheme(next);
  }, [profile?.theme]);

  const setTheme = useCallback(
    async (next: ThemeName) => {
      const requestId = ++themeRequestRef.current;
      setLocalTheme(next);
      applyTheme(next);
      saveStoredTheme(next);

      if (profile) {
        try {
          const data = await apiRequest<{ user: User }>('/users/theme', {
            method: 'PATCH',
            body: { theme: next, mode: 'manual' },
          });
          if (requestId === themeRequestRef.current) setProfile(data.user);
        } catch {
          // Keep the local choice even if the server is temporarily unavailable.
        }
      }
    },
    [apiRequest, profile, setProfile],
  );

  const toggleTheme = useCallback(() => {
    return setTheme(theme === 'dark' ? 'light' : 'dark');
  }, [setTheme, theme]);

  const value = useMemo(() => ({ theme, setTheme, toggleTheme }), [theme, setTheme, toggleTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme must be used inside ThemeProvider');
  return context;
}
