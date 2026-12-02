import Link from 'next/link';
import { Code2 } from 'lucide-react';
import { logout } from '@/app/login/actions';
import { ThemeSelect } from './ThemeSelect';

interface AdminNavProps {
  currentPath?: string;
  adminName?: string;
}

export function AdminNav({ currentPath, adminName }: AdminNavProps) {
  const links = [
    { href: '/admin', label: 'Overview', active: currentPath === '/admin' },
    { href: '/admin/competitions', label: 'Competitions', active: currentPath?.startsWith('/admin/competitions') ?? false },
    { href: '/admin/users', label: 'Lab admins', active: currentPath === '/admin/users' },
  ];

  return (
    <header className="atlas-admin-header sticky top-0 z-30 border-b">
      <div className="mx-auto flex max-w-7xl flex-col gap-4 px-4 py-3 sm:px-6 lg:px-8 sm:flex-row sm:items-center sm:justify-between">
        <Link href="/admin" className="flex w-fit items-center gap-2.5 rounded-md focus-visible:outline-offset-4">
          <Code2 className="size-6 text-primary" strokeWidth={2.5} aria-hidden="true" />
          <span>
            <span className="block text-sm font-bold tracking-tight text-primary">CodeClash</span>
            <span className="block text-[11px] text-muted-foreground">Competition admin</span>
          </span>
        </Link>

        <nav aria-label="Administration" className="-mx-1 flex gap-1 overflow-x-auto pb-1 sm:mx-0 sm:pb-0">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              aria-current={link.active ? 'page' : undefined}
              className="shrink-0 rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors"
            >
              {link.label}
            </Link>
          ))}
          <Link href="/leaderboard" className="shrink-0 rounded-md px-3 py-2 text-sm text-muted-foreground transition-colors">
            Public standings
          </Link>
        </nav>

        <div className="flex items-center gap-3 border-t border-border pt-3 sm:border-0 sm:pt-0">
          {adminName && <span className="max-w-40 truncate text-xs text-muted-foreground">{adminName}</span>}
          <ThemeSelect />
          <form action={logout}>
            <button type="submit" className="rounded-md border border-input bg-card px-3 py-1.5 text-xs font-semibold text-foreground transition-colors hover:bg-accent">
              Sign out
            </button>
          </form>
        </div>
      </div>
    </header>
  );
}
