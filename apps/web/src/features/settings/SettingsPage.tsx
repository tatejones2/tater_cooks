import { Download, LogOut, Upload } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ConfirmDialog } from '../../components/Dialog';
import { useToast } from '../../components/Toast';
import { ApiError, type RestorePreview, api } from '../../lib/api';
import { BRAND } from '../../lib/brand';
import { useDocumentTitle } from '../../lib/hooks';
import { setPreference, usePreferences } from '../../lib/preferences';
import { keys } from '../../lib/queries';
import { BROWSER_STORAGE } from '../../lib/runtime';
import { PageHeader } from '../recipes/RecipeEditorPages';
import styles from './SettingsPage.module.css';

export function SettingsPage({ authMode, onSignedOut }: { authMode: 'password' | 'proxy' | 'none'; onSignedOut: () => void }) {
  useDocumentTitle('Settings');
  const prefs = usePreferences();
  const toast = useToast();
  const qc = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const fileId = useId();
  const [backup, setBackup] = useState<unknown>(null);
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState<RestorePreview | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);
  const [strategy, setStrategy] = useState<'skip-existing' | 'replace-existing'>('skip-existing');
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setBackup(null);
    setPreview(null);
    setFileName('');
    if (fileRef.current) fileRef.current.value = '';
  };

  const onFile = async (file: File | undefined) => {
    setRestoreError(null);
    setPreview(null);
    if (!file) return;
    if (file.size > 25 * 1024 * 1024) {
      setRestoreError('That file is too large to be a cookbook backup.');
      return;
    }
    setFileName(file.name);
    let data: unknown;
    try {
      data = JSON.parse(await file.text());
    } catch {
      setRestoreError('That file isn’t valid JSON. Choose a backup downloaded from Tater Cooks.');
      return;
    }
    setBusy(true);
    try {
      const res = await api.previewRestore(data);
      setBackup(data);
      setPreview(res.preview);
    } catch (err) {
      setRestoreError(err instanceof ApiError ? err.message : 'Couldn’t read that backup.');
    } finally {
      setBusy(false);
    }
  };

  const download = async () => {
    try {
      const blob = await api.exportBackup();
      const href = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = href;
      a.download = `tater-cooks-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.append(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(href), 1000);
    } catch (err) {
      toast.show(err instanceof ApiError ? err.message : 'Couldn’t create the backup file.');
    }
  };

  const apply = async () => {
    setBusy(true);
    try {
      const { result } = await api.applyRestore(backup, strategy);
      await Promise.all([qc.invalidateQueries({ queryKey: keys.recipes }), qc.invalidateQueries({ queryKey: keys.tags })]);
      toast.show(`Restore complete: ${result.added} added, ${result.replaced} replaced, ${result.skipped} kept as they were.`);
      reset();
    } catch (err) {
      setRestoreError(err instanceof ApiError ? err.message : 'Restore failed. Nothing was changed.');
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };

  return (
    <div className={`container ${styles.page}`}>
      <PageHeader eyebrow="Preferences" title="Settings" back="/" />

      <section className={styles.section} aria-labelledby="set-display">
        <h2 id="set-display">Display</h2>
        <fieldset className={styles.fieldset}>
          <legend className="label">Fractions</legend>
          <label className={styles.radio}>
            <input type="radio" name="fractions" checked={prefs.fractionStyle === 'unicode'} onChange={() => setPreference('fractionStyle', 'unicode')} />
            <span>
              Typeset <span className={`${styles.sample} tabular`}>1½ cups</span>
            </span>
          </label>
          <label className={styles.radio}>
            <input type="radio" name="fractions" checked={prefs.fractionStyle === 'ascii'} onChange={() => setPreference('fractionStyle', 'ascii')} />
            <span>
              Plain <span className={`${styles.sample} tabular`}>1 1/2 cups</span>
            </span>
          </label>
        </fieldset>
        <p className="hint">Units are always shown as written in the recipe. Serving changes never convert units.</p>
      </section>

      <section className={styles.section} aria-labelledby="set-backup">
        <h2 id="set-backup">Backup &amp; restore</h2>
        {BROWSER_STORAGE ? (
          <p className="notice" role="note">
            <span>
              <strong>Your recipes are stored only in this browser, on this device.</strong> They aren’t uploaded anywhere, and nobody else who visits this site can see them. Clearing site data — or the browser’s own storage cleanup — would erase them, so download a backup regularly. A backup file also moves your cookbook to another device or to your own Tater Cooks server.
            </span>
          </p>
        ) : (
          <p className="muted">Your recipes live in a database on your server. Download a backup now and then, and before big changes.</p>
        )}
        <div>
          {api.exportUrl ? (
            <a href={api.exportUrl} className="btn btn-primary" download>
              <Download size={18} aria-hidden /> Download backup
            </a>
          ) : (
            <button type="button" className="btn btn-primary" onClick={() => void download()}>
              <Download size={18} aria-hidden /> Download backup
            </button>
          )}
        </div>

        <div className={styles.restore}>
          <label htmlFor={fileId} className="label">
            Restore from a backup file
          </label>
          <p className="hint">You’ll see what will change before anything is restored. Restoring never deletes recipes that aren’t in the backup.</p>
          <input ref={fileRef} id={fileId} type="file" accept="application/json,.json" className={styles.file} onChange={(e) => void onFile(e.target.files?.[0])} disabled={busy} />
          {restoreError && (
            <p className="notice notice-danger" role="alert">
              {restoreError}
            </p>
          )}
          {preview && (
            <div className={styles.preview} role="status">
              <p>
                <strong>{fileName}</strong> contains <strong className="tabular">{preview.total}</strong> recipes: <span className="tabular">{preview.newRecipes}</span> new and <span className="tabular">{preview.existing}</span> already in your cookbook.
              </p>
              {preview.invalid.length > 0 ? (
                <div className="notice notice-danger">
                  <div>
                    <p>
                      <strong>{preview.invalid.length} recipes are invalid, so this backup can’t be restored as is.</strong>
                    </p>
                    <ul className={styles.invalid}>
                      {preview.invalid.slice(0, 8).map((i) => (
                        <li key={i.index}>
                          {i.title ?? `Recipe #${i.index + 1}`}: {i.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              ) : (
                <>
                  {preview.existing > 0 && (
                    <fieldset className={styles.fieldset}>
                      <legend className="label">Recipes that already exist</legend>
                      <label className={styles.radio}>
                        <input type="radio" name="strategy" checked={strategy === 'skip-existing'} onChange={() => setStrategy('skip-existing')} />
                        <span>Keep my current versions</span>
                      </label>
                      <label className={styles.radio}>
                        <input type="radio" name="strategy" checked={strategy === 'replace-existing'} onChange={() => setStrategy('replace-existing')} />
                        <span>Replace them with the backup’s versions</span>
                      </label>
                    </fieldset>
                  )}
                  <div className={styles.row}>
                    <button type="button" className="btn btn-ghost" onClick={reset}>
                      Cancel
                    </button>
                    <button type="button" className="btn btn-primary" onClick={() => setConfirming(true)} disabled={busy}>
                      <Upload size={18} aria-hidden /> Restore
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </section>

      {authMode === 'password' && (
        <section className={styles.section} aria-labelledby="set-account">
          <h2 id="set-account">Account</h2>
          <div>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={async () => {
                await api.logout().catch(() => {});
                qc.clear();
                onSignedOut();
              }}
            >
              <LogOut size={18} aria-hidden /> Sign out
            </button>
          </div>
        </section>
      )}

      <p className={`hint ${styles.about}`}>
        {BRAND.name} · {BROWSER_STORAGE ? 'a private cookbook kept in this browser' : 'a private cookbook running on your own server'}. Recipes imported from websites are for your personal use; the original source stays linked.
      </p>

      <ConfirmDialog
        open={confirming}
        tone="primary"
        title="Restore this backup?"
        message={`${preview?.newRecipes ?? 0} recipes will be added${preview?.existing ? ` and ${preview.existing} existing recipes will be ${strategy === 'replace-existing' ? 'replaced' : 'left unchanged'}` : ''}.`}
        confirmLabel="Restore"
        busy={busy}
        onCancel={() => setConfirming(false)}
        onConfirm={() => void apply()}
      />
    </div>
  );
}
