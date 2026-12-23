import { useState } from 'react';
import { format, parse, startOfMonth, endOfMonth, startOfWeek, endOfWeek, subDays } from 'date-fns';
import { fr } from 'date-fns/locale';
import type { AppData } from '../App';
import { Btn, Card, Chip, Tag } from '../components/ui';
import { Aide } from '../components/Aide';
import { Sheet } from '../components/Sheet';
import Seance from './Seance';
import { carnetParJour, periode, resume, type JourCarnet, type Resume } from '../lib/carnet';

type Mode = 'jour' | 'semaine' | 'mois' | 'annee';
const MODES: { id: Mode; label: string }[] = [
  { id: 'jour', label: 'Jour' },
  { id: 'semaine', label: 'Semaine' },
  { id: 'mois', label: 'Mois' },
  { id: 'annee', label: 'Année' },
];

/** Bornes (yyyy-MM-dd) de la période contenant `d`. */
function bornes(mode: Mode, d: Date): { from: string; to: string; label: string } {
  const f = (x: Date) => format(x, 'yyyy-MM-dd');
  if (mode === 'jour') return { from: f(d), to: f(d), label: format(d, 'EEE d MMM yyyy', { locale: fr }) };
  if (mode === 'semaine') {
    const a = startOfWeek(d, { weekStartsOn: 1 });
    const b = endOfWeek(d, { weekStartsOn: 1 });
    return { from: f(a), to: f(b), label: `Semaine du ${format(a, 'd MMM yyyy', { locale: fr })}` };
  }
  if (mode === 'mois') return { from: f(startOfMonth(d)), to: f(endOfMonth(d)), label: format(d, 'MMMM yyyy', { locale: fr }) };
  return { from: `${format(d, 'yyyy')}-01-01`, to: `${format(d, 'yyyy')}-12-31`, label: format(d, 'yyyy') };
}

/** Décale d'une période en arrière (-1) ou en avant (+1). */
function decale(mode: Mode, d: Date, n: number): Date {
  if (mode === 'jour') return subDays(d, -n);
  if (mode === 'semaine') return subDays(d, -7 * n);
  if (mode === 'mois') return new Date(d.getFullYear(), d.getMonth() + n, 1);
  return new Date(d.getFullYear() + n, 0, 1);
}

export default function Carnet({ data, now }: { data: AppData; now: Date }) {
  const [mode, setMode] = useState<Mode>('semaine');
  const [cursor, setCursor] = useState<Date>(now);
  const [compare, setCompare] = useState(false);
  const [cursorB, setCursorB] = useState<Date>(decale('semaine', now, -1));
  const [openDay, setOpenDay] = useState<Date | null>(null);

  const jours = carnetParJour(data);
  const pA = bornes(mode, cursor);
  const pB = bornes(mode, cursorB);
  const listeA = periode(jours, pA.from, pA.to);
  const listeB = periode(jours, pB.from, pB.to);

  return (
    <div className="space-y-3">
      <Card>
        <div className="flex flex-wrap gap-1.5">
          {MODES.map((m) => (
            <Chip key={m.id} selected={mode === m.id} onClick={() => setMode(m.id)} className="px-2.5 py-1 text-xs">{m.label}</Chip>
          ))}
        </div>
        <Aide text="Chaque jour regroupe séances, voies, exercices cochés, tests de doigts et readiness. Choisis une période avec ‹ ›, touche un jour pour voir le détail. « Comparer » affiche une deuxième période à côté." />
        <div className="mt-3 flex items-center justify-between">
          <Btn variant="ghost" className="min-h-8 px-2 py-1 text-xs" onClick={() => setCursor(decale(mode, cursor, -1))}>‹</Btn>
          <p className="font-mono text-sm font-bold capitalize text-zinc-200">{pA.label}</p>
          <Btn variant="ghost" className="min-h-8 px-2 py-1 text-xs" onClick={() => setCursor(decale(mode, cursor, 1))}>›</Btn>
        </div>
        <div className="mt-2 flex items-center gap-2">
          <Chip selected={compare} onClick={() => setCompare(!compare)} className="px-2.5 py-1 text-xs">{compare ? 'Comparer : activé' : 'Comparer'}</Chip>
        </div>
      </Card>

      {compare ? (
        <>
          <Card>
            <div className="flex items-center justify-between">
              <Btn variant="ghost" className="min-h-8 px-2 py-1 text-xs" onClick={() => setCursorB(decale(mode, cursorB, -1))}>‹</Btn>
              <p className="font-mono text-xs font-bold capitalize text-zinc-400">B : {pB.label}</p>
              <Btn variant="ghost" className="min-h-8 px-2 py-1 text-xs" onClick={() => setCursorB(decale(mode, cursorB, 1))}>›</Btn>
            </div>
          </Card>
          <Comparaison a={pA.label} b={pB.label} ra={resume(listeA)} rb={resume(listeB)} />
        </>
      ) : (
        <Resumes r={resume(listeA)} />
      )}

      <Card>
        <p className="font-mono text-xs font-bold uppercase tracking-widest text-zinc-500">Jour par jour</p>
        <div className="mt-2 space-y-1.5">
          {listeA.length === 0 && <p className="font-mono text-xs text-zinc-500">Rien de noté sur cette période.</p>}
          {listeA.map((j) => (
            <button key={j.date} onClick={() => setOpenDay(parse(j.date, 'yyyy-MM-dd', now))} className="block w-full text-left">
              <LigneJour j={j} />
            </button>
          ))}
        </div>
      </Card>

      <Sheet open={openDay !== null} onClose={() => setOpenDay(null)} title={openDay ? format(openDay, 'EEEE d MMM', { locale: fr }) : ''}>
        {openDay && <Seance data={data} now={openDay} />}
      </Sheet>
    </div>
  );
}

function LigneJour({ j }: { j: JourCarnet }) {
  const r = resume([j]);
  const parts: string[] = [];
  if (r.seances) parts.push(`${r.seances} séance${r.seances > 1 ? 's' : ''}`);
  if (r.voies) parts.push(`${r.voies} voies · ${r.tops} top${r.tops > 1 ? 's' : ''}${r.niveauMax ? ` (max ${r.niveauMax})` : ''}`);
  if (r.exercices) parts.push(`${r.exercices} exo${r.exercices > 1 ? 's' : ''}`);
  if (r.fingerMaxKg !== null) parts.push(`doigts ${r.fingerMaxKg > 0 ? `+${r.fingerMaxKg} kg` : 'PDC'}`);
  if (r.readinessMoy !== null) parts.push(`readiness ${r.readinessMoy}/10`);
  return (
    <div className="rounded-xl border border-zinc-800 px-3 py-2">
      <p className="font-mono text-[11px] text-zinc-500">{format(parse(j.date, 'yyyy-MM-dd', new Date()), 'EEE d MMM', { locale: fr })}</p>
      <p className="font-mono text-xs text-zinc-300">{parts.join(' · ') || '—'}</p>
    </div>
  );
}

function Resumes({ r }: { r: Resume }) {
  return (
    <Card>
      <p className="font-mono text-xs font-bold uppercase tracking-widest text-zinc-500">Résumé</p>
      <Lignes r={r} />
    </Card>
  );
}

function Lignes({ r }: { r: Resume }) {
  const items: [string, string | number | null][] = [
    ['Séances', r.seances],
    ['Voies', r.voies],
    ['Tops', r.tops],
    ['Niveau max', r.niveauMax],
    ['Exos cochés', r.exercices],
    ['Doigts (max kg)', r.fingerMaxKg],
    ['Readiness moy.', r.readinessMoy],
  ];
  return (
    <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1">
      {items.map(([k, v]) => (
        <p key={k} className="font-mono text-xs text-zinc-400">{k} <b className="text-zinc-100">{v ?? '—'}</b></p>
      ))}
    </div>
  );
}

function Comparaison({ a, b, ra, rb }: { a: string; b: string; ra: Resume; rb: Resume }) {
  const rows: [string, string | number | null, string | number | null][] = [
    ['Séances', ra.seances, rb.seances],
    ['Voies', ra.voies, rb.voies],
    ['Tops', ra.tops, rb.tops],
    ['Niveau max', ra.niveauMax, rb.niveauMax],
    ['Exos cochés', ra.exercices, rb.exercices],
    ['Doigts (max kg)', ra.fingerMaxKg, rb.fingerMaxKg],
    ['Readiness moy.', ra.readinessMoy, rb.readinessMoy],
  ];
  return (
    <Card>
      <div className="flex items-center justify-between">
        <p className="font-mono text-xs font-bold uppercase tracking-widest text-zinc-500">Comparaison</p>
        <Tag tone="zinc">A vs B</Tag>
      </div>
      <p className="mt-1 font-mono text-[10px] capitalize text-zinc-500">A : {a} · B : {b}</p>
      <div className="mt-2 space-y-1">
        {rows.map(([k, va, vb]) => (
          <p key={k} className="grid grid-cols-3 font-mono text-xs text-zinc-300">
            <span className="text-zinc-400">{k}</span>
            <b className="text-zinc-100">{va ?? '—'}</b>
            <b className="text-zinc-100">{vb ?? '—'}</b>
          </p>
        ))}
      </div>
    </Card>
  );
}
