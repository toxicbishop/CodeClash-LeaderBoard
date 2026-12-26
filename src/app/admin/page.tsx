import Link from 'next/link';
import { AdminNav } from '@/components/AdminNav';
import { requireSuperAdmin } from '@/lib/auth/guards';
import EmptyStateIcon from '@/components/EmptyStateIcon';
import { FatFooter } from '@/components/FatFooter';
import { AssignLabAdminCard } from './AssignLabAdminCard';
import { SetAutoSyncActions } from './competitions/[id]/SetAutoSyncActions';
import type { AutoSyncStatus } from '@/types/database';
import { ArrowRight } from 'lucide-react';
import { formatContestDate } from './formatContestDate';
import styles from './AdminSurface.module.css';

export const instant = false;

export default async function AdminDashboardPage() {
  const { profile, supabase } = await requireSuperAdmin();

  const [
    { count: competitionsCount },
    { count: setsCount },
    { count: usersCount },
    { data: recentCompetitions },
    { data: publishedCompetitions },
    { data: labAdmins },
    { data: pendingSetsRaw },
  ] = await Promise.all([
    supabase.from('competitions').select('*', { count: 'exact', head: true }),
    supabase.from('contest_sets').select('*', { count: 'exact', head: true }),
    supabase.from('users').select('*', { count: 'exact', head: true })
      .in('role', ['MASTER_LAB_ADMIN', 'HOD', 'PRINCIPAL']),
    supabase.from('competitions')
      .select('competition_id, competition_name, contest_date, status, top_k, contest_sets(set_id)')
      .order('created_at', { ascending: false })
      .limit(5),
    supabase.from('competitions')
      .select('competition_id, competition_name, slug, contest_date, status, top_k')
      .eq('status', 'PUBLISHED')
      .order('contest_date', { ascending: false })
      .limit(1),
    supabase.from('users')
      .select('user_id, name, email, account_status')
      .eq('role', 'MASTER_LAB_ADMIN')
      .order('created_at', { ascending: false }),
    supabase.from('contest_sets')
      .select('set_id, competition_id, set_name, set_code, hackerrank_slug, lab_incharge_name, auto_sync_status, competitions(competition_name), uploads!inner(upload_id, status, record_count, upload_version)')
      .eq('auto_sync_status', 'PENDING')
      .eq('uploads.status', 'PENDING_APPROVAL'),
  ]);

  const pendingApprovals = (pendingSetsRaw ?? [])
    .map((s) => {
      const uploads = (s.uploads as { upload_id: string; status: string; record_count: number | null; upload_version: number }[]) ?? [];
      const latest = uploads.sort((a, b) => b.upload_version - a.upload_version)[0];
      return { ...s, latest };
    })
    .filter((s) => s.latest?.status === 'PENDING_APPROVAL');
  const publishedCompetition = publishedCompetitions?.[0] ?? null;

  return (
    <div className="min-h-screen flex flex-col">
      <AdminNav currentPath="/admin" adminName={profile.name} />
      <main className={styles.dashboard}>
        <header className={styles.intro}>
          <h1>Competition Overview</h1>
          <div className={styles.shortcuts}>
            <Link href="/admin/users/new">Add staff account</Link>
            <Link href="/admin/competitions/new" className="atlas-primary">Create competition</Link>
          </div>
        </header>

        <dl className={styles.totals} aria-label="Platform totals">
          <div><dt>Competitions</dt><dd>{competitionsCount ?? '—'}</dd></div>
          <div><dt>Contest sets</dt><dd>{setsCount ?? '—'}</dd></div>
          <div><dt>Staff accounts</dt><dd>{usersCount ?? '—'}</dd></div>
        </dl>

        <div className={styles.overview}>
          <section aria-labelledby="recent-title">
            <div className={styles.sectionHead}>
              <h2 id="recent-title">Recent competitions</h2>
              <Link href="/admin/competitions">View all <ArrowRight size={16} aria-hidden /></Link>
            </div>
            {!recentCompetitions?.length ? (
              <div className="text-center py-10">
                <EmptyStateIcon name="flag" />
                <h3 className="mt-3">No competitions yet</h3>
                <p className={styles.note}>Create a competition to add contest sets and sync results.</p>
              </div>
            ) : (
              <ul>
                {recentCompetitions.map((comp) => {
                  const count = comp.contest_sets?.length ?? 0;
                  return (
                    <li key={comp.competition_id}>
                      <Link href={`/admin/competitions/${comp.competition_id}`} prefetch={false} className={styles.event}>
                        <span>
                          <strong>{comp.competition_name}</strong>
                          <span className={styles.note}>
                            {formatContestDate(comp.contest_date)} · {count} {count === 1 ? 'set' : 'sets'} · Top {comp.top_k}
                          </span>
                        </span>
                        <span data-status={comp.status}>{comp.status.replaceAll('_', ' ')}</span>
                        <ArrowRight size={18} aria-hidden />
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {pendingApprovals.length ? (
            <aside aria-labelledby="approvals-title" className={styles.approvals}>
              <div className={styles.sectionHead}>
                <h2 id="approvals-title">Sync approvals</h2>
                <span data-status="PENDING">{pendingApprovals.length} pending</span>
              </div>
              <p className={styles.note}>Approve a lab once to let it sync future results automatically.</p>
              <ul>
                {pendingApprovals.map((req) => {
                  const competition = req.competitions as unknown as { competition_name?: string } | null;
                  const path = `/admin/competitions/${req.competition_id}`;
                  return (
                    <li key={req.set_id} className={styles.request}>
                      <Link href={path}>{competition?.competition_name ?? 'Competition'}</Link>
                      <strong>{req.set_name} ({req.set_code}){req.lab_incharge_name && ` · ${req.lab_incharge_name}`}</strong>
                      <span className={styles.note}>{req.hackerrank_slug}</span>
                      <Link href={`${path}/uploads/${req.latest.upload_id}/review`} prefetch={false}>
                        Review results ({req.latest.record_count ?? 0}) <ArrowRight size={15} aria-hidden />
                      </Link>
                      <SetAutoSyncActions
                        setId={req.set_id}
                        setName={req.set_name}
                        autoSyncStatus={(req.auto_sync_status as AutoSyncStatus) ?? 'PENDING'}
                        hasPendingUpload
                      />
                    </li>
                  );
                })}
              </ul>
            </aside>
          ) : (
            <aside aria-labelledby="public-title">
              <div className={styles.sectionHead}>
                <h2 id="public-title">Public standings</h2>
              </div>
              {publishedCompetition ? (
                <div className={styles.request}>
                  <strong>{publishedCompetition.competition_name}</strong>
                  <span className={styles.note}>
                    {formatContestDate(publishedCompetition.contest_date)} · Top {publishedCompetition.top_k} qualifiers
                  </span>
                  <Link href={`/leaderboard?comp=${publishedCompetition.slug}`}>
                    Open leaderboard <ArrowRight size={16} aria-hidden />
                  </Link>
                </div>
              ) : (
                <p className={styles.note}>The latest leaderboard will appear here when you publish results.</p>
              )}
            </aside>
          )}
        </div>
        <AssignLabAdminCard labAdmins={labAdmins ?? []} />
      </main>
      <FatFooter />
    </div>
  );
}
