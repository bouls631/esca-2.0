import type { FingerSession, Voie } from '../db';
import type { Profil } from './types';

// Échelle Escalade Pro Training (niveau 1..9 → 5b..8a, 5 = 6c) + cycle de 12 semaines + protocoles chrono.
export const PLAN_GRADES = ['4a', '4b', '4c', '5a', '5b', '5c', '6a', '6b', '6c', '7a', '7b', '7c', '8a'] as const;
export const BASE_GRADE = '6c';
export const HOLD_LABELS: Record<string, string> = {
  '20mm': '20mm — gros',
  '40mm': '40mm — récup',
  '15mm': '15mm — moyen',
  '10mm': '10mm — petit',
  '8mm': '8mm — micro',
};
export const FINGER_SETUP_S = 10;
const setupStep = (t: string): SeqStep => ({ k: 'count', d: FINGER_SETUP_S, t, tone: 'sky' });

/** Ratio de charge des tests suspension/traction : (PDC + lest) / PDC. */
export function ratioLest(pdc: number, lest: number): number | null {
  if (!(pdc > 0)) return null;
  return Math.round(((pdc + (Number(lest) || 0)) / pdc) * 100) / 100;
}

/** Ratio de charge → cotation (seuil inclusif : la cotation vaut à partir de son ratio). */
const TRACTION_COTATIONS: [number, string][] = [[1, '6a+'], [1.1, '6b+'], [1.2, '6c+'], [1.3, '7a+'], [1.4, '7b+'], [1.5, '8a'], [1.6, '8a+'], [1.7, '8b'], [1.8, '8c'], [1.9, '8c+'], [2, '9a']];
const DOIGTS_COTATIONS: [number, string][] = [[1, '6a'], [1.1, '6b+'], [1.2, '6c+'], [1.3, '7a+'], [1.4, '7b+'], [1.5, '7c+'], [1.6, '8a+'], [1.7, '8b'], [1.8, '8c'], [1.9, '9a']];

/** Cotation en voie équivalente à un ratio de charge (null si pas de ratio). */
export function cotationDuRatio(ratio: number | null, type: 'traction' | 'doigts'): string | null {
  if (ratio == null) return null;
  const table = type === 'traction' ? TRACTION_COTATIONS : DOIGTS_COTATIONS;
  return [...table].reverse().find(([seuil]) => ratio >= seuil)?.[1] ?? null;
}

/** Échelle 4a → 9c+ (le « + » est le demi-cran). La salle s'arrête à 8a+. */
const COTATIONS: string[] = [];
for (let n = 4; n <= 9; n++) for (const l of ['a', 'b', 'c']) COTATIONS.push(`${n}${l}`, `${n}${l}+`);
const ENDURANCE_CYCLES: [string, number][] = [['5c', 10], ['6b+', 12], ['7a+', 18], ['7c+', 24]];

/** Cycles 7on/3off à 60 % du 1RM doigts, selon la cotation (null hors 5c → 8a+). */
export function enduranceCycles(cotation: string | null): number | null {
  const i = cotation ? COTATIONS.indexOf(cotation) : -1;
  if (i < 0 || i > COTATIONS.indexOf('8a+')) return null;
  return [...ENDURANCE_CYCLES].reverse().find(([debut]) => i >= COTATIONS.indexOf(debut))?.[1] ?? null;
}

/** Pas de charge du 3"/3" : +2,5 kg ≈ 2-3 % de la charge totale (ACSM 2-10 %, Lattice 1-3 % doigts). */
export const ONOFF3_STEP = 2.5;

/** Leste initial du 3"/3" sur 20 mm : 90 % de (PDC + charge max 5 s) − PDC, arrondi à 0,5 kg. */
export function onoff3Base(pdc?: number, maxDoigtsKg?: number | null): number | null {
  if (pdc == null || !(pdc > 0) || maxDoigtsKg == null) return null;
  return Math.max(0, Math.round(2 * (0.9 * (pdc + maxDoigtsKg) - pdc)) / 2);
}

/** Règle « 2-for-2 » : +2,5 kg après 2 dimanches réussis d'affilée, −2,5 kg au premier échec. */
export function onoff3Next(load: number, reussi: boolean, serie: number): { load: number; serie: number } {
  if (!reussi) return { load: Math.max(0, load - ONOFF3_STEP), serie: 0 };
  if (serie >= 1) return { load: load + ONOFF3_STEP, serie: 0 };
  return { load, serie: 1 };
}

export interface LevelConfig {
  level: number;
  d: number;
  grade: string;
  cruise: string;
  easy: string;
  vol: number;
  tries: number;
  hold: string;
  holdLabel: string;
  lest: string;
  charge: string;
  strengthSets: number;
}

function shiftGrade(delta: number): string {
  const i = PLAN_GRADES.indexOf(BASE_GRADE) + delta;
  return PLAN_GRADES[Math.max(0, Math.min(PLAN_GRADES.length - 1, i))];
}

export function levelConfig(rawLevel = 5): LevelConfig {
  const level = Math.max(1, Math.min(9, Math.round(rawLevel) || 5));
  const d = level - 5;
  const hold = d >= 2 ? '10mm' : '20mm';
  return {
    level,
    d,
    grade: shiftGrade(d),
    cruise: shiftGrade(d - 1),
    easy: shiftGrade(d - 2),
    vol: d <= -3 ? 2 : d <= -1 ? 3 : d >= 3 ? 6 : 4,
    tries: d <= -1 ? 5 : d >= 2 ? 3 : 4,
    hold,
    holdLabel: HOLD_LABELS[hold],
    lest: d <= 0 ? 'Poids du corps' : d >= 3 ? '+10 à +15 kg' : '+5 kg',
    charge: d <= -3 ? 'très légère' : d <= -1 ? 'modérée' : d >= 3 ? 'maximale' : 'élevée',
    strengthSets: 3 + Math.max(0, d),
  };
}

export type CyclePhase = '1-4' | '5-8' | '9-12';

export interface CycleInfo {
  week: number; // 1..12
  phase: CyclePhase;
  phaseName: 'Adaptation' | 'Intensification' | 'Conversion';
  deload: boolean;
  startIso: string;
}

export function cycleInfo(now: Date, cycleStart?: string, weekOffset = 0): CycleInfo {
  const startIso = cycleStart || now.toISOString().slice(0, 10);
  const startMs = new Date(startIso + 'T00:00:00').getTime();
  const auto = Math.max(1, Math.min(12, Math.floor((now.getTime() - startMs) / 86_400_000 / 7) + 1));
  const week = Math.max(1, Math.min(12, auto + (weekOffset || 0)));
  const phase: CyclePhase = week <= 4 ? '1-4' : week <= 8 ? '5-8' : '9-12';
  const phaseName = phase === '1-4' ? 'Adaptation' : phase === '5-8' ? 'Intensification' : 'Conversion';
  return { week, phase, phaseName, deload: week % 4 === 0, startIso };
}

export interface SeqStep {
  k: 'count' | 'wait';
  d?: number; // secondes si count
  t: string;
  tone: 'sky' | 'lime' | 'amber';
}

export type FingerMode = 'repeaters' | 'max' | 'recovery' | 'test';

const FINGER_REPS = 6;
const FINGER_SERIES_REST = 180;

/**
 * Vendredi — plan poutre 8 semaines (Rocklands) : répétitions 7 s/3 s en S1-3, récupération en S4,
 * suspensions max 10 s en S5-7, test 10 s en S8. Le cycle de 12 semaines reboucle sur ces 8.
 */
export function fingerSpec(cfg: LevelConfig, cyc: CycleInfo, series?: number) {
  const week = ((cyc.week - 1) % 8) + 1;
  const seq: SeqStep[] = [];
  const setup = (t: string) => seq.push({ k: 'count', d: FINGER_SETUP_S, t, tone: 'sky' });

  if (week === 4) {
    const sets = 2;
    for (let s = 1; s <= sets; s++) {
      setup(`Mise en place — suspension longue ${s}/${sets}`);
      seq.push({ k: 'count', d: 30, t: `Suspension longue facile ${s}/${sets} (40 mm, sans forcer)`, tone: 'lime' });
      if (s < sets) seq.push({ k: 'count', d: 120, t: 'Repos', tone: 'amber' });
    }
    return {
      week, mode: 'recovery' as FingerMode, hold: '40mm', sets, work: 30, rest: 120,
      badge: 'Récupération',
      hint: 'Semaine 4 : on laisse les tendons assimiler. Suspensions très faciles, aucune douleur.',
      meta: [
        { label: 'Séries', val: '2' },
        { label: 'Tenue', val: '30s' },
        { label: 'Repos', val: '120s' },
      ],
      seq,
    };
  }

  if (week === 8) {
    setup('Mise en place — test 10 s sur 20 mm, 4 doigts semi-arquée');
    seq.push({ k: 'count', d: 10, t: 'Test 10 s — note le réglage (prise + poids dans les pieds)', tone: 'lime' });
    return {
      week, mode: 'test' as FingerMode, hold: '20mm', sets: 1, work: 10, rest: 0,
      badge: 'Test 10 s',
      hint: 'Cherche le réglage qui te fait tenir 10 s, pas plus. Un cran gagné depuis le début du cycle = progrès.',
      meta: [
        { label: 'Test', val: '10s' },
        { label: 'Prise', val: '20 mm' },
        { label: 'Doigts', val: '4' },
      ],
      seq,
    };
  }

  const max = week >= 5;
  const sets = series ?? (max ? 5 : week >= 3 ? 4 : 3);
  for (let s = 1; s <= sets; s++) {
    setup(`Mise en place — ${max ? 'suspension max' : 'série'} ${s}/${sets}`);
    if (max) {
      seq.push({ k: 'count', d: 10, t: `Suspension max 10 s ${s}/${sets} — garde 3 s de marge`, tone: 'lime' });
    } else {
      for (let r = 1; r <= FINGER_REPS; r++) {
        seq.push({ k: 'count', d: 7, t: `Travail ${r}/${FINGER_REPS} — série ${s}/${sets}`, tone: 'lime' });
        seq.push({ k: 'count', d: 3, t: `Relâche ${r}/${FINGER_REPS}`, tone: 'amber' });
      }
    }
    if (s < sets) seq.push({ k: 'count', d: FINGER_SERIES_REST, t: 'Repos 3 min', tone: 'amber' });
  }
  return {
    week, mode: (max ? 'max' : 'repeaters') as FingerMode,
    hold: cfg.hold,
    sets, work: max ? 10 : 7, rest: FINGER_SERIES_REST,
    badge: `${cfg.hold} · ${max ? 'max 10 s' : 'répétitions'}`,
    hint: max
      ? `Choisis une prise tenue ~13 s et arrête à 10 s. ${cfg.hold}, ${cfg.lest}, 3 min de repos.`
      : `7 s de suspension, 3 s de relâche, 6 fois = 1 série. ${cfg.hold}, ${cfg.lest}, 3 min de repos entre séries.`,
    meta: max
      ? [
          { label: 'Séries', val: String(sets) },
          { label: 'Travail', val: '10s' },
          { label: 'Repos', val: '3 min' },
          { label: 'Prépa', val: `${FINGER_SETUP_S}s` },
        ]
      : [
          { label: 'Séries', val: String(sets) },
          { label: 'Répétitions', val: `${FINGER_REPS}×` },
          { label: 'Travail', val: '7s' },
          { label: 'Relâche', val: '3s' },
        ],
    seq,
  };
}

const HOME_REST = [120, 120, 120, 120];

export function homeSpec(cfg: LevelConfig, cyc: CycleInfo) {
  const sets = Math.max(2, cfg.strengthSets - (cyc.deload ? 1 : 0));
  const coreSets = cyc.deload ? 2 : 3;
  const restFor = (n: number) => HOME_REST[n] + Math.max(0, cfg.d) * (n === 0 ? 15 : 5);
  const items = [
    { titre: 'Tractions aux anneaux', sets, reps: '6 reps (descente 3s)', rest: restFor(0) },
    { titre: 'Pompes', sets, reps: '12 reps (poignets neutres)', rest: restFor(1) },
    { titre: 'Dips aux anneaux', sets, reps: '6 reps (coudes près du corps)', rest: restFor(2) },
    { titre: 'Gainage hollow body', sets: coreSets, reps: '30 s', rest: restFor(3) },
  ];
  const seq: SeqStep[] = [];
  items.forEach((it, idx) => {
    for (let s = 1; s <= it.sets; s++) {
      seq.push({ k: 'wait', t: `${it.titre} (${it.reps}) — série ${s}/${it.sets}`, tone: 'lime' });
      if (s < it.sets || idx < items.length - 1) {
        seq.push({ k: 'count', d: it.rest, t: `Repos — ${it.titre.toLowerCase()}`, tone: 'amber' });
      }
    }
  });
  return { sets, items, seq };
}

function timedSpec(items: { titre: string; reps: string; rest: number; onOff?: { on: number; off: number; reps: number }; hold?: { d: number; sides?: string[] } }[], sets: number) {
  const seq: SeqStep[] = [];
  items.forEach((it, idx) => {
    for (let s = 1; s <= sets; s++) {
      if (it.onOff) {
        const { on, off, reps } = it.onOff;
        for (let r = 1; r <= reps; r++) {
          if (r === 1) seq.push(setupStep(`Mise en place — ${it.titre} série ${s}/${sets}`));
          seq.push({ k: 'count', d: on, t: `${it.titre} On — rep ${r}/${reps}, série ${s}/${sets}`, tone: 'lime' });
          seq.push({ k: 'count', d: off, t: `Off — rep ${r}/${reps}`, tone: 'amber' });
        }
      } else if (it.hold) {
        seq.push(setupStep(`Mise en place — ${it.titre} série ${s}/${sets}`));
        for (const side of it.hold.sides ?? ['']) {
          seq.push({ k: 'count', d: it.hold.d, t: `${it.titre}${side ? ` ${side}` : ''} — série ${s}/${sets}`, tone: 'lime' });
        }
      } else {
        seq.push({ k: 'wait', t: `${it.titre} (${it.reps}) — série ${s}/${sets}`, tone: 'lime' });
      }
      if (s < sets || idx < items.length - 1) {
        seq.push({ k: 'count', d: it.rest, t: `Repos — ${it.titre.toLowerCase()}`, tone: 'amber' });
      }
    }
  });
  return { sets, items, seq };
}

/** Lest de départ du blocage : 85 % de la traction 1RM, arrondi à 0,5 kg. */
export const blocageDepart = (lestTraction: number | null | undefined) =>
  lestTraction == null ? null : Math.round(lestTraction * 0.85 * 2) / 2;

/** Échauffement commun aux jours de doigts (vendredi, dimanche). */
export const ECHAUFFEMENT_DOIGTS = 'Échauffement 10 à 15 min : grimpe facile sur poutre (prise 40 mm), 2 tractions légères, 2 suspensions de 5 s sans charge.';

/** Lundi — J2 allégé : blocage et gainage, sans fingerboard avant la voie max du mardi. */
export function blocageSpec(cfg: LevelConfig, cyc: CycleInfo, series?: number) {
  const sets = series ?? Math.max(2, cfg.strengthSets - (cyc.deload ? 1 : 0));
  return timedSpec([
    { titre: 'Blocage 2 bras 90°', reps: '10 s, lest au départ = 85 % du 1RM traction', rest: 120, hold: { d: 10 } },
    { titre: 'Front lever 1/4', reps: '15 s (objectif 30 s)', rest: 120, hold: { d: 15 } },
    { titre: 'Dips aux anneaux', reps: '3 reps, léger', rest: 120 },
  ], sets);
}

/** Dimanche — J3 : endurance des doigts et volume de tirage (repos 3 min entre séries et entre exercices). */
export function enduranceDoigtsSpec(cfg: LevelConfig, lestOnOff3?: number | null, series?: number) {
  const sets = series ?? Math.max(2, cfg.strengthSets - 1);
  const leste = lestOnOff3 == null ? 'lest à renseigner' : `+${lestOnOff3} kg`;
  return timedSpec([
    { titre: 'Traction cluster', reps: '10 reps (10 → 20)', rest: FINGER_SERIES_REST },
    { titre: '7"On/3"Off 20 mm', reps: '3 reps (3 → 6)', rest: FINGER_SERIES_REST, onOff: { on: 7, off: 3, reps: 3 } },
    { titre: '3"On/3"Off (20 mm)', reps: `7 reps, ${leste}`, rest: FINGER_SERIES_REST, onOff: { on: 3, off: 3, reps: 7 } },
  ], sets);
}

const J1_REST = 180;

/** Vendredi — J1 : 3 doigts, 1RM et 5"/5", repos de 3 min entre séries et entre exercices. */
export function j1Exos(): { titre: string; badge: string; seq: SeqStep[] }[] {
  const repos = (t: string): SeqStep => ({ k: 'count', d: J1_REST, t, tone: 'amber' });
  const doigts: SeqStep[] = [];
  for (let s = 1; s <= 4; s++) {
    doigts.push(setupStep(`Mise en place — 3 doigts série ${s}/4`));
    doigts.push({ k: 'count', d: 5, t: `3 doigts tendus 5 s — série ${s}/4`, tone: 'lime' });
    if (s < 4) doigts.push(repos('Repos entre séries'));
  }
  const oneRm: SeqStep[] = [repos('Repos avant la traction 1RM')];
  for (let s = 1; s <= 5; s++) {
    oneRm.push({ k: 'wait', t: `Traction lestée 1RM — essai ${s}/5`, tone: 'lime' });
    if (s < 5) oneRm.push(repos('Repos entre essais'));
  }
  const onOff: SeqStep[] = [repos('Repos avant le 5"On/5"Off')];
  for (let s = 1; s <= 2; s++) {
    onOff.push(setupStep(`Mise en place — 5"/5" série ${s}/2`));
    for (let r = 1; r <= 8; r++) {
      onOff.push({ k: 'count', d: 5, t: `5"On — rep ${r}/8, série ${s}/2 (20 mm)`, tone: 'lime' });
      onOff.push({ k: 'count', d: 5, t: `5"Off — rep ${r}/8`, tone: 'amber' });
    }
    if (s < 2) onOff.push(repos('Repos entre séries'));
  }
  return [
    { titre: '3 doigts tendus', badge: '4 × 5 s', seq: doigts },
    { titre: 'Traction lestée 1RM', badge: '5 essais', seq: oneRm },
    { titre: '5"On / 5"Off 20 mm', badge: '2 × 8 reps', seq: onOff },
  ];
}

type Tier = 'debutant' | 'inter' | 'avance';
const tierOf = (cfg: LevelConfig): Tier => (cfg.d <= -2 ? 'debutant' : cfg.d >= 2 ? 'avance' : 'inter');

const MOB_HOLD: Record<Tier, number> = { debutant: 30, inter: 40, avance: 50 };
const MOB_ROUNDS = 2;
const MOB_ITEMS = [
  { titre: 'Hanches', detail: 'couch stretch, genou au sol, bassin rentré', sides: ['gauche', 'droite'] },
  { titre: 'Épaules', detail: 'sleeper stretch, coude à 90°, pousse doucement', sides: ['gauche', 'droite'] },
  { titre: 'Ischios & mollets', detail: 'fente basse, talon au sol, dos plat', sides: ['gauche', 'droite'] },
  { titre: 'Avant-bras', detail: 'fléchisseurs puis extenseurs, bras tendu', sides: ['gauche', 'droite'] },
  { titre: 'Colonne', detail: 'chat-vache lent, une respiration par mouvement', sides: [''] },
];
const MOB_THORACIC = { titre: 'Rotation thoracique', detail: 'allongé sur le côté, genoux pliés, bras ouvert', sides: ['gauche', 'droite'] };

/** Mobilité du mercredi : tenue et nombre d'exos selon le niveau (débutant → avancé). */
export function mobiliteSpec(cfg: LevelConfig) {
  const tier = tierOf(cfg);
  const hold = MOB_HOLD[tier];
  const items = tier === 'debutant' ? MOB_ITEMS : [...MOB_ITEMS, MOB_THORACIC];
  const seq: SeqStep[] = [];
  for (let r = 1; r <= MOB_ROUNDS; r++) {
    for (const it of items) {
      for (const side of it.sides) {
        seq.push({ k: 'count', d: hold, t: `${it.titre}${side ? ` (${side})` : ''} — tour ${r}/${MOB_ROUNDS}`, tone: 'lime' });
      }
    }
  }
  const total = seq.reduce((s, x) => s + (x.d ?? 0), 0);
  return { tier, hold, rounds: MOB_ROUNDS, items, seq, minutes: Math.round(total / 60) };
}

const RENFO_ITEMS: { titre: string; reps: Record<Tier, string>; rest: number; hold?: Record<Tier, number> }[] = [
  { titre: 'Fentes bulgares', reps: { debutant: '8 par jambe', inter: '10 par jambe', avance: '12 par jambe, pied arrière surélevé' }, rest: 120 },
  { titre: 'Pompes', reps: { debutant: '10 sur les genoux', inter: '12 classiques', avance: '10 pieds surélevés' }, rest: 120 },
  { titre: 'Gainage latéral', reps: { debutant: '20 s par côté', inter: '30 s par côté', avance: '40 s par côté' }, rest: 120, hold: { debutant: 20, inter: 30, avance: 40 } },
  { titre: 'Y-T-W épaules', reps: { debutant: '8 de chaque lettre', inter: '8 de chaque lettre, lent', avance: '10 de chaque lettre, lent' }, rest: 120 },
  { titre: 'Poignets', reps: { debutant: '15 extensions, bouteille 1 L', inter: '15 extensions, bouteille 1,5 L', avance: '15 extensions + flexions, haltère 2 kg' }, rest: 120 },
];

/** Renforcement du samedi (hors anneaux, déjà couverts au lundi) : séries et charge selon le niveau, décharge en S4/S8/S12. */
export function renfoSpec(cfg: LevelConfig, cyc: CycleInfo, series?: number) {
  const tier = tierOf(cfg);
  const base = cfg.d >= 2 ? 4 : cfg.d >= 0 ? 3 : 2;
  const sets = series ?? (cyc.deload ? Math.max(2, base - 1) : base);
  const seq: SeqStep[] = [];
  RENFO_ITEMS.forEach((it, idx) => {
    for (let s = 1; s <= sets; s++) {
      if (it.hold) {
        const d = it.hold[tier];
        seq.push(setupStep(`Mise en place — ${it.titre} série ${s}/${sets}`));
        seq.push({ k: 'count', d, t: `${it.titre} gauche — série ${s}/${sets}`, tone: 'lime' });
        seq.push({ k: 'count', d, t: `${it.titre} droite — série ${s}/${sets}`, tone: 'lime' });
      } else {
        seq.push({ k: 'wait', t: `${it.titre} (${it.reps[tier]}) — série ${s}/${sets}`, tone: 'lime' });
      }
      if (s < sets || idx < RENFO_ITEMS.length - 1) {
        seq.push({ k: 'count', d: it.rest, t: `Repos — ${it.titre.toLowerCase()}`, tone: 'amber' });
      }
    }
  });
  return { tier, sets, items: RENFO_ITEMS.map((it) => ({ titre: it.titre, reps: it.reps[tier], rest: it.rest })), seq };
}

export function fingerBestByHold(sessions: FingerSession[]): Record<string, number> {
  const best: Record<string, number> = {};
  for (const s of sessions) {
    if (s.kg > (best[s.hold] ?? -1)) best[s.hold] = s.kg;
  }
  return best;
}

/** Taux de réussite (top) par profil et profil le plus faible (si ≥2 profils avec ≥2 voies chacun). */
export function profileSuccessStats(voies: Voie[]): { list: { profil: Profil; n: number; pct: number }[]; weak: { profil: Profil; n: number; pct: number } | null } {
  const by: Partial<Record<Profil, boolean[]>> = {};
  for (const v of voies.slice().sort((a, b) => b.date - a.date).slice(0, 40)) {
    (by[v.profil] = by[v.profil] ?? []).push(v.chute === 'top');
  }
  const list = (Object.keys(by) as Profil[])
    .map((profil) => {
      const arr = by[profil]!;
      return { profil, n: arr.length, pct: Math.round((arr.filter(Boolean).length / arr.length) * 100) };
    })
    .sort((a, b) => a.pct - b.pct);
  const eligible = list.filter((x) => x.n >= 2);
  return { list, weak: eligible.length >= 2 ? eligible[0] : null };
}

/** Verdict du coach sur la cotation cible (21 derniers jours, min 5 voies sur 3 jours différents). */
export function coachLevelVerdict(voies: Voie[], targetGrade: string, now: Date): {
  need?: number;
  grade: string;
  rate?: number;
  n?: number;
  days?: number;
  delta?: -1 | 0 | 1;
} {
  const since = now.getTime() - 21 * 86_400_000;
  const at = voies.filter((v) => v.niveau === targetGrade && v.date >= since);
  const days = new Set(at.map((v) => new Date(v.date).toISOString().slice(0, 10))).size;
  if (at.length < 5 || days < 3) return { need: at.length, grade: targetGrade };
  const rate = at.filter((v) => v.chute === 'top').length / at.length;
  const delta: -1 | 0 | 1 = rate >= 0.7 ? 1 : rate <= 0.2 ? -1 : 0;
  return { grade: targetGrade, rate, n: at.length, days, delta };
}
