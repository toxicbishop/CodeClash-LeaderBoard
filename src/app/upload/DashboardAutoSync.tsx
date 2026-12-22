'use client';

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
    <div className="border-y border-border py-3 space-y-2.5">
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
            <p className="font-semibold text-zinc-900 dark:text-zinc-100">
              {isPaused
                ? 'Dashboard Auto-Sync paused'
                : approvedSets.length > 0
                ? isSyncing
                  ? `Syncing ${approvedSets.length} live ${approvedSets.length === 1 ? 'set' : 'sets'} with HackerRank...`
                  : `Dashboard Auto-Sync active — syncing ${approvedSets.length} approved ${approvedSets.length === 1 ? 'set' : 'sets'} every 30s`
                : `Waiting for Super Admin approval on ${pendingSets.length} ${pendingSets.length === 1 ? 'set' : 'sets'}`}
            </p>
            <p className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 mt-0.5">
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
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer shrink-0 ${
            isPaused
              ? 'bg-indigo-600 hover:bg-indigo-500 border-indigo-500 text-white'
              : 'bg-white dark:bg-zinc-900 border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
          }`}
        >
          {isPaused ? 'Resume Auto-Sync' : 'Pause Auto-Sync'}
        </button>
      </div>

      {errorEntries.length > 0 && (
        <div className="space-y-1.5 pt-2 border-t border-border">
          {errorEntries.map((set) => (
            <div
              key={set.set_id}
              className="text-[11px] text-red-600 dark:text-red-400 border-l-2 border-red-500 pl-3 py-1"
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
