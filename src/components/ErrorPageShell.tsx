import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Brand, PublicView } from '@/components/competition/PublicView';
import { ThemeSelect } from '@/components/ThemeSelect';
import { FatFooter } from '@/components/FatFooter';
import styles from './ErrorPageShell.module.css';

interface ErrorPageShellProps {
  code: string;
  badge: string;
  title: string;
  description: string;
  tone: 'amber' | 'red' | 'indigo';
  showSignInLink?: boolean;
}

export function ErrorPageShell({ code, badge, title, description, tone, showSignInLink = false }: ErrorPageShellProps) {
  return (
    <PublicView>
      <header className={styles.header}>
        <nav className={styles.nav} aria-label="Page navigation">
          <Link href="/" aria-label="CodeClash home"><Brand /></Link>
          <ThemeSelect compact />
        </nav>
      </header>
      <main className={styles.main}>
        <div className={styles.notice} data-tone={tone}>
          <p className={styles.badge}>{code} · {badge}</p>
          <h1>{title}</h1>
          <p className={styles.description}>{description}</p>
          <div className={styles.actions}>
            <Link href="/leaderboard" className={styles.primary}>View live leaderboard <ArrowRight size={17} aria-hidden="true" /></Link>
            {showSignInLink && <Link href="/login" className={styles.secondary}>Back to sign in</Link>}
          </div>
        </div>
      </main>
      <FatFooter className="mt-0" />
    </PublicView>
  );
}
