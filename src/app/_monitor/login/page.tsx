'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { monitorLogin } from './actions';
import { Brand } from '@/components/competition/PublicView';
import { WorkspaceView } from '@/components/workspace/WorkspaceView';
import workspace from '@/components/workspace/Workspace.module.css';
import styles from '@/app/login/Entry.module.css';

export default function MonitorLoginPage() {
  const [state, formAction, isPending] = useActionState(monitorLogin, null);

  return (
    <WorkspaceView>
      <header className={styles.header}>
        <nav className={styles.nav} aria-label="Monitor navigation">
          <Link href="/" aria-label="CodeClash home"><Brand /></Link>
          <Link href="/leaderboard" className={styles.homeLink}>Live leaderboard</Link>
        </nav>
      </header>
      <main className={styles.centered}>
        <section className={`${workspace.panel} ${styles.card}`} aria-labelledby="monitor-login-title">
          <p className={workspace.eyebrow}>Institutional monitoring</p>
          <h1 id="monitor-login-title" className={styles.cardTitle}>Principal &amp; HOD sign-in</h1>
          <p className={styles.cardText}>
            Read-only access to competition progress, set uploads, and unified rankings.
          </p>
          <form action={formAction} className={styles.form}>
            {state?.error && <div role="alert" className={styles.error}>{state.error}</div>}
            <div className={styles.formFields}>
              <div className={styles.formField}>
                <label htmlFor="monitor-email" className={workspace.label}>Institutional email</label>
                <input id="monitor-email" name="email" type="email" autoComplete="username" required
                  placeholder="principal@institution.edu" className={workspace.field} />
              </div>
              <div className={styles.formField}>
                <label htmlFor="monitor-password" className={workspace.label}>Password</label>
                <input id="monitor-password" name="password" type="password" autoComplete="current-password" required className={workspace.field} />
              </div>
            </div>
            <button type="submit" disabled={isPending} className={`${workspace.primary} ${styles.submit}`}>
              {isPending ? 'Verifying Credentials...' : 'Access Monitoring Portal →'}
            </button>
          </form>
        </section>
      </main>
    </WorkspaceView>
  );
}
