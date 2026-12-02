'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Clock,
  Code2,
  Maximize,
  Minimize,
  Monitor,
  Pause,
  Play,
  Trophy,
} from 'lucide-react';
import { readLeaderboard } from '@/app/leaderboard/live-updates';
import { RankDelta } from '@/components/leaderboard/ranking';
import { Button } from '@/components/ui/button';
import type { CachedLeaderboardPayload, CachedLeaderboardRow } from '@/lib/leaderboard/cache';
import {
  computeRankDeltas,
  formatSolvedCount,
  formatTimeTaken,
  hasLeaderChanged,
} from '@/lib/leaderboard/view-helpers';
import { usePolling } from '@/lib/use-polling';

const PROJECTOR_PAGE_SIZE = 10;
const ROTATION_INTERVAL_MS = 15_000;

interface ProjectorViewProps {
  entries: CachedLeaderboardRow[];
  topK: number;
  competitionName: string | null;
  contestDate: string | null;
  snapshotVersion: number | null;
  namesRevision?: string;
  isDraft: boolean;
  lastUpdated: string | null;
  currentRound: number;
  viewingRound: number;
  requestedSlug?: string;
  requestedRound?: number;
  status: CachedLeaderboardPayload['status'];
  initialView: 'standings' | 'waiting';
}

function buildUpdateNews(
  previous: CachedLeaderboardRow[],
  next: CachedLeaderboardRow[],
  round: number,
  leaderChanged: boolean,
  deltas: Map<string, number>,
): string | null {
  if (next.length === 0) return null;

  const leader = next[0];
  if (leaderChanged && leader) {
    return `New #1 leader: ${leader.participant_name} takes the top spot with ${leader.total_score.toLocaleString()} pts!`;
  }

  let topClimber: CachedLeaderboardRow | null = null;
  let bestClimb = 0;
  for (const row of next) {
    const delta = deltas.get(row.external_id.toLowerCase()) ?? 0;
    if (delta > bestClimb) {
      bestClimb = delta;
      topClimber = row;
    }
  }

  if (topClimber && bestClimb > 0) {
    return `${topClimber.participant_name} climbed ${bestClimb} ${bestClimb === 1 ? 'place' : 'places'} to #${topClimber.overall_rank}.`;
  }

  if (previous.length > 0 && leader) {
    return `${leader.participant_name} holds #1 in Round ${round} with ${leader.total_score.toLocaleString()} pts.`;
  }

  return null;
}

export function ProjectorView({
  entries: initialEntries,
  topK,
  competitionName,
  contestDate,
  snapshotVersion,
  namesRevision,
  isDraft,
  lastUpdated: initialLastUpdated,
  currentRound: initialCurrentRound,
  viewingRound,
  requestedSlug,
  requestedRound,
  status,
  initialView,
}: ProjectorViewProps) {
  const router = useRouter();
  const reduced = useReducedMotion();

  const [entries, setEntries] = useState<CachedLeaderboardRow[]>(initialEntries);
  const [lastUpdated, setLastUpdated] = useState<string | null>(initialLastUpdated);
  const [currentRound, setCurrentRound] = useState<number>(initialCurrentRound);
  const [rankDeltas, setRankDeltas] = useState<Map<string, number> | null>(null);
  const [liveNews, setLiveNews] = useState<string | null>(null);
  const [refreshFailed, setRefreshFailed] = useState(false);

  const [waiting, setWaiting] = useState(initialView === 'waiting');
  const [page, setPage] = useState(0);
  const [scrollPaused, setScrollPaused] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [fullscreenError, setFullscreenError] = useState('');
  const [leaderVersion, setLeaderVersion] = useState(0);

  const entriesRef = useRef<CachedLeaderboardRow[]>(entries);
  const versionRef = useRef<number | null>(snapshotVersion);
  const namesRevisionRef = useRef(namesRevision);
  const seenLeaderVersionRef = useRef(0);

  useEffect(() => {
    entriesRef.current = entries;
  }, [entries]);

  const backHref = useMemo(() => {
    const params = new URLSearchParams();
    if (requestedSlug) params.set('comp', requestedSlug);
    if (requestedRound !== undefined) params.set('round', String(requestedRound));
    const qs = params.toString();
    return qs ? `/leaderboard?${qs}` : '/leaderboard';
  }, [requestedRound, requestedSlug]);

  const isWaitingView = waiting || entries.length === 0;
  const pages = Math.max(1, Math.ceil(entries.length / PROJECTOR_PAGE_SIZE));
  const safePage = Math.min(page, pages - 1);
  const visible = entries.slice(
    safePage * PROJECTOR_PAGE_SIZE,
    (safePage + 1) * PROJECTOR_PAGE_SIZE,
  );

  const toggleFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
      setFullscreenError('');
    } catch {
      setFullscreenError('Fullscreen is unavailable in this window.');
    }
  }, []);

  const toggleWaitingView = useCallback(() => {
    const next = !waiting;
    setWaiting(next);
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      if (next) {
        params.set('view', 'waiting');
      } else {
        params.delete('view');
      }
      const qs = params.toString();
      const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
      window.history.replaceState(null, '', nextUrl);
    }
  }, [waiting]);

  useEffect(() => {
    const changed = () => setFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', changed);
    return () => {
      document.removeEventListener('fullscreenchange', changed);
      if (document.fullscreenElement) {
        void document.exitFullscreen().catch(() => {});
      }
    };
  }, []);

  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (
        event.target instanceof HTMLElement &&
        ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'A'].includes(event.target.tagName)
      ) {
        return;
      }
      if (event.key.toLowerCase() === 'f') {
        event.preventDefault();
        void toggleFullscreen();
      }
      if (event.code === 'Space') {
        event.preventDefault();
        setScrollPaused((value) => !value);
      }
      if (event.key === 'Escape' && !document.fullscreenElement) {
        router.push(backHref);
      }
    };
    document.addEventListener('keydown', keydown);
    return () => document.removeEventListener('keydown', keydown);
  }, [backHref, router, toggleFullscreen]);

  useEffect(() => {
    if (scrollPaused || isWaitingView || reduced || pages <= 1) return;
    const interval = window.setInterval(() => {
      setPage((value) => (value + 1) % pages);
    }, ROTATION_INTERVAL_MS);
    return () => window.clearInterval(interval);
  }, [scrollPaused, isWaitingView, reduced, pages]);

  usePolling(!isDraft && status === 'PUBLISHED' && entries.length > 0, async (signal) => {
    if (document.hidden) return;
    try {
      const update = await readLeaderboard(
        {
          comp: requestedSlug,
          round: viewingRound,
          currentRound,
          version: versionRef.current,
          namesRevision: namesRevisionRef.current,
        },
        signal,
      );
      if (signal.aborted) return;
      setRefreshFailed(false);
      if (update.unchanged) return;
      if (update.status !== 'PUBLISHED' || !update.snapshot) {
        router.refresh();
        return;
      }
      if (
        requestedRound === undefined &&
        viewingRound === currentRound &&
        update.currentRound > currentRound
      ) {
        router.refresh();
        return;
      }

      const previous = entriesRef.current;
      const deltas = computeRankDeltas(previous, update.entries);
      const leaderChanged = hasLeaderChanged(previous, update.entries);

      versionRef.current = update.snapshot.version;
      namesRevisionRef.current = update.namesRevision;
      entriesRef.current = update.entries;
      setEntries(update.entries);
      setRankDeltas(deltas.size ? deltas : null);
      setCurrentRound(update.currentRound);
      setLastUpdated(update.snapshot.published_at || update.snapshot.generated_at);

      const newsText = buildUpdateNews(previous, update.entries, viewingRound, leaderChanged, deltas);
      if (newsText) setLiveNews(newsText);
      if (leaderChanged) setLeaderVersion((v) => v + 1);
    } catch {
      if (!signal.aborted) setRefreshFailed(true);
    }
  });

  useEffect(() => {
    if (seenLeaderVersionRef.current === leaderVersion) return;
    seenLeaderVersionRef.current = leaderVersion;
    if (reduced || isWaitingView) return;
    let cancelled = false;
    void import('canvas-confetti').then(({ default: confetti }) => {
      if (!cancelled) {
        void confetti({
          particleCount: 100,
          spread: 85,
          origin: { y: 0.25 },
          disableForReducedMotion: true,
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [leaderVersion, reduced, isWaitingView]);

  const statusIndicator = useMemo(() => {
    if (status === 'NO_ACTIVE_COMPETITION') {
      return { dotClass: 'bg-muted-foreground', label: 'No active competition' };
    }
    if (status === 'NOT_FOUND_FOR_SLUG') {
      return {
        dotClass: 'bg-warning',
        label: requestedSlug
          ? `Competition "${requestedSlug}" not published yet`
          : 'Competition not published yet',
      };
    }
    if (entries.length === 0) {
      return { dotClass: 'live-dot bg-warning', label: `Round ${viewingRound} · Results under evaluation` };
    }
    if (isDraft) {
      return { dotClass: 'bg-warning', label: `Round ${viewingRound} · Draft preview` };
    }
    if (refreshFailed) {
      return { dotClass: 'bg-warning', label: `Round ${viewingRound} · Retrying sync` };
    }
    if (scrollPaused) {
      return { dotClass: 'bg-warning', label: `Round ${viewingRound} · Rotation paused` };
    }
    return { dotClass: 'live-dot bg-success', label: `Round ${viewingRound} · Live standings` };
  }, [entries.length, isDraft, refreshFailed, requestedSlug, scrollPaused, status, viewingRound]);

  const formattedUpdatedTime = useMemo(() => {
    if (!lastUpdated) return null;
    const parsed = new Date(lastUpdated);
    if (Number.isNaN(parsed.getTime())) return null;
    return parsed.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  }, [lastUpdated]);

  const rangeLabel = isWaitingView
    ? 'Pre-contest display'
    : `Ranks ${safePage * PROJECTOR_PAGE_SIZE + 1}–${Math.min(
        (safePage + 1) * PROJECTOR_PAGE_SIZE,
        entries.length,
      )} of ${entries.length}`;

  const defaultNews =
    entries.length > 0
      ? `${entries[0].participant_name} leads Round ${viewingRound} with ${entries[0].total_score.toLocaleString()} pts.`
      : competitionName
        ? `${competitionName} standings will appear automatically once published.`
        : 'Standings will update live as soon as the contest is published.';

  const tickerNews = liveNews ?? defaultNews;
  const tickerMeta = competitionName
    ? `${competitionName} · Top ${topK} advance`
    : 'CodeClash · Live competition standings';

  return (
    <div className="dark min-h-screen bg-background text-foreground">
      <div className="mx-auto flex min-h-screen max-w-[1800px] flex-col px-5 pb-20 pt-5 sm:px-10 sm:pt-7">
        <header className="flex flex-wrap items-center justify-between gap-5 border-b border-border pb-5">
          <div>
            <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-brand">
              <Code2 className="size-5" aria-hidden="true" />
              CodeClash
              <span className="ml-3 text-xs font-normal text-muted-foreground">
                {competitionName ?? 'Public Standings'}
              </span>
            </p>
            <h1 className="text-2xl font-bold sm:text-4xl">
              {isWaitingView ? 'The arena awaits.' : competitionName || 'The CodeClash challenge'}
            </h1>
            <p className="mt-2 flex items-center gap-2 text-sm text-muted-foreground">
              <span className={`size-2 rounded-full ${statusIndicator.dotClass}`} aria-hidden="true" />
              {statusIndicator.label}
            </p>
          </div>

          <div className="text-right">
            {formattedUpdatedTime ? (
              <>
                <p className="mb-1 flex items-center justify-end gap-2 text-xs text-muted-foreground">
                  <Clock className="size-4" aria-hidden="true" />
                  Last updated
                </p>
                <p
                  className="font-mono text-4xl font-semibold tabular-nums sm:text-5xl"
                  suppressHydrationWarning
                >
                  {formattedUpdatedTime}
                </p>
                <p className="mt-1 font-mono text-xs text-muted-foreground">
                  Top {topK} Qualifiers{contestDate ? ` · ${contestDate}` : ''}
                </p>
              </>
            ) : (
              <>
                <p className="mb-1 flex items-center justify-end gap-2 text-xs text-muted-foreground">
                  <Trophy className="size-4" aria-hidden="true" />
                  {contestDate ?? 'Qualification target'}
                </p>
                <p className="font-mono text-4xl font-semibold tabular-nums sm:text-5xl">
                  {topK > 0 ? `Top ${topK} Qualifiers` : 'Pre-contest'}
                </p>
              </>
            )}
          </div>
        </header>

        <div className="flex flex-wrap items-center justify-between gap-3 py-4">
          <div className="flex items-center gap-2">
            <Button asChild variant="ghost" size="icon" title="Back to leaderboard">
              <Link href={backHref} aria-label="Back to leaderboard">
                <ArrowLeft aria-hidden="true" />
              </Link>
            </Button>
            <span className="text-xs text-muted-foreground">{rangeLabel}</span>
          </div>

          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={entries.length === 0}
              onClick={toggleWaitingView}
            >
              <Monitor aria-hidden="true" />
              {isWaitingView ? 'Show standings' : 'Waiting screen'}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={scrollPaused ? 'Resume rotation' : 'Pause rotation'}
              aria-pressed={scrollPaused}
              title={scrollPaused ? 'Resume rotation (Space)' : 'Pause rotation (Space)'}
              onClick={() => setScrollPaused((value) => !value)}
            >
              {scrollPaused ? <Play aria-hidden="true" /> : <Pause aria-hidden="true" />}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
              title={fullscreen ? 'Exit fullscreen (F)' : 'Enter fullscreen (F)'}
              onClick={() => void toggleFullscreen()}
            >
              {fullscreen ? <Minimize aria-hidden="true" /> : <Maximize aria-hidden="true" />}
            </Button>
          </div>
        </div>

        {fullscreenError && (
          <p role="status" className="mb-3 text-sm text-warning">
            {fullscreenError}
          </p>
        )}

        {isWaitingView ? (
          <div className="flex flex-1 flex-col items-center justify-center py-10 text-center">
            <Trophy className="mb-5 size-8 text-gold" aria-hidden="true" />
            <h2 className="text-4xl font-bold sm:text-6xl">CodeClash</h2>
            <p className="mt-4 text-lg text-muted-foreground">One competition. Every lab.</p>
            {entries.length === 0 && (
              <p className="mt-2 text-sm text-muted-foreground">
                {status === 'NOT_FOUND_FOR_SLUG'
                  ? `Waiting for ${requestedSlug ?? 'competition'} to publish…`
                  : status === 'NO_ACTIVE_COMPETITION'
                    ? 'Standings will appear automatically once a competition is published.'
                    : 'Results under evaluation — rankings will appear automatically once published.'}
              </p>
            )}
            <Image
              src="/logo.png"
              alt="Blue and purple CodeClash knights facing off"
              width={1536}
              height={550}
              preload
              className="mt-10 h-auto w-full max-w-4xl object-contain"
            />
          </div>
        ) : (
          <>
            <div className="mb-2 hidden grid-cols-2 gap-x-8 text-xs uppercase text-muted-foreground md:grid">
              {[0, 1].map((index) => (
                <div key={index} className="flex justify-between px-5">
                  <span>Rank / Participant</span>
                  <span>Score</span>
                </div>
              ))}
            </div>

            <div
              role="list"
              aria-label="Projected participant rankings"
              className="projector-ranks grid gap-x-8 md:grid-flow-col md:grid-cols-2 md:grid-rows-5"
            >
              {visible.map((row) => {
                const handleKey = row.external_id.toLowerCase();
                const delta = rankDeltas?.get(handleKey) ?? 0;
                const setLabel = row.set_code || row.set_name;
                const solvedText = formatSolvedCount(row.problems_solved);
                const timeText = formatTimeTaken(row.penalty);
                const rankColor =
                  row.overall_rank === 1
                    ? 'text-gold'
                    : row.overall_rank === 2
                      ? 'text-silver'
                      : row.overall_rank === 3
                        ? 'text-bronze'
                        : 'text-muted-foreground';

                return (
                  <motion.div
                    layout={!reduced}
                    transition={{ duration: 0.55 }}
                    role="listitem"
                    key={handleKey}
                    className={`flex min-w-0 items-center gap-4 border-b border-border px-2 py-5 sm:px-5 ${row.overall_rank === 1 ? 'bg-highlight/40' : ''}`}
                  >
                    <span
                      className={`min-w-14 shrink-0 font-mono text-5xl font-semibold tabular-nums ${rankColor}`}
                    >
                      {String(row.overall_rank).padStart(2, '0')}
                    </span>

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-lg font-semibold lg:text-2xl">
                        {row.participant_name}
                      </p>
                      <div className="mt-2 flex flex-wrap items-center gap-3">
                        <span className="text-xs text-muted-foreground">
                          {setLabel} · {solvedText} solved · {timeText}
                        </span>
                        <RankDelta delta={delta} />
                      </div>
                    </div>

                    <p className="shrink-0 font-mono text-2xl font-semibold text-brand tabular-nums lg:text-3xl">
                      {row.total_score.toLocaleString()}
                    </p>
                  </motion.div>
                );
              })}
            </div>

            <div className="mt-5 flex items-center justify-center gap-4">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Previous ranks"
                title="Previous ranks"
                disabled={pages <= 1}
                onClick={() => setPage((value) => (value - 1 + pages) % pages)}
              >
                <ChevronLeft aria-hidden="true" />
              </Button>
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                {safePage + 1} / {pages}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Next ranks"
                title="Next ranks"
                disabled={pages <= 1}
                onClick={() => setPage((value) => (value + 1) % pages)}
              >
                <ChevronRight aria-hidden="true" />
              </Button>
            </div>
          </>
        )}

        <footer className="dark fixed inset-x-0 bottom-0 flex h-14 items-center overflow-hidden border-t border-border bg-card text-foreground">
          <span className="z-10 flex h-full shrink-0 items-center border-r border-border bg-card px-5 text-xs font-semibold text-brand">
            CONTEST NEWS
          </span>
          <div className="overflow-hidden">
            <div className={`flex w-max items-center ${scrollPaused ? '' : 'ticker-track'}`}>
              {[0, 1].map((index) => (
                <p key={index} className="whitespace-nowrap px-8 text-sm">
                  {tickerNews}
                  <span className="mx-8 text-brand" aria-hidden="true">
                    •
                  </span>
                  {tickerMeta}
                </p>
              ))}
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
