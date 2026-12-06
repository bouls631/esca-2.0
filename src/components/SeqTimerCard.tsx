import { useEffect, useRef, useState } from 'react';
import type { SeqStep } from '../lib/plan';
import { beep, keepAwake, timer, unlockAudio } from '../lib/timer';
import { Btn, Card, Tag, cx } from './ui';

function alerte() {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate([180, 90, 180]);
  } catch { /* silencieux */ }
  beep();
}

const TONE_COLOR: Record<SeqStep['tone'], string> = {
  sky: 'text-sky-400',
  lime: 'text-emerald-400',
  amber: 'text-amber-400',
};

export interface SeqExo {
  titre: string;
  badge: string;
  seq: SeqStep[];
  meta?: { label: string; val: string }[];
  onComplete?: () => void;
  children?: React.ReactNode;
}

export function SeqExoSwitcher({ exos }: { exos: SeqExo[] }) {
  const [i, setI] = useState(0);
  const e = exos[i];
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <Btn variant="ghost" disabled={i === 0} onClick={() => setI(i - 1)}>◀</Btn>
        <p className="font-mono text-xs font-bold uppercase tracking-widest text-zinc-400">Exercice {i + 1}/{exos.length}</p>
        <Btn variant="ghost" disabled={i === exos.length - 1} onClick={() => setI(i + 1)}>▶</Btn>
      </div>
      <SeqTimerCard key={i} title={e.titre} badge={e.badge} seq={e.seq} meta={e.meta} onComplete={e.onComplete}>
        {e.children}
      </SeqTimerCard>
    </div>
  );
}

export function SeqTimerCard({
  title,
  badge,
  seq,
  meta,
  onComplete,
  children,
}: {
  title: string;
  badge: string;
  seq: SeqStep[];
  meta?: { label: string; val: string }[];
  onComplete?: () => void;
  children?: React.ReactNode;
}) {
  const [stepIdx, setStepIdx] = useState<number>(-1);
  const [left, setLeft] = useState<number>(0);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [paused, setPaused] = useState(false);
  const [awaiting, setAwaiting] = useState(false);
  const resumeRef = useRef(false);

  const running = stepIdx >= 0 && stepIdx < seq.length;
  const current = running ? seq[stepIdx] : null;

  function clearTick() {
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
  }

  useEffect(() => () => { clearTick(); keepAwake('seq', false); }, []);

  useEffect(() => { keepAwake('seq', running); }, [running]);

  useEffect(() => {
    clearTick();
    if (!current || paused) return;
    if (current.k === 'wait') {
      setLeft(0);
      return;
    }
    if (resumeRef.current) {
      resumeRef.current = false;
    } else {
      const duration = current.d ?? 10;
      setLeft(duration);
      if (current.tone === 'amber') timer.startSec(duration);
    }
    intervalRef.current = setInterval(() => {
      setLeft((prev) => {
        if (prev <= 1) {
          clearTick();
          alerte();
          const nxt = seq[stepIdx + 1];
          if (!nxt || nxt.k === 'wait' || nxt.tone === 'sky') setAwaiting(true);
          else setStepIdx(stepIdx + 1);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  }, [stepIdx, paused]);

  function start() {
    if (seq.length === 0) return;
    unlockAudio();
    setStepIdx(0);
  }

  function stop() {
    clearTick();
    timer.stop();
    setPaused(false);
    setAwaiting(false);
    setStepIdx(-1);
    setLeft(0);
  }

  function togglePause() {
    if (paused) {
      resumeRef.current = true;
      timer.resume();
      setPaused(false);
    } else {
      clearTick();
      timer.pause();
      setPaused(true);
    }
  }

  function next() {
    if (!current) return;
    setPaused(false);
    alerte();
    const n = stepIdx + 1;
    if (n >= seq.length) {
      stop();
      onComplete?.();
    } else {
      setAwaiting(false);
      setStepIdx(n);
    }
  }

  function prev() {
    if (stepIdx > 0) {
      setPaused(false);
      setAwaiting(false);
      setStepIdx(stepIdx - 1);
    }
  }

  const pct = current && current.k === 'count' && current.d ? ((current.d - left) / current.d) * 100 : 0;

  return (
    <Card>
      <div className="flex items-center justify-between">
        <p className="font-mono text-xs font-bold uppercase tracking-widest text-zinc-400">{title}</p>
        <Tag tone="emerald">{badge}</Tag>
      </div>
      {meta && (
        <div className="mt-2 grid grid-cols-4 gap-1.5 text-center">
          {meta.map((m) => (
            <div key={m.label} className="rounded-xl bg-zinc-950 p-2">
              <p className="font-mono text-base font-black text-emerald-400">{m.val}</p>
              <p className="font-mono text-[10px] uppercase text-zinc-500">{m.label}</p>
            </div>
          ))}
        </div>
      )}
      <div className="mt-3 rounded-xl border border-zinc-800 bg-zinc-950 p-4 text-center">
        <p className={cx('font-mono text-4xl font-black tabular-nums', current ? TONE_COLOR[current.tone] : 'text-sky-400')}>
          {!current ? 'Prêt' : current.k === 'wait' ? '•••' : `${left}s`}
        </p>
        <p className="mt-1 font-mono text-xs text-zinc-400">
          {!current
            ? 'Lance la séquence guidée'
            : current.k === 'wait'
              ? `${current.t} — valide quand la série est faite`
              : awaiting ? `Fini — ensuite : ${seq[stepIdx + 1]?.t ?? 'fin de séquence'}` : paused ? `${current.t} — en pause` : current.t}
        </p>
        <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-zinc-800">
          <div className="h-full bg-emerald-400 transition-all duration-300" style={{ width: `${pct}%` }} />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {!running && <Btn className="col-span-2 w-full" onClick={start}>Démarrer</Btn>}
          {running && <Btn className="w-full" variant="ghost" disabled={stepIdx === 0} onClick={prev}>◀ Précédent</Btn>}
          {running && <Btn className="w-full" onClick={next}>{current?.k === 'wait' ? 'Série faite ▶' : 'Suivant ▶'}</Btn>}
          {running && current?.k === 'count' && !awaiting && <Btn className="w-full" variant="ghost" onClick={togglePause}>{paused ? 'Reprendre' : 'Pause'}</Btn>}
          {running && <Btn className="w-full" variant="ghost" onClick={stop}>Stop</Btn>}
        </div>
      </div>
      {children}
    </Card>
  );
}
