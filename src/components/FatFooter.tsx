import Link from 'next/link';
import { Brand } from '@/components/competition/PublicView';
import { cn } from '@/lib/utils';
import styles from './FatFooter.module.css';

interface FatFooterProps {
  currentCompetitionSlug?: string;
  className?: string;
}

export function FatFooter({ currentCompetitionSlug, className }: FatFooterProps = {}) {
  const leaderboardHref = currentCompetitionSlug ? `/leaderboard?comp=${currentCompetitionSlug}` : '/leaderboard';
  const groups = [
    { title: 'Leaderboard', links: [['Live standings', leaderboardHref], ['Contest overview', '/']] },
    { title: 'Portals', links: [['Competition administrator', '/admin'], ['Lab administrator portal', '/lab-admin'], ['Sign in', '/login'], ['Manage competitions', '/admin/competitions']] },
    { title: 'Policies', links: [['Terms & conditions', '/terms'], ['Privacy policy', '/privacy'], ['Fair play rules', '/fair-play'], ['Tiebreaking criteria', '/tiebreakers']] },
  ];

  return (
    <footer className={cn(styles.footer, className)}>
      <div className={styles.inner}>
        <div className={styles.grid}>
          <div className={styles.intro}>
            <div className={styles.brand}><Brand /></div>
            <p className={styles.description}>Consolidated scoring and official standings for Code Clash across lab contest sets.</p>
            <div className={styles.social}>
              <a href="https://www.linkedin.com/in/kssem-csbs-admin-b530232b5/" target="_blank" rel="noopener noreferrer" aria-label="LinkedIn"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-4 0v7h-4v-7a6 6 0 0 1 6-6zM2 9h4v12H2z" /><circle cx="4" cy="4" r="2" /></svg></a>
              <a href="https://www.instagram.com/kssem_csbs/" target="_blank" rel="noopener noreferrer" aria-label="Instagram"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect width="20" height="20" x="2" y="2" rx="5" /><circle cx="12" cy="12" r="4" /><path d="M17.5 6.5h.01" /></svg></a>
              <a href="https://github.com" target="_blank" rel="noopener noreferrer" aria-label="GitHub"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3-.3 6-1.5 6-5.5 0-1.25-.5-2.25-1.3-3 .13-.3.55-1.75-.15-3.5 0 0-1.05-.35-3.5 1.3a12 12 0 0 0-6 0C6.6 2.15 5.55 2.5 5.55 2.5c-.7 1.75-.28 3.2-.15 3.5a4.3 4.3 0 0 0-1.3 3c0 4 3 5.2 6 5.5-.8.8-1.1 2-1 3.5v4M9 18c-4.51 1.5-5-2-7-2" /></svg></a>
              <a href="https://x.com" target="_blank" rel="noopener noreferrer" aria-label="X"><svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24h-6.66l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.244 2.25H8.07l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" /></svg></a>
            </div>
          </div>
          {groups.map(group => (
            <div key={group.title}>
              <h2 className={styles.heading}>{group.title}</h2>
              <ul className={styles.links}>
                {group.links.map(([label, href]) => <li key={href}><Link href={href}>{label}</Link></li>)}
              </ul>
            </div>
          ))}
        </div>
        <div className={styles.legal}>
          <span>© 2026 Code Clash Leaderboard System. All rights reserved.</span>
          <div className={styles.legalLinks}><Link href="/terms">Terms & conditions</Link><span aria-hidden="true">·</span><Link href="/privacy">Privacy policy</Link></div>
        </div>
      </div>
    </footer>
  );
}
