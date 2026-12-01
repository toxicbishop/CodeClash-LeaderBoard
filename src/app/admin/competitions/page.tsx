import Link from 'next/link';
import EmptyStateIcon from '@/components/EmptyStateIcon';
import { FatFooter } from '@/components/FatFooter';
import { AdminNav } from '@/components/AdminNav';
import { requireSuperAdmin } from '@/lib/auth/guards';
import { DeleteCompetitionButton } from './DeleteCompetitionButton';

export const instant = false;

export default async function AdminCompetitionsPage() {
  const { profile, supabase } = await requireSuperAdmin();

  const { data: competitions } = await supabase
    .from('competitions')
    .select('*, contest_sets(set_id, round_number, set_name, set_code)')
    .order('created_at', { ascending: false });

  return (
    <div className="min-h-screen flex flex-col bg-zinc-50 dark:bg-zinc-950">
      <AdminNav currentPath="/admin/competitions" adminName={profile.name} />

      <main className="flex-1 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center pb-6 border-b border-zinc-200 dark:border-zinc-800 gap-4">
          <div>
            <h1 className="text-2xl font-bold text-zinc-900 dark:text-zinc-50">Competitions</h1>
            <p className="text-sm text-zinc-500 dark:text-zinc-400 mt-1">Configure contests and their HackerRank contest sets.</p>
          </div>
          <Link href="/admin/competitions/new"
            className="px-3.5 py-2 text-xs font-medium rounded-lg atlas-primary text-white bg-indigo-600 hover:bg-indigo-500 transition-colors shadow-sm">
            + New Competition
          </Link>
        </div>

        <div className="mt-8">
          {(!competitions || competitions.length === 0) ? (
            <div className="text-center py-16 bg-white dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-800 p-8">
              <EmptyStateIcon name="trophy" />
              <h3 className="mt-4 text-base font-semibold text-zinc-900 dark:text-zinc-100">No Competitions Yet</h3>
              <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400 max-w-sm mx-auto">
                Create your first competition to configure contest sets and start syncing HackerRank leaderboards.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {competitions.map((comp) => {
                const sets = (comp.contest_sets as { set_id: string; round_number?: number | null; set_name: string; set_code: string }[]) ?? [];
                const uniqueSetCodes = Array.from(new Set(sets.map((s) => s.set_code)));
                const roundNumbers = Array.from(new Set(sets.map((s) => s.round_number ?? 1))).sort((a, b) => a - b);
                const roundsLabel =
                  sets.length === 0
                    ? '0 rounds'
                    : roundNumbers.length === 1
                    ? `1 round (Round ${roundNumbers[0]})`
                    : `${roundNumbers.length} rounds (${roundNumbers.map((r) => `R${r}`).join(', ')})`;
                return (
                  <div key={comp.competition_id}
                    className="flex flex-col justify-between rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 shadow-sm">
                    <div>
                      <div className="flex justify-between items-start">
                        <span data-status={comp.status} className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border ${
                          comp.status === 'PUBLISHED'        ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20' :
                          comp.status === 'APPROVED'         ? 'bg-blue-500/10 text-blue-600 dark:text-blue-400 border-blue-500/20' :
                          comp.status === 'READY_FOR_REVIEW' ? 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20' :
                          'bg-zinc-500/10 text-zinc-600 dark:text-zinc-400 border-zinc-500/20'
                        }`}>
                          {comp.status.replace(/_/g, ' ')}
                        </span>
                        <span className="text-xs text-zinc-500">Top-{comp.top_k}</span>
                      </div>

                      <h3 className="text-lg font-bold text-zinc-900 dark:text-zinc-50 mt-3">{comp.competition_name}</h3>
                      <p className="text-xs font-mono text-zinc-500 mt-0.5">/{comp.slug}</p>

                      <div className="mt-4 pt-4 border-t border-zinc-100 dark:border-zinc-800 space-y-1.5 text-xs text-zinc-600 dark:text-zinc-400">
                        <div className="flex justify-between">
                          <span>Contest Date:</span>
                          <span className="font-medium text-zinc-900 dark:text-zinc-200">
                            {new Date(comp.contest_date).toLocaleDateString()}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span>Rounds:</span>
                          <span className="font-semibold text-zinc-900 dark:text-zinc-200">
                            {roundsLabel}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span>Contest Sets:</span>
                          <span className="font-semibold text-zinc-900 dark:text-indigo-400">
                            {uniqueSetCodes.length} {uniqueSetCodes.length === 1 ? 'set' : 'sets'} ({uniqueSetCodes.join(', ') || '—'})
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-6 pt-4 border-t border-zinc-100 dark:border-zinc-800 flex items-center justify-between gap-3">
                      <Link href={`/admin/competitions/${comp.competition_id}`} prefetch={false}
                        className={comp.status === 'READY_FOR_REVIEW'
                          ? 'atlas-primary rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-500'
                          : 'text-xs font-semibold text-zinc-700 dark:text-indigo-400 hover:underline'}>
                        {comp.status === 'READY_FOR_REVIEW' ? 'Review submissions' : 'Manage sets & approvals'} →
                      </Link>
                      <DeleteCompetitionButton
                        competitionId={comp.competition_id}
                        competitionName={comp.competition_name}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>

      <FatFooter />
    </div>
  );
}
