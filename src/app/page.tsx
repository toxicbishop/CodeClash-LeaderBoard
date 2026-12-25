import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowDown, ArrowRight, Flag } from 'lucide-react';
import { Knights, PublicHeader, PublicView } from '@/components/competition/PublicView';
import { FatFooter } from '@/components/FatFooter';
import styles from './page.module.css';

export const metadata: Metadata = {
  title: {
    absolute: 'CodeClash — Coding Competitions',
  },
  description:
    'Welcome to CodeClash. Explore the coding contest, compete across labs, and follow the standings.',
  openGraph: {
    title: 'CodeClash — Coding Competitions',
    description: 'One competition. Every lab. Welcome to CodeClash coding competitions.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
  },
};

const contestFacts = [
  ['Format', 'Individual'],
  ['Arena', 'All labs'],
  ['Platform', 'HackerRank'],
  ['Schedule', 'To be announced'],
];

export default function HomePage() {
  return (
    <PublicView>
      <PublicHeader />
      <main>
        <section aria-labelledby="home-title" className={styles.hero}>
          <div className={styles.columns}>
            <div className={styles.copy}>
              <div className={styles.eyebrow}>
                <Flag size={17} aria-hidden="true" /> CodeClash &nbsp;/&nbsp; 2026
              </div>
              <h1 id="home-title">
                Every lab.<br />
                <span>One ranking.</span>
              </h1>
              <p>Follow the competition across labs. See where you stand and who advances to the next round.</p>
              <div className={styles.actions}>
                <Link href="/leaderboard" className={styles.primary}>
                  View live leaderboard <ArrowRight size={20} aria-hidden="true" />
                </Link>
                <a href="#contest" className={styles.details}>
                  Contest details <ArrowDown size={15} aria-hidden="true" />
                </a>
              </div>
            </div>
            <div className={styles.illustration}>
              <Knights />
            </div>
          </div>
        </section>
        <section id="contest" aria-labelledby="contest-title" className={styles.overview}>
          <h2 id="contest-title">Competition overview</h2>
          <dl>
            {contestFacts.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      </main>
      <FatFooter className="mt-0" />
    </PublicView>
  );
}
