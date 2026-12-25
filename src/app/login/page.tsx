import Link from 'next/link';
import { redirect } from 'next/navigation';
import { connection } from 'next/server';
import { cookies } from 'next/headers';
import { createClient } from '@/lib/supabase/server';
import { LoginForm } from './LoginForm';
import { FatFooter } from '@/components/FatFooter';
import { ThemeSelect } from '@/components/ThemeSelect';
import { Brand } from '@/components/competition/PublicView';
import { WorkspaceView } from '@/components/workspace/WorkspaceView';
import workspace from '@/components/workspace/Workspace.module.css';
import styles from './Entry.module.css';

export const metadata = {
  title: 'Sign In | Code Clash Leaderboard',
  description: 'Sign in to access the Competition or Lab Administrator portal',
};

export const instant = false;

export default async function LoginPage() {
  await connection();
  const cookieStore = await cookies();
  const hasAuthToken = cookieStore.getAll().some((c) => c.name.includes('-auth-token'));

  // Only check session if an auth cookie actually exists
  if (hasAuthToken) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const { data: profile } = await supabase
        .from('users')
        .select('role')
        .eq('user_id', user.id)
        .maybeSingle();

      if (profile?.role === 'SUPER_ADMIN' || profile?.role === 'COMPETITION_ADMIN') {
        redirect('/admin');
      } else if (profile?.role === 'MASTER_LAB_ADMIN' || profile?.role === 'LAB_ADMIN') {
        redirect('/upload');
      } else if (profile?.role === 'HOD' || profile?.role === 'PRINCIPAL') {
        redirect('/leaderboard');
      }
    }
  }

  return (
    <WorkspaceView>
      <header className={styles.header}>
        <nav className={styles.nav} aria-label="Sign-in navigation">
          <Link href="/" aria-label="CodeClash home"><Brand /></Link>
          <div className={styles.navActions}>
            <Link href="/" className={styles.homeLink}>Back to home</Link>
            <ThemeSelect compact />
          </div>
        </nav>
      </header>
      <main className={styles.layout}>
        <section aria-labelledby="login-story-title">
          <p className={workspace.eyebrow}>Competition workspace</p>
          <h1 id="login-story-title" className={styles.storyTitle}>One contest.<br />Every lab.<br /><span className={styles.accent}>One clear ranking.</span></h1>
          <p className={styles.storyText}>
            A shared workspace for competition administrators and lab teams to prepare, verify, and publish Code Clash results.
          </p>
          <div className={styles.features}>
            <span><svg aria-hidden="true" viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M3 3h14v14H3zM7 7h6M7 10h6M7 13h3" /></svg>Competition setup</span>
            <span><svg aria-hidden="true" viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M10 2 3 5v4c0 4.4 2.9 7.5 7 9 4.1-1.5 7-4.6 7-9V5l-7-3Z" /><path d="m7 10 2 2 4-4" /></svg>Result review</span>
          </div>
        </section>
        <section className={`${workspace.panel} ${styles.card}`} aria-labelledby="login-title">
          <p className={workspace.eyebrow}>Administrator access</p>
          <h2 id="login-title" className={styles.cardTitle}>Sign in</h2>
          <p className={styles.cardText}>Use your competition or lab administrator account.</p>
          <LoginForm />
          <p className={styles.cardFoot}>
            Need the public results? <Link href="/leaderboard" className={workspace.link}>Open the leaderboard</Link>
          </p>
        </section>
      </main>
      <div className={styles.footer}><FatFooter className="mt-0" /></div>
    </WorkspaceView>
  );
}
