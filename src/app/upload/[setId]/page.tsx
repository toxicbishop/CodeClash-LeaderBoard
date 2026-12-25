import Link from 'next/link';
import { notFound } from 'next/navigation';
import { requireMasterLabAdmin } from '@/lib/auth/guards';
import { isContestSyncOpen } from '@/lib/hackerrank/sync';
import type { AutoSyncStatus } from '@/types/database';
import { BackgroundSyncStatus } from '../BackgroundSyncStatus';
import SyncSetClient from './SyncSetClient';
import { FatFooter } from '@/components/FatFooter';
import { WorkspaceView } from '@/components/workspace/WorkspaceView';
import workspace from '@/components/workspace/Workspace.module.css';
import { LabHeader } from '../LabHeader';
import styles from '../Lab.module.css';

export const instant = false;

interface PageProps {
  params: Promise<{ setId: string }>;
}

export default async function ContestSetSyncDetailPage({ params }: PageProps) {
  const { setId } = await params;
  const { profile, supabase } = await requireMasterLabAdmin();

  const [{ data: set }, { data: uploads }] = await Promise.all([
    supabase
      .from('contest_sets')
      .select(
        'set_id, competition_id, round_number, set_name, set_code, hackerrank_slug, hr_session_cookie, lab_incharge_name, auto_sync_status, auto_sync_rejection_reason, sync_succeeded_at, sync_error, created_at, competitions(competition_name)',
      )
      .eq('set_id', setId)
      .single(),
    supabase
      .from('uploads')
      .select('upload_id, status, record_count, upload_version, uploaded_at, rejection_reason, validation_errors, collision_flags')
      .eq('set_id', setId)
      .order('upload_version', { ascending: false })
      .limit(5),
  ]);

  if (!set) notFound();

  const syncOpen = await isContestSyncOpen(set.competition_id);
  const backgroundSync = Boolean(process.env.HACKERRANK_SYNC_SECRET);
  const hasSavedCookie = Boolean(set.hr_session_cookie);
  const latest = uploads?.[0];

  return (
    <WorkspaceView>
      <LabHeader name={profile.name} role={profile.role} context={set.set_name} />

      <main className={`${workspace.content} ${styles.stack}`}>
        <Link href="/upload" className={workspace.link}>← Back to Upload Portal</Link>
        <div className={styles.intro}>
          <div className={styles.cardHeader}>
            <div>
              <span className={workspace.eyebrow}>
                Contest Set Ingestion · Round {(set as { round_number?: number }).round_number ?? 1}
              </span>
              <h1 className={workspace.title}>
                {set.set_name} ({set.set_code})
              </h1>
              <p className={workspace.muted}>
                Target HackerRank Contest Slug: <strong className="font-mono">{set.hackerrank_slug}</strong>
              </p>
            </div>
            {latest && (
              <span
                className={`${styles.status} ${
                  latest.status === 'APPROVED'
                    ? styles.good
                    : latest.status === 'PENDING_APPROVAL'
                    ? styles.pending
                    : latest.status === 'REJECTED'
                    ? styles.bad
                    : styles.neutral
                }`}
              >
                {latest.status.replace(/_/g, ' ')}
              </span>
            )}
          </div>

          <div className={`${workspace.rule} mt-6 pt-5`}>
            <h2 className={`${workspace.heading} mb-4`}>
              Lab Credentials &amp; Auto-Sync
            </h2>
            {backgroundSync && (
              <div className={`${workspace.muted} mb-4 space-y-2`}>
                {syncOpen && <BackgroundSyncStatus />}
                <p>Last successful sync: {set.sync_succeeded_at ? new Date(set.sync_succeeded_at).toLocaleString() : 'Awaiting first successful sync'}</p>
                {set.sync_error && <p className="text-destructive">{set.sync_error}</p>}
              </div>
            )}
            {syncOpen ? <SyncSetClient
              backgroundSync={backgroundSync}
              key={backgroundSync ? set.set_id + set.auto_sync_status : set.set_id}
              hasPendingUpload={latest?.status === 'PENDING_APPROVAL'}
              setId={set.set_id}
              defaultSlug={set.hackerrank_slug}
              defaultInchargeName={set.lab_incharge_name ?? profile.name}
              initialAutoSyncStatus={((set.auto_sync_status as AutoSyncStatus | undefined) ?? 'PENDING')}
              initialRejectionReason={set.auto_sync_rejection_reason ?? null}
              hasSavedCookie={hasSavedCookie}
            /> : <p className={workspace.muted}>HackerRank sync has ended for this competition.</p>}
          </div>
        </div>

        {/* Sync History & Validation Report */}
        {latest && (
          <div className={`${workspace.panel} space-y-4`}>
            <h2 className={workspace.heading}>
              Latest Sync Report (v{latest.upload_version})
            </h2>

            <div className={styles.summary}>
              <div>
                <span className={workspace.muted}>Participants Staged:</span>
                <p className={workspace.panelTitle}>
                  {latest.record_count ?? 0}
                </p>
              </div>
              <div>
                <span className={workspace.muted}>Synced At:</span>
                <p className={workspace.panelTitle}>
                  {new Date(latest.uploaded_at).toLocaleString()}
                </p>
              </div>
              <div>
                <span className={workspace.muted}>Validation:</span>
                <p className={latest.validation_errors?.length ? styles.bad : styles.good}>
                  {latest.validation_errors?.length ? `${latest.validation_errors.length} Issues` : 'Passed Clean'}
                </p>
              </div>
              <div>
                <span className={workspace.muted}>Cross-Set Collisions:</span>
                <p className={latest.collision_flags?.length ? styles.pending : styles.neutral}>
                  {latest.collision_flags?.length ? `${latest.collision_flags.length} Flagged` : 'None'}
                </p>
              </div>
            </div>

            {/* Rejection Alert if rejected */}
            {latest.status === 'REJECTED' && latest.rejection_reason && (
              <div className={`${styles.notice} ${styles.bad}`}>
                <span className="font-bold">Rejection Feedback from Super Admin:</span>{' '}
                {latest.rejection_reason}
              </div>
            )}

            {/* Collision Flags Warning */}
            {latest.collision_flags && latest.collision_flags.length > 0 && (
              <div className={`${styles.notice} ${styles.pending} space-y-1`}>
                <span className="font-semibold">Notice: Cross-Set Participant Collisions Detected</span>
                <ul className="list-disc pl-5 space-y-0.5 mt-1">
                  {latest.collision_flags.map((c: { external_id: string; conflicting_set_name: string }, i: number) => (
                    <li key={i}>
                      User <strong className="font-mono">{c.external_id}</strong> also appears in{' '}
                      <strong>{c.conflicting_set_name}</strong>.
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </main>

      <FatFooter className={styles.footer} />
    </WorkspaceView>
  );
}
