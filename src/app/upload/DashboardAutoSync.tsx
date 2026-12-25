'use client';

import workspace from '@/components/workspace/Workspace.module.css';
import styles from './Lab.module.css';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  getContestSetSyncStatus,
  syncContestSetFromHackerRank,
} from '@/app/upload/actions';
import { SYNC_INTERVAL_MS, usePolling } from '@/lib/use-polling';
import type { AutoSyncStatus } from '@/types/database';

export interface DashboardSyncSetItem {
  set_id: string;
  round_number: number;
  set_name: string;
  lab_incharge_name: string | null;
  auto_sync_status: AutoSyncStatus;
  latest_upload_status: string | null;
}

export function DashboardAutoSync({ sets }: { sets: DashboardSyncSetItem[] }) {
  const router = useRouter();

  const approvedSets = sets.filter(
    (set) => set.auto_sync_status === 'APPROVED' && set.lab_incharge_name?.trim(),
  );
  const pendingSets = sets.filter(
    (set) => set.auto_sync_status === 'PENDING' && set.latest_upload_status !== null,
  );
  const hasWork = approvedSets.length > 0 || pendingSets.length > 0;
  const [isPaused, setIsPaused] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncCycles, setSyncCycles] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const retryAt = useRef(new Map<string, number>());

  usePolling(!isPaused && hasWork, async (signal) => {
    const nextErrors: Record<string, string> = {};
    let needsRefresh = false;
    function stopSync() {
      setIsPaused(true);
      router.refresh();
    }
    setIsSyncing(true);

    try {
      for (const set of approvedSets) {
        if (signal.aborted) return;
        if ((retryAt.current.get(set.set_id) ?? 0) > Date.now()) {
          nextErrors[set.set_id] = errors[set.set_id] ?? 'Waiting for HackerRank to allow another request.';
          continue;
        }
        retryAt.current.delete(set.set_id);
        try {
          const result = await syncContestSetFromHackerRank(set.set_id);
          if (result.syncEnded) return stopSync();
          if (result.retryAfterMs) retryAt.current.set(set.set_id, Date.now() + result.retryAfterMs);
          if (result.error) nextErrors[set.set_id] = result.error;
          if (result.autoSyncStatus && result.autoSyncStatus !== 'APPROVED') needsRefresh = true;
          if (result.success && !result.unchanged) needsRefresh = true;
        } catch (error) {
          nextErrors[set.set_id] = `Sync failed: ${String(error)}`;
        }
      }

      for (const set of pendingSets) {
        if (signal.aborted) return;
        try {
          const result = await getContestSetSyncStatus(set.set_id);
          if (result.syncEnded) return stopSync();
          if (result.error) nextErrors[set.set_id] = result.error;
          if (result.autoSyncStatus && result.autoSyncStatus !== 'PENDING') needsRefresh = true;
        } catch (error) {
          nextErrors[set.set_id] = `Approval check failed: ${String(error)}`;
        }
      }

      if (signal.aborted) return;
      setErrors(nextErrors);
      if (approvedSets.length > 0) {
        setSyncCycles((count) => count + 1);
        setLastSyncedAt(new Date().toLocaleTimeString());
      }
      if (needsRefresh) router.refresh();
    } finally {
      setIsSyncing(false);
    }
  }, 0, SYNC_INTERVAL_MS);

  if (!hasWork) return null;
  const errorEntries = sets.filter((set) => errors[set.set_id]);

  return (
    <div className={styles.notice + " " + styles.neutral}>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs">
          <span
            className={`size-2.5 rounded-full shrink-0 ${
              isPaused
                ? 'bg-zinc-400'
                : approvedSets.length > 0
                ? 'bg-emerald-500 animate-pulse'
                : 'bg-amber-500 animate-pulse'
            }`}
          />
          <div>
            <p className={workspace.panelTitle}>
              {isPaused
                ? 'Dashboard Auto-Sync paused'
                : approvedSets.length > 0
                ? isSyncing
                  ? `Syncing ${approvedSets.length} live ${approvedSets.length === 1 ? 'set' : 'sets'} with HackerRank...`
                  : `Dashboard Auto-Sync active — syncing ${approvedSets.length} approved ${approvedSets.length === 1 ? 'set' : 'sets'} every 30s`
                : `Waiting for Super Admin approval on ${pendingSets.length} ${pendingSets.length === 1 ? 'set' : 'sets'}`}
            </p>
            <p className={workspace.muted}>
              Cycles: {syncCycles}
              {lastSyncedAt ? ` · Last synced: ${lastSyncedAt}` : ''}
              {pendingSets.length > 0 && approvedSets.length > 0
                ? ` · Monitoring ${pendingSets.length} pending approval`
                : ''}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setIsPaused((p) => !p)}
          className={isPaused ? workspace.primary : workspace.button}
        >
          {isPaused ? 'Resume Auto-Sync' : 'Pause Auto-Sync'}
        </button>
      </div>

      {errorEntries.length > 0 && (
        <div className="space-y-1.5 pt-2 border-t border-border">
          {errorEntries.map((set) => (
            <div
              key={set.set_id}
              className={styles.notice + " " + styles.bad}
            >
              <span className="font-semibold">
                Round {set.round_number} · {set.set_name}:
              </span>{' '}
              {errors[set.set_id]}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
