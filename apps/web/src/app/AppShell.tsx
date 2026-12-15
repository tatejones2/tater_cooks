import { BookOpen, Heart, Plus, Settings } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, ScrollRestoration, useLocation } from 'react-router';
import { Logo } from '../components/Logo';
import { useToast } from '../components/Toast';
import { watchForUpdates } from '../lib/update-check';
import { AddRecipeDialog } from '../features/recipes/AddRecipeDialog';
import styles from './AppShell.module.css';

export function AppShell() {
  const [adding, setAdding] = useState(false);
  const location = useLocation();
  const toast = useToast();

  // Offer (never force) a refresh when a new release goes live while the site is open: a reload could lose edits or timers.
  useEffect(() => {
    if (!import.meta.env.PROD) return;
    return watchForUpdates(() =>
      toast.show('A new version of Tater Cooks is available.', { tone: 'info', duration: 60_000, action: { label: 'Refresh', onClick: () => window.location.reload() } }),
    );
  }, [toast]);
  const navClass = ({ isActive }: { isActive: boolean }) => `${styles.navLink} ${isActive ? styles.active : ''}`;
  const mobileClass = ({ isActive }: { isActive: boolean }) => `${styles.mobileLink} ${isActive ? styles.mobileActive : ''}`;

  return (
    <>
      <a href="#main" className="skip-link">
        Skip to content
      </a>
      <header className={styles.header} data-app-header>
        <div className={`container ${styles.headerInner}`}>
          <Link to="/" className={styles.brand} aria-label="Tater Cooks, go to my cookbook">
            <Logo />
          </Link>
          <nav className={styles.nav} aria-label="Main">
            <NavLink to="/" end className={navClass}>
              My Cookbook
            </NavLink>
            <NavLink to="/favorites" className={navClass}>
              Favorites
            </NavLink>
          </nav>
          <div className={styles.headerActions}>
            <NavLink to="/settings" className={({ isActive }) => `btn btn-ghost btn-icon ${styles.settings} ${isActive ? styles.active : ''}`} aria-label="Settings">
              <Settings size={20} aria-hidden />
            </NavLink>
            <button type="button" className={`btn btn-primary ${styles.add}`} onClick={() => setAdding(true)}>
              <Plus size={18} aria-hidden /> <span className={styles.addLabel}>Add recipe</span>
            </button>
          </div>
        </div>
      </header>

      <main id="main" key={location.pathname} className={`page-enter ${styles.main}`} tabIndex={-1}>
        <Outlet />
      </main>

      <nav className={styles.mobileNav} aria-label="Main" data-mobile-nav>
        <NavLink to="/" end className={mobileClass}>
          <BookOpen size={22} aria-hidden />
          <span>Cookbook</span>
        </NavLink>
        <button type="button" className={`${styles.mobileLink} ${styles.mobileAdd}`} onClick={() => setAdding(true)}>
          <span className={styles.mobileAddIcon}>
            <Plus size={22} aria-hidden />
          </span>
          <span>Add recipe</span>
        </button>
        <NavLink to="/favorites" className={mobileClass}>
          <Heart size={22} aria-hidden />
          <span>Favorites</span>
        </NavLink>
        <NavLink to="/settings" className={mobileClass}>
          <Settings size={22} aria-hidden />
          <span>Settings</span>
        </NavLink>
      </nav>

      <AddRecipeDialog open={adding} onClose={() => setAdding(false)} />
      <ScrollRestoration />
    </>
  );
}
