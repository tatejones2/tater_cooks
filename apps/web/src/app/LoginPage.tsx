import { LogIn } from 'lucide-react';
import { useId, useState } from 'react';
import { Logo } from '../components/Logo';
import { ApiError, api } from '../lib/api';
import { BRAND } from '../lib/brand';
import styles from './LoginPage.module.css';

export function LoginPage({ onSignedIn }: { onSignedIn: () => void }) {
  const id = useId();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <main className={styles.page}>
      <form
        className={styles.card}
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          setError(null);
          try {
            await api.login(password);
            onSignedIn();
          } catch (err) {
            setError(err instanceof ApiError ? err.message : 'Couldn’t sign in.');
            setBusy(false);
          }
        }}
      >
        <Logo size="lg" />
        <p className={styles.tagline}>{BRAND.tagline}</p>
        <div className="field">
          <label htmlFor={id} className="label">
            Password
          </label>
          <input id={id} type="password" className="input" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={!!error} aria-describedby={error ? `${id}-err` : undefined} autoFocus required />
          {error && (
            <p id={`${id}-err`} className="error-text" role="alert">
              {error}
            </p>
          )}
        </div>
        <button type="submit" className="btn btn-primary" disabled={busy || !password}>
          <LogIn size={18} aria-hidden /> {busy ? 'Signing in…' : 'Open my cookbook'}
        </button>
      </form>
    </main>
  );
}
