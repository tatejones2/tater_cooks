import type { ReactNode } from 'react';
import styles from './EmptyState.module.css';

export function EmptyState({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className={styles.empty}>
      <svg viewBox="0 0 120 80" width="120" height="80" aria-hidden data-decorative>
        <path d="M20 70a40 40 0 0 1 80 0Z" fill="var(--c-olive-tint)" />
        <circle cx="60" cy="30" r="12" fill="var(--c-mustard)" />
        <path d="M10 74h100" stroke="var(--c-border-strong)" strokeWidth="2" strokeLinecap="round" />
      </svg>
      <h3 className={styles.title}>{title}</h3>
      {children && <div className={styles.body}>{children}</div>}
      {action && <div className={styles.action}>{action}</div>}
    </div>
  );
}
