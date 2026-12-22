'use client';

import { useRouter } from 'next/navigation';
import { SYNC_INTERVAL_MS, usePolling } from '@/lib/use-polling';

export function BackgroundSyncStatus() {
  const router = useRouter();
  usePolling(true, async () => {
    if (!document.hidden) router.refresh();
  }, SYNC_INTERVAL_MS, SYNC_INTERVAL_MS);
  return <p className="border-y border-border py-3 text-sm text-muted-foreground">
    When enabled, background sync checks approved sets every 30 seconds until midnight IST after the contest. You can close this page.
  </p>;
}
