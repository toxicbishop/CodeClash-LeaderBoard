'use client';

import workspace from '@/components/workspace/Workspace.module.css';
import styles from './Lab.module.css';

import { useRouter } from 'next/navigation';
import { SYNC_INTERVAL_MS, usePolling } from '@/lib/use-polling';

export function BackgroundSyncStatus() {
  const router = useRouter();
  usePolling(true, async () => {
    if (!document.hidden) router.refresh();
  }, SYNC_INTERVAL_MS, SYNC_INTERVAL_MS);
  return <p className={styles.notice + " " + styles.neutral}>
    When enabled, background sync checks approved sets every 30 seconds until midnight IST after the contest. You can close this page.
  </p>;
}
