import type { ReactNode } from 'react';
import { WorkspaceView } from '@/components/workspace/WorkspaceView';
import styles from './AdminSurface.module.css';

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <WorkspaceView><div className={styles.admin}>{children}</div></WorkspaceView>;
}
