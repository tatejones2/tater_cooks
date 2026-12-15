import { gsap } from 'gsap';
import { ArrowDown, Sparkles } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import { Link } from 'react-router';
import { BRAND } from '../../lib/brand';
import { useDocumentTitle } from '../../lib/hooks';
import { HomeScene } from '../home-scene/HomeScene';
import { CollectionView } from './CollectionView';
import styles from './HomePage.module.css';

const ENTRANCE_KEY = 'mise:entrance-played';
const [lead, ...rest] = BRAND.tagline.split(', ');
const titleLead = rest.length ? `${lead},` : lead;
const titleTail = rest.join(', ');

export function HomePage() {
  useDocumentTitle(null);
  const root = useRef<HTMLDivElement>(null);

  // One gentle entrance per session; skipped entirely for reduced motion.
  useLayoutEffect(() => {
    if (sessionStorage.getItem(ENTRANCE_KEY)) return;
    sessionStorage.setItem(ENTRANCE_KEY, '1');
    const mm = gsap.matchMedia();
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      gsap.from('[data-enter]', { opacity: 0, y: 10, duration: 0.4, ease: 'power2.out', stagger: 0.06, clearProps: 'all' });
    });
    return () => mm.revert();
  }, []);

  return (
    <div ref={root}>
      <section className={styles.hero} data-hero aria-labelledby="hero-title">
        <div className={`container ${styles.heroInner}`}>
          <div className={styles.copy}>
            <p className="eyebrow" data-enter>
              Your personal cookbook
            </p>
            <h1 id="hero-title" className={styles.title} data-enter>
              {titleLead}
              <br className={styles.br} /> <em>{titleTail}</em>
            </h1>
            <p className={styles.sub} data-enter>
              {BRAND.description}
            </p>
            <div className={styles.ctas} data-enter>
              <Link to="/import" className="btn btn-primary">
                <Sparkles size={18} aria-hidden /> Import a recipe
              </Link>
              <a href="#collection-heading" className="btn btn-secondary">
                <ArrowDown size={18} aria-hidden /> Browse cookbook
              </a>
            </div>
          </div>
          <div className={styles.art} data-enter>
            <HomeScene />
          </div>
        </div>
      </section>
      <div className={`container ${styles.collection}`}>
        <CollectionView title="My recipes" />
      </div>
    </div>
  );
}

export function FavoritesPage() {
  useDocumentTitle('Favorites');
  return (
    <div className={`container ${styles.favorites}`}>
      <p className="eyebrow">Quick access</p>
      <CollectionView title="Favorites" favoritesOnly headingId="favorites-heading" />
    </div>
  );
}
