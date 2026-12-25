import type { ReactNode } from 'react';
import styles from './Standings.module.css';

export function StandingsTitle({
  title,
  description,
  date,
  status,
  children,
}: {
  title: string;
  description?: string | null;
  date?: string | null;
  status: string;
  children?: ReactNode;
}) {
  return (
    <section className={styles.heading}>
      <div>
        <div className={styles.eyebrow}>
          <span role="status" className={styles.live} data-live={status === 'Live'}>
            {status}
          </span>
          <span aria-hidden="true">/</span>
          CodeClash{date && ` · ${date}`}
        </div>
        <h1>{title}</h1>
        <p>{description || 'Every lab. One ranking.'}</p>
      </div>
      {children}
    </section>
  );
}
