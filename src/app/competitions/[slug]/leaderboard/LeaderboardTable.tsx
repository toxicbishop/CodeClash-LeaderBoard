'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { motion, useReducedMotion } from 'framer-motion';
import {
  Award,
  Download,
  FileText,
  Pause,
  Play,
  Printer,
  RefreshCw,
  Search,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { readLeaderboard } from '@/app/leaderboard/live-updates';
import {
  QualificationStatusBadge,
  RankBadge,
  RankDelta,
} from '@/components/leaderboard/ranking';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { CachedLeaderboardRow, CachedRoundInfo } from '@/lib/leaderboard/cache';
import {
  computeRankDeltas,
  filterLeaderboardRows,
  formatSolvedCount,
  formatTimeTaken,
  type LeaderboardStatusFilter,
} from '@/lib/leaderboard/view-helpers';
import { usePolling } from '@/lib/use-polling';

interface LeaderboardTableProps {
  entries: CachedLeaderboardRow[];
  topK: number;
  competitionName: string;
  competitionDescription?: string | null;
  competitionSlug?: string;
  contestDate?: string | null;
  snapshotVersion?: number | null;
  isDraft: boolean;
  tieBreakers?: { criterion: string; direction: string }[];
  lastUpdated?: string;
  rounds?: CachedRoundInfo[];
  currentRound?: number;
  viewingRound?: number;
  initialQuery?: string;
  initialStatus?: LeaderboardStatusFilter;
}

const DESKTOP_GRID_COLS =
  'md:grid-cols-[90px_minmax(180px,1fr)_80px_70px_95px_100px_150px]';

function sanitizeCsvCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  let text = String(value).trim();
  if (/^[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (
    text.includes(',') ||
    text.includes('"') ||
    text.includes('\n') ||
    text.includes('\r')
  ) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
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
  entries: initialEntries,
  topK,
  competitionName,
  competitionDescription,
  competitionSlug,
  contestDate,
  snapshotVersion = null,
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
  const reducedMotion = useReducedMotion();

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

  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [statusFilter, setStatusFilter] = useState<LeaderboardStatusFilter>(initialStatus);
  const [autoRefresh, setAutoRefresh] = useState(!isDraft);
  const [rankDeltas, setRankDeltas] = useState<Map<string, number> | null>(null);
  const [refreshFailed, setRefreshFailed] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [pdfState, setPdfState] = useState<'idle' | 'exporting' | 'error'>('idle');
  const manualRefreshAbortRef = useRef<AbortController | null>(null);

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
      const update = await readLeaderboard(
        {
          comp: competitionSlug,
          round: viewingRound,
          currentRound,
          version: versionRef.current,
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
      setRankDeltas(deltas.size ? deltas : null);
      setEntries(update.entries);
      setTieBreakers(update.tieBreakers);
      setRounds(update.rounds);
      setCurrentRound(update.currentRound);
      setLastUpdated(update.snapshot.published_at || update.snapshot.generated_at);
    },
    [competitionSlug, currentRound, router, viewingRound],
  );

  usePolling(autoRefresh, async (signal) => {
    if (document.hidden) return;
    try {
      await fetchLatestStandings(signal);
    } catch {
      if (!signal.aborted) setRefreshFailed(true);
    }
  });

  async function handleManualRefresh() {
    manualRefreshAbortRef.current?.abort();
    const controller = new AbortController();
    manualRefreshAbortRef.current = controller;
    setIsRefreshing(true);
    try {
      await fetchLatestStandings(controller.signal);
    } catch {
      if (!controller.signal.aborted) setRefreshFailed(true);
    } finally {
      if (!controller.signal.aborted) setIsRefreshing(false);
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

  const leadingScore = entries[0]?.total_score ?? 0;

  const filterButtons = useMemo((): [LeaderboardStatusFilter, string][] => {
    const base: [LeaderboardStatusFilter, string][] = [
      ['all', 'All participants'],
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
        sanitizeCsvCell(row.external_id),
        sanitizeCsvCell(row.participant_name),
        row.total_score,
        sanitizeCsvCell(formatTimeTaken(row.penalty, '')),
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
    URL.revokeObjectURL(url);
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
    ? { dotClass: 'bg-warning', label: 'Draft preview' }
    : !autoRefresh
      ? { dotClass: 'bg-warning', label: 'Paused' }
      : refreshFailed
        ? { dotClass: 'bg-warning', label: 'Retrying' }
        : { dotClass: 'live-dot bg-success', label: 'Live' };

  return (
    <div>
      {/* Title & Round Controls */}
      <div className="flex flex-wrap items-start justify-between gap-5">
        <div>
          <p className="mb-2 text-xs font-medium uppercase text-muted-foreground">
            The CodeClash challenge
          </p>
          <h1 className="text-3xl font-bold sm:text-4xl">{competitionName}</h1>
          <p className="mt-3 text-sm text-muted-foreground">
            {competitionDescription || 'Every lab. One ranking.'}
            {contestDate ? <span> · {contestDate}</span> : null}
            {isDraft ? (
              <span className="ml-2 font-medium text-warning">· Draft preview</span>
            ) : null}
          </p>
        </div>

        {rounds.length > 0 && (
          <div className="flex items-center gap-3 no-print">
            <label htmlFor="round" className="text-sm text-muted-foreground">
              Round
            </label>
            <select
              id="round"
              value={viewingRound}
              onChange={(event) => handleRoundChange(Number(event.target.value))}
              className="h-10 rounded-md border border-input bg-background px-3 text-sm font-medium"
            >
              {rounds.map((r) => (
                <option key={r.round_number} value={r.round_number}>
                  {r.status === 'CURRENT'
                    ? `Round ${r.round_number}`
                    : `Round ${r.round_number} (Completed)`}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Draft Notification Banner */}
      {isDraft && (
        <div
          role="status"
          className="mt-6 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-xs"
        >
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-warning" aria-hidden="true" />
            <span className="font-semibold">Draft preview mode</span>
            <span className="text-muted-foreground">
              — This consolidated ranking has not been publicly released yet.
            </span>
          </div>
          <span className="font-mono text-xs text-muted-foreground">Unpublished draft</span>
        </div>
      )}

      {/* Boundary Tie Warning Banner */}
      {hasBoundaryTies && (
        <div
          role="status"
          className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/40 bg-warning/10 px-4 py-3 text-xs"
        >
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-warning" aria-hidden="true" />
            <span className="font-semibold">Boundary review active:</span>
            <span className="text-muted-foreground">
              Contestants share identical scores at the Top-{topK} cutoff threshold.
            </span>
          </div>
          <span className="rounded bg-warning/20 px-2 py-0.5 font-mono text-xs font-medium text-warning">
            Review required
          </span>
        </div>
      )}

      {/* 3-Column Summary Strip */}
      <div className="my-8 grid grid-cols-3 divide-x divide-border border-y border-border py-5">
        <div>
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Users className="size-4" aria-hidden="true" />
            Participants
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">{entries.length}</p>
        </div>
        <div className="pl-4 sm:pl-8">
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Trophy className="size-4" aria-hidden="true" />
            Qualifying spots
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold tabular-nums">Top {topK}</p>
        </div>
        <div className="pl-4 sm:pl-8">
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <Award className="size-4" aria-hidden="true" />
            Leading score
          </p>
          <p className="mt-2 font-mono text-lg font-semibold tabular-nums sm:text-2xl">
            {leadingScore.toLocaleString()}
          </p>
        </div>
      </div>

      {/* Filter & Action Toolbar */}
      <div className="mb-5 flex flex-wrap items-center justify-between gap-4 no-print">
        <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto">
          <div className="relative w-full sm:w-72">
            <Search
              className="pointer-events-none absolute left-3 top-3 size-4 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              aria-label="Search participants"
              placeholder="Search name or handle…"
              value={searchQuery}
              onChange={(event) => handleQueryChange(event.target.value)}
              className="h-10 pl-9 pr-10"
            />
            {searchQuery && (
              <Button
                type="button"
                size="icon"
                variant="ghost"
                aria-label="Clear search"
                onClick={() => handleQueryChange('')}
                className="absolute right-0.5 top-0.5"
              >
                <X aria-hidden="true" />
              </Button>
            )}
          </div>

          <div className="flex flex-wrap gap-1" role="group" aria-label="Qualification filter">
            {filterButtons.map(([value, label]) => (
              <Button
                key={value}
                type="button"
                variant={statusFilter === value ? 'secondary' : 'ghost'}
                size="sm"
                aria-pressed={statusFilter === value}
                onClick={() => handleStatusChange(value)}
              >
                {label}
              </Button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
          >
            <Download aria-hidden="true" />
            Export CSV
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void handleExportPdf()}
            disabled={pdfState === 'exporting' || filtered.length === 0}
          >
            <FileText aria-hidden="true" />
            {pdfState === 'exporting' ? 'Preparing PDF…' : 'Export PDF'}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handlePrint}
            className="hidden sm:inline-flex"
          >
            <Printer aria-hidden="true" />
            Print
          </Button>
          {pdfState === 'error' && (
            <span role="alert" className="text-xs text-destructive">
              PDF download failed. Retry Export PDF.
            </span>
          )}
        </div>
      </div>

      {/* Status Row */}
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 text-xs text-muted-foreground">
        <span>
          {filtered.length} {filtered.length === 1 ? 'participant' : 'participants'} · Round{' '}
          {viewingRound}
        </span>

        <div className="flex flex-wrap items-center gap-3">
          <span className="flex items-center gap-1.5">
            <span className={`size-1.5 rounded-full ${liveStatus.dotClass}`} aria-hidden="true" />
            {liveStatus.label}
          </span>
          {lastUpdated && (
            <span className="hidden sm:inline" suppressHydrationWarning>
              Updated {new Date(lastUpdated).toLocaleTimeString()}
            </span>
          )}
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="no-print"
            aria-pressed={!autoRefresh}
            title={autoRefresh ? 'Pause updates' : 'Resume updates'}
            aria-label={autoRefresh ? 'Pause updates' : 'Resume updates'}
            onClick={() => setAutoRefresh((prev) => !prev)}
          >
            {autoRefresh ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
          </Button>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="no-print"
            disabled={isRefreshing}
            title="Refresh scores"
            aria-label="Refresh scores"
            onClick={() => void handleManualRefresh()}
          >
            <RefreshCw className={isRefreshing ? 'animate-spin' : ''} aria-hidden="true" />
          </Button>
        </div>
      </div>

      {/* Standings List */}
      <div role="table" aria-label="Participant standings" className="border-y border-border">
        <div
          role="row"
          className={`hidden ${DESKTOP_GRID_COLS} gap-3 border-b border-border bg-secondary/50 px-4 py-3 text-xs text-muted-foreground md:grid`}
        >
          {['Rank', 'Participant', 'Set', 'Solved', 'Time', 'Score', 'Status'].map((title) => (
            <span role="columnheader" key={title}>
              {title}
            </span>
          ))}
        </div>

        {filtered.map((row, index) => {
          const handleKey = row.external_id.toLowerCase();
          const delta = rankDeltas?.get(handleKey) ?? 0;
          const isTied = (rankCounts.get(row.overall_rank) ?? 0) > 1;
          const solvedText = formatSolvedCount(row.problems_solved);
          const timeText = formatTimeTaken(row.penalty);
          const mobileMeta =
            row.problems_solved !== null && Number.isFinite(row.problems_solved)
              ? `${solvedText} solved`
              : timeText;
          const nextRow = index < filtered.length - 1 ? filtered[index + 1] : null;
          const showCutoffDivider =
            statusFilter === 'all' &&
            !searchQuery.trim() &&
            row.qualification_status !== 'NOT_QUALIFIED' &&
            nextRow !== null &&
            nextRow.qualification_status === 'NOT_QUALIFIED';

          return (
            <motion.div
              layout={!reducedMotion}
              transition={{ duration: 0.55 }}
              key={handleKey}
            >
              <div
                role="row"
                data-participant={handleKey}
                className={`grid grid-cols-[72px_minmax(0,1fr)_auto] items-center gap-3 border-b border-border px-2 py-4 ${DESKTOP_GRID_COLS} md:px-4 ${delta > 0 ? 'bg-highlight/40' : ''}`}
              >
                <div role="cell" className="flex items-center gap-1">
                  <RankBadge rank={row.overall_rank} isTied={isTied} />
                  <RankDelta delta={delta} />
                </div>

                <div role="cell" className="min-w-0">
                  <p className="truncate text-sm font-semibold">{row.participant_name}</p>
                  <p className="mt-1 truncate font-mono text-xs text-muted-foreground">
                    @{row.external_id}
                  </p>
                  <div className="mt-2 md:hidden">
                    <QualificationStatusBadge status={row.qualification_status} topK={topK} />
                  </div>
                </div>

                <span
                  role="cell"
                  className="hidden truncate font-mono text-sm text-muted-foreground md:block"
                  title={row.set_name}
                >
                  {row.set_code || row.set_name}
                </span>

                <span role="cell" className="hidden font-mono text-sm tabular-nums md:block">
                  {solvedText}
                </span>

                <span
                  role="cell"
                  className="hidden font-mono text-sm tabular-nums text-muted-foreground md:block"
                >
                  {timeText}
                </span>

                <div role="cell" className="text-right md:text-left">
                  <p className="font-mono text-base font-semibold tabular-nums text-primary">
                    {row.total_score.toLocaleString()}
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground md:hidden">{mobileMeta}</p>
                </div>

                <div role="cell" className="hidden md:block">
                  <QualificationStatusBadge status={row.qualification_status} topK={topK} />
                </div>
              </div>

              {showCutoffDivider && (
                <div className="flex items-center justify-center gap-3 border-y border-brand/40 bg-accent/40 py-2 text-xs font-medium text-primary">
                  <span className="h-px w-8 bg-brand/40" aria-hidden="true" />
                  <span>Top {topK} qualification cut-off</span>
                  <span className="h-px w-8 bg-brand/40" aria-hidden="true" />
                </div>
              )}
            </motion.div>
          );
        })}

        {filtered.length === 0 && (
          <div className="py-16 text-center">
            <Search className="mx-auto mb-4 size-6 text-muted-foreground" aria-hidden="true" />
            <h2 className="font-semibold">No participants found</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              No standings match this search and filter.
            </p>
            <Button
              type="button"
              variant="outline"
              className="mt-5"
              onClick={handleClearFilters}
            >
              Clear filters
            </Button>
          </div>
        )}
      </div>

      {/* Tiebreaker & Summary Footer */}
      <div className="mt-6 flex flex-col items-start justify-between gap-3 text-xs text-muted-foreground sm:flex-row sm:items-center">
        <p>
          Showing <span className="font-medium text-foreground">{filtered.length}</span> of{' '}
          <span className="font-medium text-foreground">{entries.length}</span> participants.
        </p>
        <p className="font-mono text-xs">Tiebreakers: {formatTieBreakers(tieBreakers)}</p>
      </div>
    </div>
  );
}
