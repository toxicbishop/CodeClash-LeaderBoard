'use client';

import { useEffect, useEffectEvent, useState } from 'react';

export const POLL_INTERVAL_MS = 5_000;
export const RETRY_INTERVAL_MS = 10_000;
export const SYNC_INTERVAL_MS = 30_000;
type Poll = (signal: AbortSignal) => Promise<number | void>;

export function createPollScheduler() {
  // Server actions cannot be aborted. A resumed loop waits for the old action to settle.
  let pending = Promise.resolve();

  return function start(poll: Poll, initialDelay: number, interval = POLL_INTERVAL_MS) {
    const controller = new AbortController();
    const { signal } = controller;
    let timer: ReturnType<typeof setTimeout>;

    function schedule(delay: number) {
      timer = setTimeout(() => {
        pending = pending.then(async () => {
          if (signal.aborted) return;
          let nextDelay = interval;
          try {
            nextDelay = (await poll(signal)) ?? interval;
          } catch {
            nextDelay = Math.max(interval, RETRY_INTERVAL_MS);
          }
          if (!signal.aborted) schedule(nextDelay);
        });
      }, delay);
    }

    schedule(initialDelay);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  };
}

export function usePolling(enabled: boolean, poll: Poll, initialDelay = POLL_INTERVAL_MS, interval = POLL_INTERVAL_MS) {
  const [start] = useState(createPollScheduler);
  const run = useEffectEvent(poll);
  useEffect(() => {
    if (enabled) return start((signal) => run(signal), initialDelay, interval);
  }, [enabled, initialDelay, interval, start]);
}
