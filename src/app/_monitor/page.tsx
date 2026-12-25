import { requireMonitor } from '@/lib/auth/guards';
import { logout } from '@/app/login/actions';
import Link from 'next/link';
import EmptyStateIcon from '@/components/EmptyStateIcon';
import { Brand } from '@/components/competition/PublicView';
import { WorkspaceView } from '@/components/workspace/WorkspaceView';
import workspace from '@/components/workspace/Workspace.module.css';
import styles from './Monitor.module.css';

export const instant = false;

export default async function MonitorDashboardPage() {
  const { profile, supabase } = await requireMonitor();

  const { data: competition } = await supabase
    .from('competitions')
    .select('*, contest_sets(set_id, set_name, set_code, uploads(status, record_count))')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  const { data: snapshot } = competition
    ? await supabase
        .from('leaderboard_snapshots')
        .select('*, leaderboard_entries(*, participants(external_id, participant_name, has_collision), contest_sets(set_name))')
        .eq('competition_id', competition.competition_id)
        .order('version', { ascending: false })
        .limit(1)
        .maybeSingle()
    : { data: null };

  return (
    <WorkspaceView>
      <header className={styles.header}>
        <div className={`${workspace.container} ${styles.nav}`}>
          <div className={styles.navGroup}>
            <Link href="/" aria-label="CodeClash home"><Brand /></Link>
            <span className={styles.portal}>Monitor portal</span>
          </div>
          <div className={styles.account}>
            <span className={styles.accountText}>{profile.name} · {profile.role}</span>
            <form action={logout}><button type="submit" className={workspace.button}>Sign out</button></form>
          </div>
        </div>
      </header>

      <main className={workspace.content}>
        {!competition ? (
          <div className={styles.empty}>
            <EmptyStateIcon name="flag" />
            <h1 className={workspace.heading}>No competition data yet</h1>
            <p className={workspace.muted}>The competition has not been configured yet.</p>
          </div>
        ) : (
          <>
            <section className={styles.intro}>
              <p className={workspace.eyebrow}>Competition monitoring</p>
              <h1 className={workspace.title}>{competition.competition_name}</h1>
            </section>
            <div className={styles.metrics}>
              {[
                { label: 'Contest date', value: new Date(competition.contest_date).toLocaleDateString() },
                { label: 'Qualification', value: `Top ${competition.top_k}` },
                { label: 'Contest sets', value: competition.contest_sets?.length ?? 0 },
                { label: 'Status', value: competition.status.replace(/_/g, ' ') },
              ].map(({ label, value }) => (
                <div key={label} className={styles.metric}>
                  <p className={styles.metricLabel}>{label}</p>
                  <p className={styles.metricValue}>{value}</p>
                </div>
              ))}
            </div>

            <section className={styles.section}>
              <h2 className={workspace.heading}>Upload status by contest set</h2>
              <div className={styles.sets}>
                {(competition.contest_sets as {
                  set_id: string; set_name: string;
                  uploads: { status: string; record_count: number | null }[];
                }[])?.map((set) => {
                  const latestStatus = set.uploads?.[0]?.status ?? 'PENDING';
                  const records = set.uploads?.[0]?.record_count ?? 0;
                  return (
                    <div key={set.set_id} className={styles.set}>
                      <p className={styles.setName}>{set.set_name}</p>
                      <p className={workspace.muted}>{records} participants</p>
                      <span className={styles.tag} data-state={latestStatus === 'APPROVED' ? 'good' : latestStatus === 'PENDING_APPROVAL' ? 'pending' : undefined}>
                        {latestStatus.replace(/_/g, ' ')}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className={styles.section}>
              {snapshot ? (
                <>
                  <div className={styles.sectionHead}>
                    <div className={styles.sectionTitle}>
                      <h2 className={workspace.heading}>Leaderboard — v{snapshot.version}</h2>
                      <span className={styles.tag} data-state={snapshot.status === 'PUBLISHED' ? 'good' : 'pending'}>{snapshot.status}</span>
                    </div>
                    <a href={`/api/competitions/${competition.competition_id}/export?snapshotId=${snapshot.snapshot_id}`} className={workspace.button}>
                      Download official CSV
                    </a>
                  </div>
                  <div className={styles.tableWrap} role="region" aria-label="Leaderboard results" tabIndex={0}>
                    <table className={workspace.table}>
                      <thead><tr>{['Rank', 'ID', 'Name', 'Set', 'Score', 'Status'].map((label) => <th scope="col" key={label}>{label}</th>)}</tr></thead>
                      <tbody>
                        {(snapshot.leaderboard_entries as {
                          entry_id: string; overall_rank: number; total_score: number;
                          qualification_status: string;
                          participants: { external_id: string; participant_name: string } | null;
                          contest_sets: { set_name: string } | null;
                        }[])?.map((entry) => (
                          <tr key={entry.entry_id}>
                            <td>#{entry.overall_rank}</td>
                            <td>{entry.participants?.external_id ?? '—'}</td>
                            <td>{entry.participants?.participant_name ?? '—'}</td>
                            <td>{entry.contest_sets?.set_name ?? '—'}</td>
                            <td>{entry.total_score}</td>
                            <td><span className={styles.tag} data-state={entry.qualification_status === 'QUALIFIED' ? 'good' : entry.qualification_status === 'BOUNDARY_REVIEW' ? 'pending' : undefined}>
                              {entry.qualification_status.replace(/_/g, ' ')}
                            </span></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              ) : (
                <div className={styles.empty}><p className={workspace.muted}>Leaderboard not yet generated. Waiting for all sets to be approved.</p></div>
              )}
            </section>
          </>
        )}
      </main>
    </WorkspaceView>
  );
}
