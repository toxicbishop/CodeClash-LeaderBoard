'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  getContestSetSyncStatus,
  syncContestSetFromHackerRank,
} from '@/app/upload/actions';
import type { AutoSyncStatus } from '@/types/database';

export interface DashboardSyncSetItem {
  set_id: string;
  round_number: number;
  set_name: string;
  set_code: string;
  hackerrank_slug: string;
  lab_incharge_name: string | null;
  auto_sync_status: AutoSyncStatus;
  latest_upload_status: string | null;
}

interface SetSyncOutcome {
  status: 'updated' | 'unchanged' | 'error';
  recordsCount?: number;
  error?: string;
}

const DASHBOARD_SYNC_INTERVAL_MS = 5_000;
const DASHBOARD_ERROR_INTERVAL_MS = 10_000;

export function DashboardAutoSync({ sets }: { sets: DashboardSyncSetItem[] }) {
  const router = useRouter();

  const approvedSets = useMemo(
    () =>
      sets.filter(
        (s) => s.auto_sync_status === 'APPROVED' && Boolean(s.lab_incharge_name?.trim()),
      ),
    [sets],
  );

  const pendingSets = useMemo(
    () =>
      sets.filter(
        (s) => s.auto_sync_status === 'PENDING' && s.latest_upload_status !== null,
      ),
    [sets],
  );

  const [isPaused, setIsPaused] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncCycles, setSyncCycles] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [outcomes, setOutcomes] = useState<Record<string, SetSyncOutcome>>({});

  const approvedSetsRef = useRef(approvedSets);
  const pendingSetsRef = useRef(pendingSets);
  const isPausedRef = useRef(isPaused);
  const inFlightRef = useRef(false);
  const cycleIdRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const runLoopRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    approvedSetsRef.current = approvedSets;
  }, [approvedSets]);

  useEffect(() => {
    pendingSetsRef.current = pendingSets;
  }, [pendingSets]);

  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  const clearTimer = useCallback(() => {
    cycleIdRef.current += 1;
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const runCycle = useCallback(async () => {
    if (isPausedRef.current || inFlightRef.current) return;

    const currentApproved = approvedSetsRef.current;
    const currentPending = pendingSetsRef.current;
    if (currentApproved.length === 0 && currentPending.length === 0) return;

    const myCycle = cycleIdRef.current;
    inFlightRef.current = true;
    setIsSyncing(true);

    let needsRefresh = false;
    let hadError = false;
    const nextOutcomes: Record<string, SetSyncOutcome> = {};

    try {
      // Sync approved sets sequentially inside the cycle so concurrent snapshot versions don't collide
      for (const s of currentApproved) {
        if (isPausedRef.current || cycleIdRef.current !== myCycle) break;

        try {
          const res = await syncContestSetFromHackerRank(
            s.set_id,
            s.hackerrank_slug,
            undefined,
            s.lab_incharge_name ?? undefined,
          );

          if (res.rejected || res.autoSyncStatus === 'REJECTED') {
            needsRefresh = true;
            nextOutcomes[s.set_id] = {
              status: 'error',
              error: res.error ?? 'Cancelled by Super Admin.',
            };
          } else if (res.error) {
            hadError = true;
            nextOutcomes[s.set_id] = {
              status: 'error',
              error: res.error,
            };
          } else {
            nextOutcomes[s.set_id] = {
              status: res.unchanged ? 'unchanged' : 'updated',
              recordsCount: res.recordsCount,
            };
            if (!res.unchanged) {
              needsRefresh = true;
            }
          }
        } catch (err: unknown) {
          hadError = true;
          nextOutcomes[s.set_id] = {
            status: 'error',
            error: `Sync failed: ${String(err)}`,
          };
        }
      }

      // Check if any PENDING set has been approved or rejected by Super Admin
      for (const s of currentPending) {
        if (isPausedRef.current || cycleIdRef.current !== myCycle) break;
        try {
          const statusRes = await getContestSetSyncStatus(s.set_id);
          if (statusRes.autoSyncStatus === 'APPROVED' || statusRes.autoSyncStatus === 'REJECTED') {
            needsRefresh = true;
          }
        } catch {
          // Ignore transient status poll error
        }
      }
    } finally {
      inFlightRef.current = false;
      setIsSyncing(false);
    }

    if (cycleIdRef.current !== myCycle) return;

    if (Object.keys(nextOutcomes).length > 0) {
      setOutcomes((prev) => ({ ...prev, ...nextOutcomes }));
    }
    if (currentApproved.length > 0) {
      setSyncCycles((c) => c + 1);
      setLastSyncedAt(new Date().toLocaleTimeString());
    }
    if (needsRefresh) {
      router.refresh();
    }

    if (!isPausedRef.current && (approvedSetsRef.current.length > 0 || pendingSetsRef.current.length > 0)) {
      const delay = hadError ? DASHBOARD_ERROR_INTERVAL_MS : DASHBOARD_SYNC_INTERVAL_MS;
      timerRef.current = setTimeout(() => {
        void runLoopRef.current();
      }, delay);
    }
  }, [router]);

  useEffect(() => {
    runLoopRef.current = runCycle;
  }, [runCycle]);

  const hasWork = approvedSets.length > 0 || pendingSets.length > 0;

  useEffect(() => {
    if (!isPaused && hasWork) {
      timerRef.current = setTimeout(() => {
        void runCycle();
      }, 0);
    }
    return () => {
      clearTimer();
    };
  }, [clearTimer, hasWork, isPaused, runCycle]);

  if (!hasWork) {
    return null;
  }

  const errorEntries = approvedSets
    .map((s) => ({ set: s, outcome: outcomes[s.set_id] }))
    .filter((item) => item.outcome?.status === 'error');

  return (
    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/[0.06] dark:bg-emerald-950/20 p-4 shadow-sm space-y-3">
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
                  : `Dashboard Auto-Sync active — syncing ${approvedSets.length} approved ${approvedSets.length === 1 ? 'set' : 'sets'} every 5s`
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
        <div className="space-y-1.5 pt-2 border-t border-emerald-500/20">
          {errorEntries.map(({ set, outcome }) => (
            <div
              key={set.set_id}
              className="text-[11px] text-red-600 dark:text-red-400 bg-red-500/10 border border-red-500/20 rounded-md px-3 py-1.5"
            >
              <span className="font-semibold">
                Round {set.round_number} · {set.set_name}:
              </span>{' '}
              {outcome?.error}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
