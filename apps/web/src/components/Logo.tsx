import { BRAND } from '../lib/brand';
import styles from './Logo.module.css';

export function Logo({ size = 'md' }: { size?: 'md' | 'lg' }) {
  return (
    <span className={`${styles.logo} ${styles[size]}`}>
      <svg viewBox="0 0 32 32" width="28" height="28" aria-hidden data-decorative className={styles.mark}>
        <circle cx="16" cy="16" r="15" fill="var(--c-olive)" />
        <path d="M6 20a10 10 0 0 1 20 0Z" fill="var(--c-mustard)" />
        <circle cx="16" cy="11" r="3.2" fill="var(--c-terracotta)" />
      </svg>
      <span>
        {BRAND.name}
        <span className={styles.dot}>.</span>
      </span>
    </span>
  );
}
