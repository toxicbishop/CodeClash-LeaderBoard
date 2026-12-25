import type { ReactNode } from 'react';
import { PublicView } from '@/components/competition/PublicView';
import styles from './Workspace.module.css';

export function WorkspaceView({ children }: { children: ReactNode }) {
  return <PublicView><div className={styles.workspace}>{children}</div></PublicView>;
}
