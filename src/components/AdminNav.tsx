import Link from 'next/link';
import { logout } from '@/app/login/actions';
import { Brand } from '@/components/competition/PublicView';
import { ThemeSelect } from './ThemeSelect';
import styles from './AdminNav.module.css';

interface AdminNavProps {
  currentPath?: string;
  adminName?: string;
}

export function AdminNav({ currentPath, adminName }: AdminNavProps) {
  const links = [
    { href: '/admin', label: 'Overview', active: currentPath === '/admin' },
    { href: '/admin/competitions', label: 'Competitions', active: currentPath?.startsWith('/admin/competitions') ?? false },
    { href: '/admin/users', label: 'Lab admins', active: currentPath?.startsWith('/admin/users') ?? false },
  ];

  return (
    <header className={styles.header}>
      <div className={styles.bar}>
        <Link href="/admin" className={styles.identity} aria-label="CodeClash admin overview">
          <Brand />
          <span className={styles.divider} aria-hidden="true" />
          <span className={styles.context}>Admin</span>
        </Link>
        <nav aria-label="Administration" className={styles.nav}>
          {links.map((link) => (
            <Link key={link.href} href={link.href} aria-current={link.active ? 'page' : undefined}>
              {link.label}
            </Link>
          ))}
          <Link href="/leaderboard">Public standings</Link>
        </nav>
        <div className={styles.tools}>
          {adminName && <span className={styles.name} title={adminName}>{adminName}</span>}
          <ThemeSelect compact />
          <form action={logout}>
            <button type="submit" className={styles.signOut}>Sign out</button>
          </form>
        </div>
      </div>
    </header>
  );
}
