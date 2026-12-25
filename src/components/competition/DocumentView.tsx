import type { ReactNode } from 'react';
import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { Brand, PublicView } from './PublicView';
import { ThemeSelect } from '@/components/ThemeSelect';
import { FatFooter } from '@/components/FatFooter';
import styles from './DocumentView.module.css';

export function DocumentView({ children }: { children: ReactNode }) {
  return (
    <PublicView>
      <header className={styles.header}>
        <nav className={styles.nav} aria-label="Document navigation">
          <Link href="/" aria-label="CodeClash home"><Brand /></Link>
          <div className={styles.actions}>
            <ThemeSelect compact />
            <Link className={styles.standings} href="/leaderboard">Live standings <ArrowRight size={16} aria-hidden="true" /></Link>
          </div>
        </nav>
      </header>
      <main className={styles.main}>
        <div className={styles.meta}><span>CodeClash resources</span><span>Last updated November 2026</span></div>
        <article className={styles.document}>{children}</article>
      </main>
      <FatFooter className="mt-0" />
    </PublicView>
  );
}
