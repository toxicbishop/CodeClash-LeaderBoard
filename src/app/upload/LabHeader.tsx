import Link from 'next/link';
import { logout } from '@/app/login/actions';
import { Brand } from '@/components/competition/PublicView';
import { ThemeSelect } from '@/components/ThemeSelect';
import styles from './Lab.module.css';

export function LabHeader({ name, role, context }: { name?: string; role?: string; context?: string }) {
  return (
    <header className={styles.header}>
      <nav className={styles.nav} aria-label="Lab workspace">
        <Link href="/upload" aria-label="CodeClash lab workspace"><Brand /></Link>
        <div className={styles.navSection}>
          <Link href="/upload" aria-current={context ? undefined : 'page'}>Lab workspace</Link>
          {context && <span className={styles.context} title={context}>/ {context}</span>}
        </div>
        <div className={styles.navTools}>
          {name && <span className={styles.identity}>{name}{role ? ` · ${role.replace(/_/g, ' ')}` : ''}</span>}
          <ThemeSelect compact />
          <form action={logout}><button type="submit" className={styles.navButton}>Sign out</button></form>
        </div>
      </nav>
    </header>
  );
}
