// Timer de récupération — store module-level : survit aux changements d'onglet dans la session.
export interface TimerState { total: number; left: number; running: boolean }

let s: TimerState = { total: 0, left: 0, running: false };
const subs = new Set<() => void>();
let h: ReturnType<typeof setInterval> | null = null;
let ctx: AudioContext | null = null;
const awakeOwners = new Set<string>();
let wakeLock: WakeLockSentinel | null = null;

function emit() { subs.forEach((f) => f()); }
function halt() {
  if (h) { clearInterval(h); h = null; }
  keepAwake('timer', false);
}

// Le contexte audio doit être créé/repris depuis un clic (mobile) : appelé au démarrage d'un chrono.
export function unlockAudio() {
  try {
    const AC = (globalThis as { AudioContext?: typeof AudioContext }).AudioContext;
    if (!AC) return;
    ctx ??= new AC();
    void ctx.resume();
  } catch { /* silencieux */ }
}

async function syncWakeLock() {
  try {
    if (awakeOwners.size && !wakeLock && 'wakeLock' in navigator) {
      const lock = await navigator.wakeLock.request('screen');
      if (awakeOwners.size && !wakeLock) wakeLock = lock;
      else void lock.release();
    } else if (!awakeOwners.size && wakeLock) {
      const lock = wakeLock;
      wakeLock = null;
      await lock.release();
    }
  } catch { /* silencieux */ }
}

// Écran allumé tant qu'un chrono tourne (timer ou séquence).
export function keepAwake(owner: string, on: boolean) {
  if (on) awakeOwners.add(owner); else awakeOwners.delete(owner);
  void syncWakeLock();
}

if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (awakeOwners.size && document.visibilityState === 'visible') void syncWakeLock();
  });
}

export function beep() {
  // Alarme : vibration + bip (salle bruyante → vibro gérée par l'OS)
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate([300, 120, 300, 120, 500]);
  } catch { /* silencieux */ }
  try {
    unlockAudio();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'square';
    osc.frequency.value = 880;
    gain.gain.value = 0.06;
    osc.connect(gain).connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.4);
  } catch { /* silencieux */ }
}

function tick() {
  s = { ...s, left: Math.max(0, s.left - 1) };
  if (s.left <= 0) { halt(); s = { total: 0, left: 0, running: false }; beep(); }
  emit();
}

export const timer = {
  get: () => s,
  subscribe(fn: () => void) {
    subs.add(fn);
    return () => { subs.delete(fn); };
  },
  start(minutes: number) {
    this.startSec(minutes * 60);
  },
  startSec(seconds: number) {
    halt();
    unlockAudio();
    const total = Math.max(1, Math.round(seconds));
    s = { total, left: total, running: true };
    h = setInterval(tick, 1000);
    keepAwake('timer', true);
    emit();
  },
  adjust(deltaSec: number) {
    if (s.total <= 0) return;
    s = { ...s, left: Math.max(5, s.left + deltaSec), total: Math.max(s.total, s.left + deltaSec) };
    emit();
  },
  pause() {
    if (s.running) { halt(); s = { ...s, running: false }; emit(); }
  },
  resume() {
    if (!s.running && s.left > 0) {
      unlockAudio();
      s = { ...s, running: true };
      h = setInterval(tick, 1000);
      keepAwake('timer', true);
      emit();
    }
  },
  stop() {
    halt();
    s = { total: 0, left: 0, running: false };
    emit();
  },
};
