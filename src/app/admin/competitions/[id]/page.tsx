import { formatContestDate } from '../../formatContestDate';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AdminNav } from '@/components/AdminNav';
import { requireSuperAdmin } from '@/lib/auth/guards';
import EmptyStateIcon from '@/components/EmptyStateIcon';
import { FatFooter } from '@/components/FatFooter';
import { LeaderboardControlPanel, Snapshot } from './LeaderboardControlPanel';
import { DeleteCompetitionButton } from '../DeleteCompetitionButton';
import { DeleteSetButton } from './DeleteSetButton';
import { SetAutoSyncActions } from './SetAutoSyncActions';
import { RosterImport } from './RosterImport';
import type { AutoSyncStatus } from '@/types/database';

export const instant = false;

interface PageProps { params: Promise<{ id: string }>; }

export default async function CompetitionDetailPage({ params }: PageProps) {
  const { profile, supabase } = await requireSuperAdmin();
  const { id: competitionId } = await params;

  const [{ data: competition }, { data: sets }, { data: snapshots }] = await Promise.all([
    supabase
      .from('competitions')
      .select('*')
      .eq('competition_id', competitionId)
      .single(),
    supabase
      .from('contest_sets')
      .select(
        'set_id, competition_id, round_number, set_name, set_code, hackerrank_slug, lab_incharge_name, auto_sync_status, auto_sync_rejection_reason, created_at, uploads(upload_id, status, record_count, upload_version, uploaded_at, rejection_reason)',
      )
      .eq('competition_id', competitionId)
      .order('round_number', { ascending: true })
      .order('set_code', { ascending: true }),
    supabase
      .from('leaderboard_snapshots')
      .select('*')
      .eq('competition_id', competitionId)
      .order('version', { ascending: false }),
  ]);

  if (!competition) notFound();

  const hasApprovedUploads = (sets || []).some((set) => {
    const uploads = (set.uploads as { status: string }[]) ?? [];
    return uploads.some((u) => u.status === 'APPROVED');
  });

  return (
    <div className="min-h-screen flex flex-col bg-zinc-50 dark:bg-zinc-950">
      <AdminNav currentPath="/admin/competitions" adminName={profile.name} />

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <Link href="/admin/competitions"
          className="text-xs font-semibold text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100">
          ← Back to Competitions
        </Link>

        {/* Competition banner */}
        <div className="mt-6 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 sm:p-8 shadow-sm">
          <div className="flex flex-col sm:flex-row justify-between items-start gap-4">
            <div>
              <span data-status={competition.status} className="inline-flex items-center text-xs font-medium text-indigo-600 dark:text-indigo-400">
                {competition.status.replace(/_/g, ' ')}
              </span>
              <h1 className="text-2xl sm:text-3xl font-bold text-zinc-900 dark:text-zinc-50 mt-2">
                {competition.competition_name}
              </h1>
              {competition.description && (
                <p className="mt-2 text-sm text-zinc-600 dark:text-zinc-400 max-w-3xl">{competition.description}</p>
              )}
            </div>
            <div className="flex flex-col items-start sm:items-end text-xs text-zinc-500 space-y-2">
              <div>Contest Date: <span className="font-semibold text-zinc-900 dark:text-zinc-100">{formatContestDate(competition.contest_date)}</span></div>
              <div>Qualifiers: <span className="font-semibold text-indigo-600 dark:text-indigo-400">Top {competition.top_k}</span></div>
              <DeleteCompetitionButton
                competitionId={competition.competition_id}
                competitionName={competition.competition_name}
                redirectToList
              />
            </div>
          </div>
        </div>

        {/* Pending One-Time Auto-Sync Requests */}
        {(() => {
          const pendingSets = (sets ?? [])
            .map((set) => {
              const uploads = (set.uploads as { upload_id: string; status: string; record_count: number | null; upload_version: number }[]) ?? [];
              const latest = [...uploads].sort((a, b) => b.upload_version - a.upload_version)[0];
              return { ...set, latest };
            })
            .filter((s) => (s.auto_sync_status ?? 'PENDING') === 'PENDING' && s.latest?.status === 'PENDING_APPROVAL');

          if (pendingSets.length === 0) return null;

          return (
            <div className="mt-8 rounded-xl border border-amber-500/30 bg-amber-500/5 p-6 shadow-sm space-y-4">
              <div>
                <h2 className="text-base font-bold text-amber-800 dark:text-amber-300">
                  Sync approvals ({pendingSets.length})
                </h2>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-0.5">
                  Approve once to start continuous auto-sync to the live leaderboard for that set.
                </p>
              </div>
              <div className="space-y-3">
                {pendingSets.map((req) => (
                  <div
                    key={req.set_id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4"
                  >
                    <div className="text-xs space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-mono text-[11px] font-semibold">
                          Round {(req as { round_number?: number }).round_number ?? 1}
                        </span>
                        <span className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
                          {req.lab_incharge_name || 'Lab In-Charge'}
                        </span>
                        <span className="text-zinc-400">·</span>
                        <span className="font-semibold text-indigo-600 dark:text-indigo-400">
                          {req.set_name} ({req.set_code})
                        </span>
                      </div>
                      <div className="font-mono text-zinc-500">
                        Slug: {req.hackerrank_slug} · {req.latest?.record_count ?? 0} participants verified
                      </div>
                    </div>
                    <SetAutoSyncActions
                      setId={req.set_id}
                      setName={req.set_name}
                      autoSyncStatus="PENDING"
                      hasPendingUpload={true}
                    />
                  </div>
                ))}
              </div>
            </div>
          );
        })()}

        {/* Contest Sets */}
        <div className="mt-10">
          <div className="flex flex-wrap justify-between items-center gap-3 pb-4 border-b border-zinc-200 dark:border-zinc-800">
            <div>
              <h2 className="text-xl font-bold text-zinc-900 dark:text-zinc-50">Contest Sets ({sets?.length ?? 0})</h2>
              <p className="text-xs text-zinc-500 mt-0.5">Each set maps to one HackerRank contest. Approve once to enable automatic live leaderboard updates.</p>
            </div>
            <div className="flex items-center gap-2">
              <Link href={`/upload?comp=${competitionId}`}
                className="inline-flex min-h-[42px] items-center px-3 py-1.5 text-xs font-medium rounded-lg border border-zinc-300 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800 transition-colors">
                Sync sets
              </Link>
              <Link href={`/admin/competitions/${competitionId}/sets/new`}
                className="px-3 py-1.5 text-xs font-medium rounded-lg atlas-primary text-white bg-indigo-600 hover:bg-indigo-500 transition-colors">
                Add set
              </Link>
            </div>
          </div>

          {(!sets || sets.length === 0) ? (
            <div className="text-center py-12 bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 mt-6 p-8">
              <EmptyStateIcon name="lab" />
              <h3 className="mt-3 text-base font-semibold text-zinc-900 dark:text-zinc-100">No Contest Sets Yet</h3>
              <p className="mt-1 text-xs text-zinc-500 max-w-sm mx-auto">
                Add contest sets (e.g. Set A, Set B) each linked to a HackerRank contest slug, or let Lab Admins add theirs on /upload.
              </p>
            </div>
          ) : (
            <div className="mt-6 overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm">
              <table data-responsive="wide" className="min-w-full divide-y divide-zinc-200 dark:divide-zinc-800 text-left text-sm">
                <thead className="atlas-table-heading bg-zinc-50 dark:bg-zinc-800/50 text-xs font-semibold uppercase text-zinc-500 tracking-wider">
                  <tr>
                    <th scope="col" className="px-6 py-3.5">Set &amp; In-Charge</th>
                    <th scope="col" className="px-6 py-3.5">HackerRank Slug</th>
                    <th scope="col" className="px-6 py-3.5">Auto-Sync Status</th>
                    <th scope="col" className="px-6 py-3.5">Records</th>
                    <th scope="col" className="px-6 py-3.5">Version</th>
                    <th scope="col" className="px-6 py-3.5">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
                  {sets.map((set) => {
                    const uploads = (set.uploads as { upload_id: string; status: string; record_count: number | null; upload_version: number; uploaded_at: string; rejection_reason: string | null }[]) ?? [];
                    const latest = [...uploads].sort((a, b) => b.upload_version - a.upload_version)[0];
                    const autoStatus = ((set.auto_sync_status as AutoSyncStatus | undefined) ?? 'PENDING');
                    const hasPendingUpload = latest?.status === 'PENDING_APPROVAL';

                    const badgeLabel =
                      autoStatus === 'APPROVED'
                        ? 'LIVE AUTO-SYNC'
                        : autoStatus === 'REJECTED'
                        ? 'CANCELLED / REJECTED'
                        : hasPendingUpload
                        ? 'AWAITING APPROVAL'
                        : (latest?.status ?? 'PENDING').replace(/_/g, ' ');

                    const badgeClass =
                      autoStatus === 'APPROVED'
                        ? 'atlas-positive text-emerald-600 dark:text-emerald-400'
                        : autoStatus === 'REJECTED'
                        ? 'text-red-600 dark:text-red-400'
                        : hasPendingUpload
                        ? 'atlas-review text-amber-600 dark:text-amber-400'
                        : 'text-zinc-600 dark:text-zinc-400';

                    return (
                      <tr key={set.set_id} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-800/30">
                        <td data-label="Contest set" className="px-6 py-4 font-semibold text-zinc-900 dark:text-zinc-100">
                          <div className="flex items-center gap-2">
                            <span className="px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 font-mono text-[10px] font-semibold">
                              R{(set as { round_number?: number }).round_number ?? 1}
                            </span>
                            <span>{set.set_name}</span>
                          </div>
                          <div className="text-[11px] font-mono text-zinc-400">{set.set_code}</div>
                          {set.lab_incharge_name && (
                            <div className="text-[11px] font-normal text-zinc-500 mt-0.5">
                              In-Charge: <span className="font-medium text-zinc-700 dark:text-zinc-300">{set.lab_incharge_name}</span>
                            </div>
                          )}
                        </td>
                        <td data-label="HackerRank slug" className="px-6 py-4 text-xs font-mono text-zinc-600 dark:text-zinc-300">
                          {set.hackerrank_slug}
                        </td>
                        <td data-label="Auto-sync" className="px-6 py-4">
                          <span className={`inline-flex items-center text-xs font-medium ${badgeClass}`}>
                            {badgeLabel}
                          </span>
                          {(set.auto_sync_rejection_reason || latest?.rejection_reason) && autoStatus === 'REJECTED' && (
                            <p className="mt-1 text-[10px] text-red-500 max-w-xs">
                              {set.auto_sync_rejection_reason || latest?.rejection_reason}
                            </p>
                          )}
                        </td>
                        <td data-label="Records" className="px-6 py-4 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                          {latest?.record_count ?? '—'}
                        </td>
                        <td data-label="Version" className="px-6 py-4 text-xs text-zinc-500">
                          {latest ? `v${latest.upload_version}` : '—'}
                        </td>
                        <td data-label="Actions" className="px-6 py-4 space-x-3 text-xs">
                          <SetAutoSyncActions
                            setId={set.set_id}
                            setName={set.set_name}
                            autoSyncStatus={autoStatus}
                            hasPendingUpload={hasPendingUpload}
                          />
                          {hasPendingUpload && (
                            <Link href={`/admin/competitions/${competitionId}/uploads/${latest.upload_id}/review`} prefetch={false}
                              className="font-medium text-zinc-500 hover:text-indigo-600 dark:hover:text-indigo-400 hover:underline">
                              Inspect
                            </Link>
                          )}
                          <DeleteSetButton
                            setId={set.set_id}
                            setName={set.set_name}
                            setCode={set.set_code}
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <RosterImport competitionId={competitionId} />

        {/* Leaderboard Snapshots & Actions */}
        <div className="mt-12 pt-10 border-t border-zinc-200 dark:border-zinc-800">
          <LeaderboardControlPanel
            competitionId={competitionId}
            competitionSlug={competition.slug}
            competitionStatus={competition.status}
            snapshots={(snapshots as unknown as Snapshot[]) || []}
            hasApprovedUploads={hasApprovedUploads}
            availableRounds={Array.from(
              new Set((sets ?? []).map((s) => (s as { round_number?: number }).round_number ?? 1)),
            ).sort((a, b) => a - b)}
          />
        </div>
      </main>

      <FatFooter currentCompetitionSlug={competition.slug} />
    </div>
  );
}
