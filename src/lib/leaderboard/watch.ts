import { createClient } from '@/lib/supabase/client';

const FALLBACK_MS = 30_000;
const SAFETY_CHECK_MS = 120_000;
const MIN_REFRESH_MS = 5_000;

export function watchStandings(competitionId: string | undefined, refresh: (signal: AbortSignal) => Promise<void>) {
  const controller = new AbortController();
  const { signal } = controller;
  let connected = false;
  let running = false;
  let pending = false;
  let nextAllowed = 0;
  let timer: ReturnType<typeof setTimeout>;
  let unsubscribe: (() => void) | undefined;

  // Broadcasts are untrusted hints. Coalesce bursts and never apply payload data.
  function schedule() {
    clearTimeout(timer);
    if (signal.aborted || running || document.hidden) return;
    const delay = pending ? Math.max(0, nextAllowed - Date.now())
      : connected ? SAFETY_CHECK_MS : FALLBACK_MS;
    timer = setTimeout(check, delay);
  }

  function changed() {
    pending = true;
    schedule();
  }

  async function check() {
    if (signal.aborted || document.hidden) return;
    running = true;
    pending = false;
    nextAllowed = Date.now() + MIN_REFRESH_MS;
    try {
      await refresh(signal);
    } catch {
      // Waiting screens have no error UI. Retry on the next check.
    } finally {
      running = false;
      schedule();
    }
  }

  function visibilityChanged() {
    if (document.hidden) {
      clearTimeout(timer);
      unsubscribe?.();
      unsubscribe = undefined;
      connected = false;
    } else {
      connect();
      changed();
    }
  }

  function connect() {
    if (!competitionId || document.hidden || unsubscribe) return;
    try {
      const client = createClient();
      const channel = client.channel(`standings:${competitionId}`);
      let removed = false;
      unsubscribe = () => {
        removed = true;
        void client.removeChannel(channel);
      };
      channel.on('broadcast', { event: 'changed' }, changed).subscribe((status) => {
        if (removed) return;
        const subscribed = status === 'SUBSCRIBED';
        if (connected === subscribed) return;
        connected = subscribed;
        // Catch publications made between rendering and joining or while offline.
        if (connected) changed();
        else schedule();
      });
    } catch {
      // The timer also works on networks that block WebSockets.
      unsubscribe?.();
      unsubscribe = undefined;
    }
  }

  document.addEventListener('visibilitychange', visibilityChanged);
  schedule();
  connect();
  return () => {
    controller.abort();
    clearTimeout(timer);
    document.removeEventListener('visibilitychange', visibilityChanged);
    unsubscribe?.();
  };
}
