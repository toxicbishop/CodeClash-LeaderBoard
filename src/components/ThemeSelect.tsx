'use client';

import { useSyncExternalStore } from 'react';
import { Moon, Sun } from 'lucide-react';
import { themeStorageKey } from '@/lib/theme';

function subscribe(notify: () => void) {
  const observer = new MutationObserver(notify);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
}

function setTheme(theme: string) {
  if (theme === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
  try {
    if (theme === 'system') localStorage.removeItem(themeStorageKey);
    else localStorage.setItem(themeStorageKey, theme);
  } catch { /* Keep the choice for this page when storage is unavailable. */ }
}

export function ThemeSelect({ compact = false }: { compact?: boolean }) {
  const theme = useSyncExternalStore(subscribe, () => document.documentElement.dataset.theme ?? 'system', () => 'system');
  const Icon = theme === 'light' ? Sun : Moon;
  return (
    <label className={compact
      ? 'relative inline-flex size-9 shrink-0 items-center justify-center hover:bg-(--tint) focus-within:outline-2 focus-within:outline-(--main)'
      : 'inline-flex shrink-0 items-center gap-2 text-xs font-medium'}>
      <span className={compact ? 'sr-only' : 'sr-only sm:not-sr-only'}>Theme</span>
      {compact && <Icon size={18} aria-hidden="true" />}
      <select value={theme} onChange={event => setTheme(event.target.value)}
        className={compact
          ? 'absolute inset-0 size-full cursor-pointer opacity-0'
          : 'rounded-md border border-input bg-card px-2 py-1.5 text-foreground'}>
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  );
}
