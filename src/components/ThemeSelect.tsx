'use client';

import { useSyncExternalStore } from 'react';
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

export function ThemeSelect() {
  const theme = useSyncExternalStore(subscribe, () => document.documentElement.dataset.theme ?? 'system', () => 'system');
  return (
    <label className="inline-flex shrink-0 items-center gap-2 text-xs font-medium">
      <span className="sr-only sm:not-sr-only">Theme</span>
      <select value={theme} onChange={event => setTheme(event.target.value)}
        className="rounded-md border border-current/40 bg-white px-2 py-1.5 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100">
        <option value="system">System</option>
        <option value="light">Light</option>
        <option value="dark">Dark</option>
      </select>
    </label>
  );
}
