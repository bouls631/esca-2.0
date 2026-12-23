import { format } from 'date-fns';
import type { Bloc, FingerSession, ReadinessTest, Seance, Voie } from '../db';

export interface JourCarnet {
  date: string; // 'yyyy-MM-dd'
  seances: Seance[];
  voies: Voie[];
  finger: FingerSession[];
  readiness: ReadinessTest[];
}

export interface Resume {
  seances: number;
  exercices: number; // blocs de renfo/exo cochés (sans voie)
  voies: number;
  tops: number;
  niveauMax: string | null;
  fingerMaxKg: number | null;
  readinessMoy: number | null; // ressenti moyen /10
}

/** Blocs cochés qui ne sont pas une voie (renfo, doigts, mobilité…). */
function blocsExo(seances: Seance[]): Bloc[] {
  return seances.flatMap((s) => s.blocs).filter((b) => b.done && b.niveau === undefined);
}

/** Regroupe toutes les entrées d'un jour : séances, voies, doigts, readiness. */
export function carnetParJour(data: Omit<JourCarnet, 'date'>): JourCarnet[] {
  const dates = new Set<string>([
    ...data.seances.map((s) => s.date),
    ...data.finger.map((f) => f.date),
    ...data.readiness.map((r) => r.date),
    ...data.voies.map((v) => format(v.date, 'yyyy-MM-dd')),
  ]);
  return [...dates].sort((a, b) => b.localeCompare(a)).map((date) => ({
    date,
    seances: data.seances.filter((s) => s.date === date),
    voies: data.voies.filter((v) => format(v.date, 'yyyy-MM-dd') === date),
    finger: data.finger.filter((f) => f.date === date),
    readiness: data.readiness.filter((r) => r.date === date),
  }));
}

const ORDRE = ['5+', '6a', '6b', '6b+', '6c', '7a'];

/** Résumé chiffré d'une liste de jours (un jour, une semaine, un mois…). */
export function resume(jours: JourCarnet[]): Resume {
  const seances = jours.flatMap((j) => j.seances);
  const voies = jours.flatMap((j) => j.voies);
  const finger = jours.flatMap((j) => j.finger);
  const readiness = jours.flatMap((j) => j.readiness);
  const niveaux = voies.map((v) => v.niveau).filter((n) => ORDRE.includes(n));
  const niveauMax = niveaux.length
    ? niveaux.reduce((best, n) => (ORDRE.indexOf(n) > ORDRE.indexOf(best) ? n : best))
    : null;
  return {
    seances: seances.length,
    exercices: blocsExo(seances).length,
    voies: voies.length,
    tops: voies.filter((v) => v.chute === 'top').length,
    niveauMax,
    fingerMaxKg: finger.length ? Math.max(...finger.map((f) => f.kg)) : null,
    readinessMoy: readiness.length
      ? Math.round((readiness.reduce((s, r) => s + r.ressenti, 0) / readiness.length) * 10) / 10
      : null,
  };
}

/** Jours dont la date (yyyy-MM-dd) est comprise entre from et to inclus. */
export function periode(jours: JourCarnet[], from: string, to: string): JourCarnet[] {
  return jours.filter((j) => j.date >= from && j.date <= to);
}
