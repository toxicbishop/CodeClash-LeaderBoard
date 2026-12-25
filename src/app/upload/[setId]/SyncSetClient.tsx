'use client';

import workspace from '@/components/workspace/Workspace.module.css';
import styles from '../Lab.module.css';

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
        <div className={styles.notice + " " + styles.bad}>
          <span className="font-bold">Cancelled / Rejected by Super Admin:</span> {rejectionReason}
          <span className="block mt-1 text-[11px] text-zinc-600 dark:text-zinc-300">
            Update your details below if needed and click Re-send Approval Request.
          </span>
        </div>
      )}

      {isWaitingApproval && autoSyncStatus === 'PENDING' && (
        <div className={styles.notice + " " + styles.pending}>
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
        <div className={styles.notice + " " + styles.good}>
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
          role={message.type === 'error' ? 'alert' : 'status'}
          className={styles.notice + " " + (message.type === "success" ? styles.good : message.type === "info" ? styles.neutral : styles.bad)}
        >
          {message.text}
        </div>
      )}

      <div>
        <label htmlFor="sync-incharge" className={workspace.label}>
          Lab In-Charge Name
        </label>
        <p className={workspace.muted}>
          Shown to the Super Admin on the one-time approval request so they know who is syncing this lab.
        </p>
        <input
          id="sync-incharge"
          type="text"
          value={inchargeName}
          onChange={(e) => setInchargeName(e.target.value)}
          disabled={inputsLocked}
          required
          maxLength={100}
          className={workspace.field + " mt-1 font-mono"}
          placeholder="e.g. Prof. Rajesh Kumar"
        />
      </div>

      <div>
        <label htmlFor="sync-slug" className={workspace.label}>
          HackerRank Contest Slug or URL
        </label>
        <p className={workspace.muted}>
          Enter the contest slug or paste the HackerRank contest URL
        </p>
        <input
          id="sync-slug"
          type="text"
          value={slug}
          onChange={(e) => setSlug(e.target.value)}
          disabled={inputsLocked}
          required
          className={workspace.field + " mt-1 font-mono"}
          placeholder="Enter Slug or URL"
        />
      </div>

      <div>
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="sync-session" className={workspace.label}>
            Private Contest Session Cookie (Optional)
          </label>
          {cookieSaved && (
            <span className="inline-flex items-center text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
              Saved server-side
            </span>
          )}
        </div>
        <p className={workspace.muted}>
          {cookieSaved
            ? 'A session cookie is already saved for this set. Leave blank to reuse it, or paste a new one to replace it.'
            : 'Encrypted and saved server-side after a successful sync so future syncs work without re-entering it.'}
        </p>
        <input
          id="sync-session"
          type="password"
          value={cookie}
          onChange={(e) => setCookie(e.target.value)}
          disabled={inputsLocked}
          className={workspace.field + " mt-1 font-mono"}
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
        className={isAutoSyncing ? workspace.button + " " + styles.bad : workspace.primary}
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
