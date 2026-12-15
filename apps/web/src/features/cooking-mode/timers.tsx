import { BellRing, Pause, Play, Timer as TimerIcon, X } from 'lucide-react';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import styles from './timers.module.css';

type Timer = { id: number; label: string; total: number; endsAt: number | null; remaining: number; done: boolean };
type Ctx = { start: (label: string, seconds: number) => void; timers: Timer[] };

const TimerContext = createContext<Ctx | null>(null);

export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.ceil(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}` : `${m}:${String(sec).padStart(2, '0')}`;
}

/** Short three-note chime via Web Audio; the AudioContext is created on the user's click. */
function chime(ctx: AudioContext | null) {
  if (!ctx) return;
  const now = ctx.currentTime;
  [660, 880, 660].forEach((freq, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = freq;
    osc.type = 'sine';
    gain.gain.setValueAtTime(0.0001, now + i * 0.35);
    gain.gain.exponentialRampToValueAtTime(0.25, now + i * 0.35 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.35 + 0.3);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now + i * 0.35);
    osc.stop(now + i * 0.35 + 0.32);
  });
}

/** User-started kitchen timers that keep running while you move between pages. */
export function TimerProvider({ children }: { children: ReactNode }) {
  const [timers, setTimers] = useState<Timer[]>([]);
  const [announcement, setAnnouncement] = useState('');
  const nextId = useRef(1);
  const audio = useRef<AudioContext | null>(null);

  const start = useCallback((label: string, seconds: number) => {
    try {
      audio.current ??= new AudioContext();
      void audio.current.resume();
    } catch {
      /* audio unavailable */
    }
    const id = nextId.current++;
    setTimers((t) => [...t, { id, label, total: seconds, endsAt: Date.now() + seconds * 1000, remaining: seconds, done: false }]);
    setAnnouncement(`Timer started: ${label}`);
  }, []);

  const running = timers.some((t) => t.endsAt && !t.done);
  useEffect(() => {
    if (!running) return;
    const tick = () =>
      setTimers((ts) =>
        ts.map((t) => {
          if (!t.endsAt || t.done) return t;
          const remaining = (t.endsAt - Date.now()) / 1000;
          if (remaining <= 0) {
            chime(audio.current);
            navigator.vibrate?.([200, 100, 200]);
            setAnnouncement(`Timer done: ${t.label}`);
            return { ...t, remaining: 0, done: true, endsAt: null };
          }
          return { ...t, remaining };
        }),
      );
    const handle = window.setInterval(tick, 250);
    return () => window.clearInterval(handle);
  }, [running]);

  const toggle = (id: number) =>
    setTimers((ts) => ts.map((t) => (t.id !== id || t.done ? t : t.endsAt ? { ...t, endsAt: null } : { ...t, endsAt: Date.now() + t.remaining * 1000 })));
  const dismiss = (id: number) => setTimers((ts) => ts.filter((t) => t.id !== id));

  const value = useMemo(() => ({ start, timers }), [start, timers]);

  return (
    <TimerContext.Provider value={value}>
      {children}
      <div className="visually-hidden" role="status" aria-live="assertive">
        {announcement}
      </div>
      {timers.length > 0 && (
        <section className={styles.tray} aria-label="Kitchen timers" data-timer-tray>
          {timers.map((t) => (
            <div key={t.id} className={`${styles.timer} ${t.done ? styles.done : ''}`}>
              {t.done ? <BellRing size={18} aria-hidden className={styles.ring} /> : <TimerIcon size={18} aria-hidden />}
              <div className={styles.info}>
                <span className={`${styles.clock} tabular`}>{t.done ? 'Done' : formatClock(t.remaining)}</span>
                <span className={styles.label}>{t.label}</span>
              </div>
              {!t.done && (
                <button type="button" className={styles.btn} onClick={() => toggle(t.id)} aria-label={t.endsAt ? `Pause timer ${t.label}` : `Resume timer ${t.label}`}>
                  {t.endsAt ? <Pause size={16} aria-hidden /> : <Play size={16} aria-hidden />}
                </button>
              )}
              <button type="button" className={styles.btn} onClick={() => dismiss(t.id)} aria-label={`Dismiss timer ${t.label}`}>
                <X size={16} aria-hidden />
              </button>
            </div>
          ))}
        </section>
      )}
    </TimerContext.Provider>
  );
}

export function useTimers(): Ctx {
  const ctx = useContext(TimerContext);
  if (!ctx) throw new Error('useTimers must be used inside TimerProvider');
  return ctx;
}
