'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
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
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const { profile, apiRequest, setProfile } = useAuth();
  const [theme, setLocalTheme] = useState<ThemeName>('dark');

  useEffect(() => {
    const stored = window.localStorage.getItem(LOCAL_THEME_KEY) as ThemeName | null;
    const next = profile?.theme || (stored === 'light' ? 'light' : 'dark');
    setLocalTheme(next);
    applyTheme(next);
  }, [profile?.theme]);

  const setTheme = useCallback(
    async (next: ThemeName) => {
      setLocalTheme(next);
      applyTheme(next);
      window.localStorage.setItem(LOCAL_THEME_KEY, next);

      if (profile) {
        try {
          const data = await apiRequest<{ user: User }>('/users/theme', {
            method: 'PATCH',
            body: { theme: next, mode: 'manual' },
          });
          setProfile(data.user);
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
