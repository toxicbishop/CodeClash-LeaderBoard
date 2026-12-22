import { requireMasterLabAdmin } from '@/lib/auth/guards';
import { logout } from '@/app/login/actions';
import EmptyStateIcon from '@/components/EmptyStateIcon';
import { FatFooter } from '@/components/FatFooter';
import { isValidUuid } from '@/lib/validation/uuid';
import { isContestSyncOpen } from '@/lib/hackerrank/sync';
import { LabAddSetForm } from './LabAddSetForm';
import { BackgroundSyncStatus } from './BackgroundSyncStatus';
import { DashboardAutoSync, type DashboardSyncSetItem } from './DashboardAutoSync';
import type { AutoSyncStatus } from '@/types/database';
import Link from 'next/link';

export const instant = false;

interface PageProps {
  searchParams?: Promise<{ comp?: string }>;
}

export default async function UploadDashboardPage({ searchParams }: PageProps) {
  const { profile, supabase } = await requireMasterLabAdmin();
  const resolvedParams = searchParams ? await searchParams : undefined;
  const requestedCompId = resolvedParams?.comp;

  // Fetch all competitions so uploaders can switch between contests instead of being stuck on limit(1)
  const { data: competitions } = await supabase
    .from('competitions')
    .select(
      'competition_id, competition_name, contest_date, top_k, status, created_at, contest_sets(set_id, round_number, set_name, set_code, hackerrank_slug, lab_incharge_name, auto_sync_status, sync_succeeded_at, sync_error, uploads(upload_id, status, record_count, upload_version, uploaded_at))',
    )
    .order('created_at', { ascending: false });

  const backgroundSync = Boolean(process.env.HACKERRANK_SYNC_SECRET);
  const allCompetitions = competitions ?? [];
  const competition =
    (requestedCompId && isValidUuid(requestedCompId)
      ? allCompetitions.find((c) => c.competition_id === requestedCompId)
      : undefined) ??
    allCompetitions[0] ??
    null;

  const syncOpen = competition && await isContestSyncOpen(competition.competition_id);
  const statusClass = (status: string) => {
    switch (status) {
      case 'APPROVED':         return 'text-emerald-600 dark:text-emerald-400';
      case 'PENDING_APPROVAL': return 'text-amber-600 dark:text-amber-400';
      case 'REJECTED':         return 'text-red-600 dark:text-red-400';
      case 'VALIDATION_FAILED':return 'text-orange-600 dark:text-orange-400';
      case 'SYNCING':          return 'text-blue-600 dark:text-blue-400';
      default:                 return 'text-zinc-600 dark:text-zinc-400';
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-zinc-50 dark:bg-zinc-950">
      {/* Header */}
      <header className="border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16">
            <div className="flex items-center space-x-3">
              <span className="text-xs font-bold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">
                Upload Portal
              </span>
              <span className="text-zinc-300 dark:text-zinc-700">/</span>
              <span className="font-semibold text-zinc-900 dark:text-zinc-50">Code Clash 2026</span>
            </div>
            <div className="flex items-center space-x-4">
              <span className="text-sm text-zinc-500 dark:text-zinc-400 hidden sm:inline">
                {profile.name} · {profile.role.replace(/_/g, ' ')}
              </span>
              <form action={logout}>
                <button type="submit"
                  className="px-3 py-1.5 text-xs font-medium rounded-lg text-zinc-700 dark:text-zinc-300 bg-zinc-100 dark:bg-zinc-800 hover:bg-zinc-200 dark:hover:bg-zinc-700 transition-colors">
                  Sign out
                </button>
              </form>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {!competition ? (
          <div className="text-center py-16 bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-8 shadow-sm">
            <EmptyStateIcon name="flag" />
            <h2 className="mt-4 text-xl font-bold text-zinc-900 dark:text-zinc-50">No Active Competition</h2>
            <p className="mt-2 text-sm text-zinc-500 max-w-md mx-auto">
              The Super Admin has not yet configured a competition. Contact them to set up the contest sets.
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {allCompetitions.length > 1 && (
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-4 py-3 shadow-sm flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-zinc-500 mr-1">Competition:</span>
                {allCompetitions.map((compItem) => {
                  const isSelected = compItem.competition_id === competition.competition_id;
                  return (
                    <Link
                      key={compItem.competition_id}
                      href={`/upload?comp=${compItem.competition_id}`}
                      className={`px-3 py-1 rounded-lg text-xs font-medium transition-colors ${
                        isSelected
                          ? 'bg-indigo-600 text-white'
                          : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300 hover:bg-zinc-200 dark:hover:bg-zinc-700'
                      }`}
                    >
                      {compItem.competition_name}
                    </Link>
                  );
                })}
              </div>
            )}

            {/* Competition card */}
            <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 shadow-sm">
              <div className="flex justify-between items-start">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-400">Active Competition</span>
                  <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-50 mt-1">{competition.competition_name}</h1>
                  <p className="text-sm text-zinc-500 mt-1">
                    Contest Date: <span className="font-semibold text-zinc-900 dark:text-zinc-100">{new Date(competition.contest_date).toLocaleDateString()}</span>
                    &nbsp;·&nbsp; Top-K: <span className="font-semibold text-indigo-600 dark:text-indigo-400">Top {competition.top_k}</span>
                  </p>
                </div>
                <span className={`inline-flex items-center text-xs font-medium ${statusClass(competition.status)}`}>
                  {competition.status.replace(/_/g, ' ')}
                </span>
              </div>
            </div>

            {/* Add Lab / Contest Set */}
            <LabAddSetForm
              competitionId={competition.competition_id}
              defaultInchargeName={profile.name}
              existingSets={
                (competition.contest_sets as { set_code: string; round_number?: number }[] | null) ?? []
              }
            />

            {/* Automatic Multi-Set Sync Runner */}
            {!syncOpen ? <p className="text-sm text-muted-foreground">HackerRank sync has ended for this competition.</p>
            : backgroundSync ? <BackgroundSyncStatus /> : <DashboardAutoSync
              key={competition.competition_id}
              sets={
                [
                  ...((competition.contest_sets as {
                    set_id: string;
                    round_number?: number;
                    set_name: string;
                    set_code: string;
                    hackerrank_slug: string;
                    lab_incharge_name?: string | null;
                    auto_sync_status?: string;
                    uploads: { upload_id: string; status: string; upload_version: number }[];
                  }[]) ?? []),
                ]
                  .sort((a, b) => (a.round_number ?? 1) - (b.round_number ?? 1) || a.set_code.localeCompare(b.set_code))
                  .map((s): DashboardSyncSetItem => {
                    const latestUpload = [...(s.uploads ?? [])].sort(
                      (a, b) => b.upload_version - a.upload_version,
                    )[0];
                    return {
                      set_id: s.set_id,
                      round_number: s.round_number ?? 1,
                      set_name: s.set_name,
                      lab_incharge_name: s.lab_incharge_name ?? null,
                      auto_sync_status: (s.auto_sync_status as AutoSyncStatus | undefined) ?? 'PENDING',
                      latest_upload_status: latestUpload?.status ?? null,
                    };
                  })
              }
            />}

            {/* Contest set sync cards */}
            <div>
              <h2 className="text-lg font-bold text-zinc-900 dark:text-zinc-50 mb-4">Contest Sets — Sync from HackerRank</h2>
              {(!competition.contest_sets || competition.contest_sets.length === 0) ? (
                <div className="text-center py-10 bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-6">
                  <p className="text-sm text-zinc-500">No contest sets configured yet. Add your Lab / Contest Set above to send an approval request.</p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {[...(competition.contest_sets as {
                    set_id: string; round_number?: number; set_name: string; set_code: string; hackerrank_slug: string;
                    lab_incharge_name?: string | null; auto_sync_status?: string;
                    sync_succeeded_at: string | null; sync_error: string | null;
                    uploads: { upload_id: string; status: string; record_count: number | null; upload_version: number; uploaded_at: string }[]
                  }[])]
                    .sort((a, b) => (a.round_number ?? 1) - (b.round_number ?? 1) || a.set_code.localeCompare(b.set_code))
                    .map((set) => {
                    const sortedUploads = [...(set.uploads ?? [])].sort((a, b) => b.upload_version - a.upload_version);
                    const latest = sortedUploads[0];
                    const autoStatus = set.auto_sync_status ?? 'PENDING';
                    const autoStatusLabel = !syncOpen ? 'SYNC ENDED' :
                      autoStatus === 'APPROVED'
                        ? 'LIVE AUTO-SYNC'
                        : autoStatus === 'REJECTED'
                        ? 'CANCELLED / REJECTED'
                        : latest
                        ? 'AWAITING APPROVAL'
                        : 'NOT REQUESTED';
                    const autoStatusClass = !syncOpen ? 'text-muted-foreground' :
                      autoStatus === 'APPROVED'
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : autoStatus === 'REJECTED'
                        ? 'text-red-600 dark:text-red-400'
                        : latest
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-zinc-600 dark:text-zinc-400';

                    return (
                      <div key={set.set_id}
                        className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-sm">
                        <div className="flex justify-between items-start mb-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <span className="px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-mono text-[10px] font-semibold">
                                Round {set.round_number ?? 1}
                              </span>
                              <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-50">{set.set_name}</h3>
                            </div>
                            <p className="text-xs font-mono text-zinc-500 mt-0.5">{set.hackerrank_slug}</p>
                            {set.lab_incharge_name && (
                              <p className="text-[11px] text-zinc-500 mt-0.5">
                                In-Charge: <span className="font-medium text-zinc-700 dark:text-zinc-300">{set.lab_incharge_name}</span>
                              </p>
                            )}
                          </div>
                          <span className={`inline-flex items-center text-xs font-medium ${autoStatusClass}`}>
                            {autoStatusLabel}
                          </span>
                        </div>

                        {backgroundSync && (
                          <div className="mb-2 text-xs text-muted-foreground">
                            Last successful sync: {set.sync_succeeded_at ? new Date(set.sync_succeeded_at).toLocaleString() : 'Awaiting first successful sync'}
                            {set.sync_error && <p className="text-destructive">{set.sync_error}</p>}
                          </div>
                        )}
                        {latest && (
                          <div className="text-xs text-zinc-500 space-y-0.5 mb-4">
                            <div>{latest.record_count ?? 0} participants synced · v{latest.upload_version}</div>
                            <div>Last upload: {new Date(latest.uploaded_at).toLocaleString()}</div>
                          </div>
                        )}

                        <Link
                          href={`/upload/${set.set_id}`}
                          prefetch={false}
                          className="inline-block w-full text-center px-4 py-2 text-xs font-semibold rounded-lg text-white bg-indigo-600 hover:bg-indigo-500 transition-colors">
                          {!syncOpen ? 'View sync history' : autoStatus === 'APPROVED'
                            ? 'Open Live Auto-Sync'
                            : autoStatus === 'REJECTED'
                            ? 'Edit & Re-send Request'
                            : latest
                            ? 'View Request / Auto-Sync'
                            : 'Configure & Send Approval Request'}
                        </Link>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      <FatFooter />
    </div>
  );
}
