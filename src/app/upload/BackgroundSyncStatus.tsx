'use client';

import { useRouter } from 'next/navigation';
import { usePolling } from '@/lib/use-polling';

export function BackgroundSyncStatus() {
  const router = useRouter();
  usePolling(true, async () => {
    if (!document.hidden) router.refresh();
    return 10000;
  });
  return <p className="border-y border-border py-3 text-sm text-muted-foreground">
    Approved sets sync in the background during live rounds. You can close this page.
  </p>;
}
