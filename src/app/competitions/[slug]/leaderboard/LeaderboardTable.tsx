'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ChevronDown,
  Clock,
  Pause,
  Play,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { readLeaderboard, useStandingsUpdates } from '@/app/leaderboard/live-updates';
import { ExportMenu } from '@/components/leaderboard/ExportMenu';
import { Podium } from '@/components/leaderboard/Podium';
import { StandingsRows } from '@/components/leaderboard/StandingsRows';
import { StandingsTitle } from '@/components/leaderboard/StandingsTitle';
import styles from '@/components/leaderboard/Standings.module.css';
import { sanitizeCsvValue } from '@/lib/format/csv';
import type { CachedLeaderboardRow, CachedRoundInfo } from '@/lib/leaderboard/cache';
import {
  computeRankDeltas,
  filterLeaderboardRows,
  formatTimeTaken,
  type LeaderboardStatusFilter,
} from '@/lib/leaderboard/view-helpers';

interface LeaderboardTableProps {
  competitionId: string;
  entries: CachedLeaderboardRow[];
  topK: number;
  competitionName: string;
  competitionDescription?: string | null;
  competitionSlug?: string;
  contestDate?: string | null;
  snapshotVersion?: number | null;
  namesRevision?: string;
  isDraft: boolean;
  tieBreakers?: { criterion: string; direction: string }[];
  lastUpdated?: string;
  rounds?: CachedRoundInfo[];
  currentRound?: number;
  viewingRound?: number;
  initialQuery?: string;
  initialStatus?: LeaderboardStatusFilter;
}

function syncFilterParams(query: string, status: LeaderboardStatusFilter) {
  if (typeof window === 'undefined') return;
  const params = new URLSearchParams(window.location.search);
  if (query) {
    params.set('q', query);
  } else {
    params.delete('q');
  }
  if (status !== 'all') {
    params.set('status', status);
  } else {
    params.delete('status');
  }
  const qs = params.toString();
  const nextUrl = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
  window.history.replaceState(null, '', nextUrl);
}

function formatTieBreakers(
  tieBreakers?: { criterion: string; direction: string }[],
): string {
  if (!tieBreakers || tieBreakers.length === 0) {
    return 'score (desc) → solved (desc) → time taken (asc)';
  }
  return tieBreakers
    .map(
      (rule) =>
        `${rule.criterion === 'penalty' ? 'time taken' : rule.criterion} (${rule.direction.toLowerCase()})`,
    )
    .join(' → ');
}

export function LeaderboardTable({
  competitionId,
  entries: initialEntries,
  topK,
  competitionName,
  competitionDescription,
  competitionSlug,
  contestDate,
  snapshotVersion = null,
  namesRevision,
  isDraft,
  tieBreakers: initialTieBreakers,
  lastUpdated: initialLastUpdated,
  rounds: initialRounds = [],
  currentRound: initialCurrentRound = 1,
  viewingRound = 1,
  initialQuery = '',
  initialStatus = 'all',
}: LeaderboardTableProps) {
  const router = useRouter();

  const [entries, setEntries] = useState(initialEntries);
  const [tieBreakers, setTieBreakers] = useState<
    { criterion: string; direction: string }[] | undefined
  >(initialTieBreakers);
  const [lastUpdated, setLastUpdated] = useState<string | undefined>(initialLastUpdated);
  const [rounds, setRounds] = useState<CachedRoundInfo[]>(initialRounds);
  const [currentRound, setCurrentRound] = useState<number>(initialCurrentRound);

  const entriesRef = useRef(entries);
  useEffect(() => {
    entriesRef.current = entries;
  }, [entries]);
  const versionRef = useRef<number | null>(snapshotVersion);
  const namesRevisionRef = useRef(namesRevision);

  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [statusFilter, setStatusFilter] = useState<LeaderboardStatusFilter>(initialStatus);
  const [autoRefresh, setAutoRefresh] = useState(!isDraft);
  const [rankDeltas, setRankDeltas] = useState<Map<string, number> | null>(null);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [pdfState, setPdfState] = useState<'idle' | 'exporting' | 'error'>('idle');
  const manualRefreshAbortRef = useRef<AbortController | null>(null);
  const latestRequestRef = useRef(0);

  useEffect(() => {
    return () => {
      manualRefreshAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!rankDeltas) return;
    const timer = setTimeout(() => setRankDeltas(null), 3500);
    return () => clearTimeout(timer);
  }, [rankDeltas]);

  const fetchLatestStandings = useCallback(
    async (signal: AbortSignal) => {
      const request = ++latestRequestRef.current;
      let update;
      try {
        update = await readLeaderboard(
          {
            comp: competitionSlug,
            round: viewingRound,
            currentRound,
            version: versionRef.current,
            namesRevision: namesRevisionRef.current,
          },
          signal,
        );
      } catch {
        if (!signal.aborted && request === latestRequestRef.current) setRefreshFailed(true);
        return;
      }
      if (signal.aborted || request !== latestRequestRef.current) return;
      setRefreshFailed(false);
      if (update.unchanged) return;
      if (update.status !== 'PUBLISHED' || !update.snapshot) {
        router.refresh();
        return;
      }
      if (viewingRound === currentRound && update.currentRound > currentRound) {
        router.push(
          competitionSlug
            ? `/leaderboard?comp=${encodeURIComponent(competitionSlug)}`
            : '/leaderboard',
        );
        router.refresh();
        return;
      }

      const deltas = computeRankDeltas(entriesRef.current, update.entries);
      versionRef.current = update.snapshot.version;
      namesRevisionRef.current = update.namesRevision;
      setRankDeltas(deltas.size ? deltas : null);
      setEntries(update.entries);
      setTieBreakers(update.tieBreakers);
      setRounds(update.rounds);
      setCurrentRound(update.currentRound);
      setLastUpdated(update.snapshot.published_at || update.snapshot.generated_at);
    },
    [competitionSlug, currentRound, router, viewingRound],
  );

  useStandingsUpdates(autoRefresh, competitionId, async (signal) => {
    if (manualRefreshAbortRef.current) return;
    await fetchLatestStandings(signal);
  });

  async function handleManualRefresh() {
    manualRefreshAbortRef.current?.abort();
    const controller = new AbortController();
    manualRefreshAbortRef.current = controller;
    setIsRefreshing(true);
    try {
      await fetchLatestStandings(controller.signal);
    } finally {
      if (!controller.signal.aborted) {
        manualRefreshAbortRef.current = null;
        setIsRefreshing(false);
      }
    }
  }

  function handleQueryChange(nextQuery: string) {
    setSearchQuery(nextQuery);
    syncFilterParams(nextQuery, statusFilter);
  }

  function handleStatusChange(nextStatus: LeaderboardStatusFilter) {
    setStatusFilter(nextStatus);
    syncFilterParams(searchQuery, nextStatus);
  }

  function handleClearFilters() {
    setSearchQuery('');
    setStatusFilter('all');
    syncFilterParams('', 'all');
  }

  function handleRoundChange(nextRound: number) {
    const selected = rounds.find((r) => r.round_number === nextRound);
    const params = new URLSearchParams();
    if (competitionSlug) params.set('comp', competitionSlug);
    if (selected && selected.status !== 'CURRENT') {
      params.set('round', String(nextRound));
    }
    const qs = params.toString();
    router.push(qs ? `/leaderboard?${qs}` : '/leaderboard');
  }

  const filtered = useMemo(
    () => filterLeaderboardRows(entries, searchQuery, statusFilter),
    [entries, searchQuery, statusFilter],
  );

  const rankCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const row of entries) {
      counts.set(row.overall_rank, (counts.get(row.overall_rank) ?? 0) + 1);
    }
    return counts;
  }, [entries]);

  const hasBoundaryTies = useMemo(
    () => entries.some((row) => row.qualification_status === 'BOUNDARY_REVIEW'),
    [entries],
  );

  const leadingScore = entries.find((row) => row.overall_rank === 1)
    ?.total_score.toLocaleString('en-US') ?? '—';

  const filterButtons = useMemo((): [LeaderboardStatusFilter, string][] => {
    const base: [LeaderboardStatusFilter, string][] = [
      ['all', 'All'],
      ['qualified', 'Qualified'],
    ];
    if (hasBoundaryTies || statusFilter === 'boundary') {
      base.push(['boundary', 'Boundary review']);
    }
    return base;
  }, [hasBoundaryTies, statusFilter]);

  function handleExportCsv() {
    const headers = [
      'Rank',
      'HackerRank Handle',
      'Full Name',
      'Total Score',
      'Time Taken (HH:MM:SS)',
      'Qualification Status',
    ];
    const rows = filtered.map((row) =>
      [
        row.overall_rank,
        sanitizeCsvValue(row.external_id),
        sanitizeCsvValue(row.participant_name),
        row.total_score,
        sanitizeCsvValue(formatTimeTaken(row.penalty, '')),
        row.qualification_status,
      ].join(','),
    );

    const blob = new Blob([`\uFEFF${[headers.join(','), ...rows].join('\n')}`], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${competitionName.toLowerCase().replace(/[^a-z0-9]/g, '_')}_leaderboard.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  async function handleExportPdf() {
    setPdfState('exporting');
    try {
      const { exportLeaderboardPdf } = await import('@/lib/leaderboard/export-pdf');
      await exportLeaderboardPdf({
        competitionName,
        round: viewingRound,
        isDraft,
        topK,
        rows: filtered,
        total: entries.length,
      });
      setPdfState('idle');
    } catch {
      setPdfState('error');
    }
  }

  function handlePrint() {
    window.print();
  }

  const liveStatus = isDraft
    ? 'Draft preview'
    : !autoRefresh
      ? 'Paused'
      : refreshFailed
        ? 'Retrying'
        : 'Live';
  const updateAction = autoRefresh ? 'Pause updates' : 'Resume updates';

  return (
    <>
      <StandingsTitle
        title={competitionName}
        description={competitionDescription}
        date={contestDate}
        status={liveStatus}
      >
        {rounds.length > 0 && (
          <div className={styles.round}>
            <select
              id="round"
              aria-label="Round"
              value={viewingRound}
              onChange={(event) => handleRoundChange(Number(event.target.value))}
            >
              {rounds.map((round) => (
                <option key={round.round_number} value={round.round_number}>
                  Round {round.round_number}{round.status === 'COMPLETED' && ' (Completed)'}
                </option>
              ))}
            </select>
            <ChevronDown size={15} aria-hidden="true" />
          </div>
        )}
      </StandingsTitle>

      {isDraft && (
        <p role="status" className={styles.notice}>
          <strong>Draft preview.</strong> These standings have not been published yet.
        </p>
      )}

      <Podium entries={entries} rankDeltas={rankDeltas} />

      <div className={styles.board}>
        <aside>
          <dl className={styles.stats}>
            <div>
              <dt>Participants</dt>
              <dd>{entries.length}</dd>
            </div>
            <div>
              <dt>Qualifying spots</dt>
              <dd>Top {topK}</dd>
            </div>
            <div>
              <dt>Leading score</dt>
              <dd data-long={leadingScore.length > 8 || undefined}>{leadingScore}</dd>
            </div>
          </dl>
          {hasBoundaryTies && (
            <p role="status" className={styles.notice}>
              <strong>Boundary review.</strong> A tie at the top {topK} cutoff is under review.
            </p>
          )}
        </aside>

        <div>
          <div className={styles.filters}>
            <div className={styles.search}>
              <Search size={17} aria-hidden="true" />
              <input
                type="search"
                aria-label="Search participants"
                placeholder="Find a participant"
                value={searchQuery}
                onChange={(event) => handleQueryChange(event.target.value)}
              />
              {searchQuery && (
                <button type="button" aria-label="Clear search" onClick={() => handleQueryChange('')}>
                  <X size={16} aria-hidden="true" />
                </button>
              )}
            </div>
            <div className={styles.tabs} role="group" aria-label="Qualification filter">
              {filterButtons.map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={statusFilter === value}
                  onClick={() => handleStatusChange(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <ExportMenu
              empty={filtered.length === 0}
              preparingPdf={pdfState === 'exporting'}
              onCsv={handleExportCsv}
              onPdf={handleExportPdf}
              onPrint={handlePrint}
            />
          </div>
          {pdfState === 'exporting' && (
            <p role="status" className={styles.feedback}>Preparing PDF…</p>
          )}
          {pdfState === 'error' && (
            <p role="alert" className={styles.feedback}>PDF download failed. Retry Export PDF.</p>
          )}

          {filtered.length > 0 ? (
            <StandingsRows
              rows={filtered}
              rankCounts={rankCounts}
              rankDeltas={rankDeltas}
              topK={topK}
              showCutoff={statusFilter === 'all' && !searchQuery.trim()}
            />
          ) : (
            <div className={styles.empty}>
              <Search size={24} aria-hidden="true" />
              <h2>No participants found</h2>
              <p>No standings match this search and filter.</p>
              <button type="button" className={styles.action} onClick={handleClearFilters}>
                Clear filters
              </button>
            </div>
          )}

          <div className={styles.logs}>
            {lastUpdated && (
              <time dateTime={lastUpdated} suppressHydrationWarning>
                <Clock size={15} aria-hidden="true" />
                Updated {new Date(lastUpdated).toLocaleTimeString()}
              </time>
            )}
            <button
              type="button"
              aria-pressed={!autoRefresh}
              title={updateAction}
              aria-label={updateAction}
              onClick={() => setAutoRefresh((prev) => !prev)}
            >
              {autoRefresh ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
            </button>
            <button
              type="button"
              disabled={isRefreshing}
              title="Refresh scores"
              aria-label="Refresh scores"
              onClick={() => void handleManualRefresh()}
            >
              <RefreshCw size={14} className={isRefreshing ? 'motion-safe:animate-spin' : ''} aria-hidden="true" />
            </button>
            <p>Tiebreakers: {formatTieBreakers(tieBreakers)}</p>
          </div>
          <p role="status" className={styles.count}>
            Showing {filtered.length} of {entries.length} participants · Round {viewingRound}
          </p>
        </div>
      </div>
    </>
  );
}
