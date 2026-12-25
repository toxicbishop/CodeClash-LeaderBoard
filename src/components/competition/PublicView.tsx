import type { ReactNode } from 'react';
import localFont from 'next/font/local';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowRight, Monitor } from 'lucide-react';
import { ThemeSelect } from '@/components/ThemeSelect';
import styles from './PublicView.module.css';

const archivo = localFont({
  src: '../../../public/fonts/archivo-latin.woff2',
  weight: '100 900',
  display: 'swap',
});

export function PublicView({ children, projector = false }: { children: ReactNode; projector?: boolean }) {
  return (
    <div className={`${archivo.className} ${styles.view}`} data-projector={projector || undefined}>
      {children}
    </div>
  );
}

export function Brand() {
  return (
    <span className={styles.brand}>
      <svg width="35" height="32" viewBox="0 0 36 32" fill="currentColor" aria-hidden="true">
        <path d="M13 3h11l-5 6h-4l-7 7 7 7h4l5 6H13L0 16zM28 3l-5 6h2l-7 7 7 7h-2l5 6h6L22 16 35 3z" />
      </svg>
      CodeClash
    </span>
  );
}

export function PublicHeader({ projectorHref }: { projectorHref?: string }) {
  return (
    <header className={styles.header}>
      <nav className={styles.nav} aria-label="Main navigation">
        <Link href="/" aria-label="CodeClash home">
          <Brand />
        </Link>
        <div className={styles.links}>
          <Link href="/" aria-current={projectorHref ? undefined : 'page'}>Home</Link>
          <Link href="/leaderboard" aria-current={projectorHref ? 'page' : undefined}>Leaderboard</Link>
        </div>
        <div className={styles.tools}>
          <ThemeSelect compact />
          {projectorHref ? (
            <Link href={projectorHref} className={styles.action}>
              <Monitor size={17} aria-hidden="true" /> Projector mode
            </Link>
          ) : (
            <Link href="/login" className={styles.action}>
              Admin sign in <ArrowRight size={15} aria-hidden="true" />
            </Link>
          )}
        </div>
      </nav>
    </header>
  );
}

export function Knights() {
  return (
    <div className={styles.knights}>
      <Image
        src="/logo.png"
        alt="CodeClash knights at their laptops"
        width={1536}
        height={550}
        sizes="(max-width: 685px) 102vw, (max-width: 1266px) 61vw, 772px"
        preload
      />
    </div>
  );
}
