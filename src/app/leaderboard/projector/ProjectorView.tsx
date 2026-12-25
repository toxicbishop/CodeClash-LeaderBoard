'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Clock,
  Maximize,
  Minimize,
  Monitor,
  Pause,
  Play,
} from 'lucide-react';
import { readLeaderboard, useStandingsUpdates } from '@/app/leaderboard/live-updates';
import { Brand, Knights, PublicView } from '@/components/competition/PublicView';
import { RankDelta } from '@/components/leaderboard/ranking';
import type { CachedLeaderboardPayload, CachedLeaderboardRow } from '@/lib/leaderboard/cache';
import {
  computeRankDeltas,
  formatSolvedCount,
  formatTimeTaken,
  hasLeaderChanged,
} from '@/lib/leaderboard/view-helpers';
import styles from './ProjectorView.module.css';

const PROJECTOR_PAGE_SIZE = 10;
const ROTATION_INTERVAL_MS = 15_000;

interface ProjectorViewProps {
  competitionId?: string;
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
  competitionId,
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

  useStandingsUpdates(!isDraft && status === 'PUBLISHED' && snapshotVersion !== null, competitionId, async (signal) => {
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
      setLiveNews(newsText);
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
    <PublicView projector>
      <main className={styles.shell}>
        <div className={styles.content}>
          <header className={styles.header}>
            <div className={styles.heading}>
              <div className={styles.eyebrow}>
                <Brand />
                <span className={styles.status} data-active={!isDraft && !refreshFailed && status === 'PUBLISHED' && entries.length > 0}>
                  {statusIndicator.label}
                </span>
              </div>
              <h1>{isWaitingView ? 'The arena awaits.' : competitionName || 'The CodeClash challenge'}</h1>
            </div>
            <div className={styles.target}>
              <p>Qualification target</p>
              <strong>{topK > 0 ? 'Top ' + topK + ' advance' : 'Pre-contest'}</strong>
              {contestDate && <span>{contestDate}</span>}
            </div>
          </header>
          <div className={styles.toolbar}>
            <div className={styles.context}>
              <Link href={backHref} className={styles.back} aria-label="Back to leaderboard" title="Back to leaderboard">
                <ArrowLeft size={18} aria-hidden="true" />
              </Link>
              <span>{rangeLabel}</span>
            </div>
            <div className={styles.controls}>
              <button type="button" className={styles.control} disabled={entries.length === 0} onClick={toggleWaitingView}>
                <Monitor size={17} aria-hidden="true" />
                {isWaitingView ? 'Show standings' : 'Waiting screen'}
              </button>
              <button type="button" className={styles.control} aria-label={scrollPaused ? 'Resume rotation' : 'Pause rotation'}
                aria-pressed={scrollPaused} title={scrollPaused ? 'Resume rotation (Space)' : 'Pause rotation (Space)'}
                onClick={() => setScrollPaused((value) => !value)}>
                {scrollPaused ? <Play size={17} aria-hidden="true" /> : <Pause size={17} aria-hidden="true" />}
              </button>
              <button type="button" className={styles.control} aria-label={fullscreen ? 'Exit fullscreen' : 'Enter fullscreen'}
                title={fullscreen ? 'Exit fullscreen (F)' : 'Enter fullscreen (F)'} onClick={() => void toggleFullscreen()}>
                {fullscreen ? <Minimize size={17} aria-hidden="true" /> : <Maximize size={17} aria-hidden="true" />}
              </button>
            </div>
          </div>
          {fullscreenError && <p role="status" className={styles.error}>{fullscreenError}</p>}
          {isWaitingView ? (
            <section className={styles.waiting}>
              <h2>CodeClash</h2>
              <p>One competition. Every lab.</p>
              {entries.length === 0 && (
                <p className={styles.waitingStatus}>
                  {status === 'NOT_FOUND_FOR_SLUG'
                    ? 'Waiting for ' + (requestedSlug ?? 'competition') + ' to publish…'
                    : status === 'NO_ACTIVE_COMPETITION'
                      ? 'Standings will appear automatically once a competition is published.'
                      : 'Results under evaluation — rankings will appear automatically once published.'}
                </p>
              )}
              <div className={styles.art}><Knights /></div>
            </section>
          ) : (
            <section className={styles.standings} aria-label="Projected standings">
              <div className={styles.labels} aria-hidden="true">
                {[0, 1].map((index) => (
                  <div key={index}><span>Rank / Participant</span><span>Score</span></div>
                ))}
              </div>
              <div role="list" aria-label="Projected participant rankings" className={styles.ranks}>
                {visible.map((row) => {
                  const handleKey = row.external_id.toLowerCase();
                  const delta = rankDeltas?.get(handleKey) ?? 0;
                  const setLabel = row.set_code || row.set_name;
                  return (
                    <motion.div layout={!reduced} transition={{ duration: 0.55 }} role="listitem" key={handleKey}
                      className={styles.row} data-rank={row.overall_rank}>
                      <span className={styles.rank} aria-label={'Rank ' + row.overall_rank}>
                        {String(row.overall_rank).padStart(2, '0')}
                      </span>
                      <div className={styles.participant}>
                        <p className={styles.name}>{row.participant_name}</p>
                        <div className={styles.detail}>
                          <span>{setLabel} · {formatSolvedCount(row.problems_solved)} solved · {formatTimeTaken(row.penalty)}</span>
                          <RankDelta delta={delta} />
                        </div>
                      </div>
                      <p className={styles.score}>{row.total_score.toLocaleString()}</p>
                    </motion.div>
                  );
                })}
              </div>
              <nav className={styles.paging} aria-label="Projector pages">
                <button type="button" className={styles.control} aria-label="Previous ranks" title="Previous ranks"
                  disabled={pages <= 1} onClick={() => setPage((value) => (value - 1 + pages) % pages)}>
                  <ChevronLeft size={18} aria-hidden="true" />
                </button>
                <span>{safePage + 1} / {pages}</span>
                <button type="button" className={styles.control} aria-label="Next ranks" title="Next ranks"
                  disabled={pages <= 1} onClick={() => setPage((value) => (value + 1) % pages)}>
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
              </nav>
            </section>
          )}
        </div>
        <footer className={styles.footer}>
          <div className={styles.newsLabel}>Contest news</div>
          <div className={styles.newsWindow}>
            <div className={styles.newsTrack} data-paused={scrollPaused || reduced || undefined}>
              {[0, 1].map((index) => (
                <p key={index} aria-hidden={index === 1 || undefined}>
                  {tickerNews} <span aria-hidden="true">•</span> {tickerMeta}
                </p>
              ))}
            </div>
          </div>
          {formattedUpdatedTime && (
            <div className={styles.updated}>
              <Clock size={15} aria-hidden="true" />
              <span>Updated <time suppressHydrationWarning>{formattedUpdatedTime}</time></span>
            </div>
          )}
        </footer>
      </main>
    </PublicView>
  );
}
