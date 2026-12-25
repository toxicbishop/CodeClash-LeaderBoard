import { requireMasterLabAdmin } from '@/lib/auth/guards';
import { WorkspaceView } from '@/components/workspace/WorkspaceView';
import { LabHeader } from './LabHeader';
import workspace from '@/components/workspace/Workspace.module.css';
import styles from './Lab.module.css';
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
      case 'APPROVED': return styles.good;
      case 'PENDING_APPROVAL': return styles.pending;
      case 'REJECTED': return styles.bad;
      case 'VALIDATION_FAILED': return styles.bad;
      case 'SYNCING': return styles.pending;
      default: return styles.neutral;
    }
  };

  return (
    <WorkspaceView>
      <LabHeader name={profile.name} role={profile.role} />

      <main className={`${workspace.content} ${styles.stack}`}>
        {!competition ? (
          <div className={`${workspace.panel} text-center py-16`}>
            <EmptyStateIcon name="flag" />
            <h2 className={`${workspace.heading} mt-4`}>No Active Competition</h2>
            <p className={`${workspace.muted} mt-2 max-w-md mx-auto`}>
              The Super Admin has not yet configured a competition. Contact them to set up the contest sets.
            </p>
          </div>
        ) : (
          <div className={styles.stack}>
            {allCompetitions.length > 1 && (
              <div className={styles.tabs}>
                <span className={workspace.eyebrow}>Competition</span>
                {allCompetitions.map((compItem) => {
                  const isSelected = compItem.competition_id === competition.competition_id;
                  return (
                    <Link
                      key={compItem.competition_id}
                      href={`/upload?comp=${compItem.competition_id}`}
                      aria-current={isSelected ? 'page' : undefined}
                      className={workspace.button}
                    >
                      {compItem.competition_name}
                    </Link>
                  );
                })}
              </div>
            )}

            {/* Competition card */}
            <div className={styles.intro}>
              <div className={styles.cardHeader}>
                <div>
                  <span className={workspace.eyebrow}>Active Competition</span>
                  <h1 className={workspace.title}>{competition.competition_name}</h1>
                  <p className={workspace.muted}>
                    Contest Date: <strong>{new Date(competition.contest_date).toLocaleDateString()}</strong>
                    &nbsp;·&nbsp; Top-K: <strong>Top {competition.top_k}</strong>
                  </p>
                </div>
                <span className={`${styles.status} ${statusClass(competition.status)}`}>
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
              <h2 className={styles.sectionTitle}>Contest Sets — Sync from HackerRank</h2>
              {(!competition.contest_sets || competition.contest_sets.length === 0) ? (
                <div className={`${workspace.panel} text-center`}>
                  <p className={workspace.muted}>No contest sets configured yet. Add your Lab / Contest Set above to send an approval request.</p>
                </div>
              ) : (
                <div className={styles.cards}>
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
                    const autoStatusClass = !syncOpen ? styles.neutral :
                      autoStatus === 'APPROVED'
                        ? styles.good
                        : autoStatus === 'REJECTED'
                        ? styles.bad
                        : latest
                        ? styles.pending
                        : styles.neutral;

                    return (
                      <div key={set.set_id}
                        className={styles.card}>
                        <div className={styles.cardHeader}>
                          <div>
                            <div className="flex items-center gap-2">
                              <span className={workspace.eyebrow}>
                                Round {set.round_number ?? 1}
                              </span>
                              <h3 className={workspace.panelTitle}>{set.set_name}</h3>
                            </div>
                            <p className={`${workspace.muted} font-mono`}>{set.hackerrank_slug}</p>
                            {set.lab_incharge_name && (
                              <p className={workspace.muted}>
                                In-Charge: <strong>{set.lab_incharge_name}</strong>
                              </p>
                            )}
                          </div>
                          <span className={`${styles.status} ${autoStatusClass}`}>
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
                          <div className={`${workspace.muted} mt-3`}>
                            <div>{latest.record_count ?? 0} participants synced · v{latest.upload_version}</div>
                            <div>Last upload: {new Date(latest.uploaded_at).toLocaleString()}</div>
                          </div>
                        )}

                        <div className={styles.cardFooter}><Link
                          href={`/upload/${set.set_id}`}
                          prefetch={false}
                          className={workspace.primary}>
                          {!syncOpen ? 'View sync history' : autoStatus === 'APPROVED'
                            ? 'Open Live Auto-Sync'
                            : autoStatus === 'REJECTED'
                            ? 'Edit & Re-send Request'
                            : latest
                            ? 'View Request / Auto-Sync'
                            : 'Configure & Send Approval Request'}
                        </Link></div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </main>

      <FatFooter className={styles.footer} />
    </WorkspaceView>
  );
}
