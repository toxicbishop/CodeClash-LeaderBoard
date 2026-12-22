'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  getContestSetSyncStatus,
  syncContestSetFromHackerRank,
} from '@/app/upload/actions';
import { SYNC_INTERVAL_MS, usePolling } from '@/lib/use-polling';
import type { AutoSyncStatus } from '@/types/database';

interface SyncSetClientProps {
  backgroundSync: boolean;
  setId: string;
  defaultSlug: string;
  defaultInchargeName: string;
  initialAutoSyncStatus: AutoSyncStatus;
  hasPendingUpload: boolean;
  initialRejectionReason?: string | null;
  hasSavedCookie?: boolean;
}

export default function SyncSetClient({
  backgroundSync,
  setId,
  defaultSlug,
  defaultInchargeName,
  initialAutoSyncStatus,
  hasPendingUpload,
  initialRejectionReason = null,
  hasSavedCookie = false,
}: SyncSetClientProps) {
  const router = useRouter();
  const [inchargeName, setInchargeName] = useState(defaultInchargeName);
  const [slug, setSlug] = useState(defaultSlug);
  const [cookie, setCookie] = useState('');
  const [cookieSaved, setCookieSaved] = useState(hasSavedCookie);

  const [autoSyncStatus, setAutoSyncStatus] = useState<AutoSyncStatus>(initialAutoSyncStatus);
  const [rejectionReason, setRejectionReason] = useState<string | null>(initialRejectionReason);
  const [isWaitingApproval, setIsWaitingApproval] = useState(initialAutoSyncStatus === 'PENDING' && hasPendingUpload);
  const [isAutoSyncing, setIsAutoSyncing] = useState(!backgroundSync && initialAutoSyncStatus === 'APPROVED');
  const [isSyncingNow, setIsSyncingNow] = useState(false);
  const [syncCount, setSyncCount] = useState(0);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' | 'info' } | null>(null);

  const [syncStartDelay, setSyncStartDelay] = useState(0);

  function recordSync() {
    setSyncCount((count) => count + 1);
    setLastSyncedAt(new Date().toLocaleTimeString());
  }

  function rejectSync(reason?: string | null) {
    const text = reason ?? 'Auto-sync was cancelled by the Super Admin.';
    setIsWaitingApproval(false);
    setIsAutoSyncing(false);
    setAutoSyncStatus('REJECTED');
    setRejectionReason(text);
    setMessage({ text, type: 'error' });
    router.refresh();
  }

  function stopSync() {
    setIsWaitingApproval(false);
    setIsAutoSyncing(false);
    setMessage({ text: 'HackerRank sync has ended for this competition.', type: 'info' });
    router.refresh();
  }

  usePolling(isAutoSyncing, async (signal) => {
    setIsSyncingNow(true);
    try {
      const result = await syncContestSetFromHackerRank(setId, undefined, undefined, inchargeName);
      if (signal.aborted) return;
      if (result.syncEnded) return stopSync();
      if (result.autoSyncStatus === 'REJECTED') {
        rejectSync(result.error);
        return;
      }
      if (result.error) {
        setMessage({ text: result.error, type: 'error' });
        return Math.max(SYNC_INTERVAL_MS, result.retryAfterMs ?? 0);
      }
      recordSync();
      if (result.autoSyncStatus === 'PENDING') {
        setIsAutoSyncing(false);
        setAutoSyncStatus('PENDING');
        setIsWaitingApproval(true);
        setMessage({ text: 'Waiting for Super Admin approval.', type: 'info' });
        router.refresh();
        return;
      }
      setMessage({
        text: result.unchanged
          ? `Leaderboard up to date (${result.recordsCount} participants).`
          : `Synced ${result.recordsCount} participants to the leaderboard.`,
        type: 'success',
      });
      if (!result.unchanged) router.refresh();
    } catch (error) {
      if (!signal.aborted) setMessage({ text: `Sync failed: ${String(error)}`, type: 'error' });
    } finally {
      setIsSyncingNow(false);
    }
  }, syncStartDelay, SYNC_INTERVAL_MS);

  usePolling(isWaitingApproval && !backgroundSync, async (signal) => {
    const result = await getContestSetSyncStatus(setId);
    if (signal.aborted) return;
    if (result.syncEnded) return stopSync();
    if (result.error) {
      setMessage({ text: result.error, type: 'error' });
      return;
    }
    if (result.autoSyncStatus === 'REJECTED') {
      rejectSync(result.rejectionReason);
    } else if (result.autoSyncStatus === 'APPROVED') {
      setAutoSyncStatus('APPROVED');
      setIsWaitingApproval(false);
      setSyncStartDelay(0);
      setIsAutoSyncing(true);
      setMessage({ text: 'Super Admin approved. Live Auto-Sync is running.', type: 'success' });
      router.refresh();
    }
  }, SYNC_INTERVAL_MS, SYNC_INTERVAL_MS);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (isAutoSyncing) {
      setIsAutoSyncing(false);
      return;
    }
    if (isSyncingNow || isWaitingApproval) return;
    if (!inchargeName.trim()) {
      setMessage({ text: 'Please enter the Lab In-Charge Name.', type: 'error' });
      return;
    }

    setMessage(null);
    setIsSyncingNow(true);
    try {
      const result = await syncContestSetFromHackerRank(
        setId, slug, cookie.trim() || undefined, inchargeName, { isRequest: true },
      );
      if (result.syncEnded) return stopSync();
      if (result.error) {
        setMessage({ text: result.error, type: 'error' });
        return;
      }
      if (cookie.trim()) {
        setCookieSaved(true);
        setCookie('');
      }
      recordSync();
      setRejectionReason(null);
      if (result.autoSyncStatus === 'APPROVED') {
        setAutoSyncStatus('APPROVED');
        setSyncStartDelay(SYNC_INTERVAL_MS);
        setIsAutoSyncing(!backgroundSync);
        setMessage({ text: `Synced ${result.recordsCount} participants. Live Auto-Sync is active.`, type: 'success' });
      } else {
        setAutoSyncStatus('PENDING');
        setIsWaitingApproval(true);
        setMessage({ text: `Approval requested for ${result.recordsCount} participants.`, type: 'info' });
      }
      router.refresh();
    } catch (error) {
      setMessage({ text: `Sync request failed: ${String(error)}`, type: 'error' });
    } finally {
      setIsSyncingNow(false);
    }
  }

  const inputsLocked = isSyncingNow || isAutoSyncing || isWaitingApproval;

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      {autoSyncStatus === 'REJECTED' && rejectionReason && (
        <div className="border-l-2 border-red-500 pl-3 py-1 text-xs text-red-600 dark:text-red-400">
          <span className="font-bold">Cancelled / Rejected by Super Admin:</span> {rejectionReason}
          <span className="block mt-1 text-[11px] text-zinc-600 dark:text-zinc-300">
            Update your details below if needed and click Re-send Approval Request.
          </span>
        </div>
      )}

      {isWaitingApproval && autoSyncStatus === 'PENDING' && (
        <div className="flex flex-wrap items-center justify-between gap-2 py-1 text-xs text-amber-700 dark:text-amber-300">
          <div className="flex items-center gap-2 font-semibold">
            <span className="size-2 rounded-full bg-amber-500 animate-pulse" />
            <span>Waiting for one-time Super Admin approval — Auto-Sync starts automatically once approved.</span>
          </div>
          <button
            type="button"
            onClick={() => setIsWaitingApproval(false)}
            className="text-[11px] underline hover:no-underline cursor-pointer"
          >
            Edit details
          </button>
        </div>
      )}

      {isAutoSyncing && (
        <div className="flex flex-wrap items-center justify-between gap-2 py-1 text-xs text-emerald-700 dark:text-emerald-300">
          <div className="flex items-center gap-2 font-semibold">
            <span className="size-2 rounded-full bg-emerald-500 animate-pulse" />
            <span>
              Live Auto-Sync active {isSyncingNow ? '— syncing now...' : '— syncing to leaderboard every 30s'}
            </span>
          </div>
          <span className="font-mono text-[11px]">
            Cycles: {syncCount}{lastSyncedAt ? ` · Last: ${lastSyncedAt}` : ''}
          </span>
        </div>
      )}

      {message && (
        <div
          className={`py-1 text-xs font-medium ${
            message.type === 'success'
              ? 'text-emerald-600 dark:text-emerald-400'
              : message.type === 'info'
              ? 'text-indigo-600 dark:text-indigo-400'
              : 'text-red-600 dark:text-red-400'
          }`}
        >
          {message.text}
        </div>
      )}

      <div>
        <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
          Lab In-Charge Name
        </label>
        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
          Shown to the Super Admin on the one-time approval request so they know who is syncing this lab.
        </p>
        <input
          type="text"
          value={inchargeName}
          onChange={(e) => setInchargeName(e.target.value)}
          disabled={inputsLocked}
          required
          maxLength={100}
          className="mt-1.5 block w-full px-3 py-2 text-sm rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          placeholder="e.g. Prof. Rajesh Kumar"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
          HackerRank Contest Slug or URL
        </label>
        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
          Enter the contest slug or paste the HackerRank contest URL
        </p>
        <input
          type="text"
          value={slug}
          onChange={(e) => setSlug(e.target.value)}
          disabled={inputsLocked}
          required
          className="mt-1.5 block w-full px-3 py-2 text-sm font-mono rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          placeholder="Enter Slug or URL"
        />
      </div>

      <div>
        <div className="flex items-center justify-between gap-2">
          <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            Private Contest Session Cookie (Optional)
          </label>
          {cookieSaved && (
            <span className="inline-flex items-center text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
              Saved server-side
            </span>
          )}
        </div>
        <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
          {cookieSaved
            ? 'A session cookie is already saved for this set. Leave blank to reuse it, or paste a new one to replace it.'
            : 'Encrypted and saved server-side after a successful sync so future syncs work without re-entering it.'}
        </p>
        <input
          type="password"
          value={cookie}
          onChange={(e) => setCookie(e.target.value)}
          disabled={inputsLocked}
          className="mt-1.5 block w-full px-3 py-2 text-sm font-mono rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 disabled:opacity-60 focus:outline-none focus:ring-2 focus:ring-indigo-500"
          placeholder={
            cookieSaved
              ? 'Leave blank to use saved cookie (or paste new value)'
              : 'Paste _hrank_session value (or full cookie string)'
          }
        />
      </div>

      <button
        type="submit"
        disabled={isWaitingApproval || (isSyncingNow && !isAutoSyncing)}
        className={`w-full sm:w-auto px-5 py-2.5 rounded-lg text-xs font-bold text-white transition-colors shadow-sm cursor-pointer disabled:opacity-50 ${
          isAutoSyncing
            ? 'bg-rose-600 hover:bg-rose-500'
            : 'bg-indigo-600 hover:bg-indigo-500'
        }`}
      >
        {isAutoSyncing
          ? 'Stop Auto-Sync'
          : isSyncingNow
          ? 'Verifying with HackerRank...'
          : isWaitingApproval
          ? 'Awaiting approval'
          : autoSyncStatus === 'REJECTED'
          ? 'Re-send Approval Request & Auto-Sync'
          : autoSyncStatus === 'APPROVED'
          ? (backgroundSync ? 'Sync now' : 'Start Live Auto-Sync')
          : 'Send Approval Request & Auto-Sync'}
      </button>
    </form>
  );
}
