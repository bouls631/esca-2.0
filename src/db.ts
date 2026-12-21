import Dexie, { type EntityTable } from 'dexie';
import { format } from 'date-fns';
import type { BilanScores } from './lib/bilan';
import type { Bloc, Cause, Chute, CouleurBloc, Energy, Feel, Intent, Limite, Location, Niveau, Objectif, Pain, Pratique, Profil, SessionType } from './lib/types';

export * from './lib/types';

export interface Profile {
  id: 'me';
  holdLabel?: string; // prise de référence pour le deadhang (ex: "réglette 2 doigts")
  level?: number; // 1..9 (5 = 6c, curseur Escalade Pro Training)
  cycleStart?: string; // 'yyyy-MM-dd' lancement du cycle de 12 semaines
  weekOffset?: number; // décalage manuel de semaine
  objectif?: Objectif; // projet visé (défaut 6c) : pilote les cotations de la séance intensité
  objectifBloc?: CouleurBloc; // bloc visé (défaut rouge) : pilote la séance bloc
  pdc?: number; // poids de corps (kg) — référence du ratio (PDC + lest) / PDC
  lestTraction?: number; // lest en traction 1RM (kg)
  lestDoigts?: number; // charge max 5 s sur 20 mm (kg ajoutés) — référence du 3"/3"
  lestOnOff3?: number; // charge actuelle du 3"/3" (kg), gérée par la progression
  onoff3Serie?: number; // réussites consécutives au 3"/3" (0 ou 1)
  onoff3Last?: 'ok' | 'rate'; // dernier résultat du 3"/3"
  onoff3LastDate?: string; // date du dernier résultat (un seul par dimanche)
  lestBlocage?: number; // lest du blocage 2 bras 90° (kg), progression comme le 3"/3"
  blocageSerie?: number; // réussites consécutives au blocage (0 ou 1)
  blocageLastDate?: string; // date du dernier blocage noté (un seul par lundi)
}

export interface Checkin {
  id?: number;
  date: string; // 'yyyy-MM-dd'
  type: SessionType; // type de séance attendu ce jour
  location: Location;
  energy: Energy;
  pains: Pain[];
  feel: Feel; // ressenti de la DERNIÈRE séance
  intent: Intent;
  override: boolean; // "j'assume le risque" quand la séance est bloquée
  pratique?: Pratique; // voie (défaut) ou bloc, au check-in
  createdAt: number;
}

/** Paramètres figés au check-in : le chrono du jour se recalcule à partir de ceux-ci, pas du profil courant. */
export interface PlanFige {
  level: number;
  week: number;
  series: number;
  lestOnOff3: number | null;
  lestTraction: number | null;
  lestBlocage: number | null;
}

export interface Seance {
  id?: number;
  date: string;
  type: SessionType;
  checkinId?: number;
  note?: string;
  blocs: Bloc[];
  plan?: PlanFige; // absent sur les séances antérieures : le chrono retombe sur le profil
  createdAt: number;
}

export interface Voie {
  id?: number;
  seanceId?: number;
  date: number; // timestamp de fin de l'essai
  niveau: Niveau;
  profil: Profil;
  chute: Chute;
  cause?: Cause; // cause de la chute (absente si top)
  essai: number; // n° d'essai sur ce niveau ce jour
  relais?: number; // n° de relais salle RAPPEL (Oblyk)
  secteur?: string;
  couleur?: string;
  oblykId?: number;
  note?: string;
  createdAt: number;
}

export interface ReadinessTest {
  id?: number;
  date: string;
  holdLabel: string;
  deadhangS: number;
  tractions: number;
  ressenti: number; // 1-10
  pains?: Pain[]; // douleurs au moment du test ([] = aucune) ; absent sur les anciens tests
  createdAt: number;
}

export interface FingerSession {
  id?: number;
  date: string;
  hold: string; // '20mm' | '15mm' | '10mm' | '8mm'
  kg: number;
  sets: number;
  work: number;
  week: number;
  createdAt: number;
}

export interface Bilan {
  id?: number;
  date: string;
  scores: BilanScores;
  limite: Limite; // facteur limitant calculé à l'enregistrement
  createdAt: number;
}

export const db = new Dexie('coach-voie') as Dexie & {
  profile: EntityTable<Profile, 'id'>;
  checkins: EntityTable<Checkin, 'id'>;
  seances: EntityTable<Seance, 'id'>;
  voies: EntityTable<Voie, 'id'>;
  readiness: EntityTable<ReadinessTest, 'id'>;
  finger: EntityTable<FingerSession, 'id'>;
  bilans: EntityTable<Bilan, 'id'>;
};

db.version(1).stores({
  profile: 'id',
  checkins: '++id, date',
  seances: '++id, date',
  voies: '++id, date, seanceId',
  readiness: '++id, date',
});

db.version(2).stores({
  profile: 'id',
  checkins: '++id, date',
  seances: '++id, date',
  voies: '++id, date, seanceId',
  readiness: '++id, date',
  finger: '++id, date',
});

db.version(3).stores({
  profile: 'id',
  checkins: '++id, date',
  seances: '++id, date',
  voies: '++id, date, seanceId',
  readiness: '++id, date',
  finger: '++id, date',
  bilans: '++id, date',
});

// Export JSON complet (backup) — appelé par la page Stats.
export function exportAll(): Promise<Record<string, unknown>> {
  return Promise.all([
    db.profile.toArray(),
    db.checkins.toArray(),
    db.seances.toArray(),
    db.voies.toArray(),
    db.readiness.toArray(),
    db.finger.toArray(),
    db.bilans.toArray(),
  ]).then(([profile, checkins, seances, voies, readiness, finger, bilans]) => ({
    app: 'coach-voie',
    version: 3,
    exportedAt: new Date().toISOString(),
    profile, checkins, seances, voies, readiness, finger, bilans,
  }));
}

// Import JSON complet (restauration).
export async function importAll(raw: Record<string, unknown>): Promise<void> {
  if (raw.app !== 'coach-voie') throw new Error('Fichier invalide');
  await db.transaction('rw', [db.profile, db.checkins, db.seances, db.voies, db.readiness, db.finger, db.bilans], async () => {
    if (Array.isArray(raw.profile)) { await db.profile.clear(); await db.profile.bulkPut(raw.profile as Profile[]); }
    if (Array.isArray(raw.checkins)) { await db.checkins.clear(); await db.checkins.bulkPut(raw.checkins as Checkin[]); }
    if (Array.isArray(raw.seances)) { await db.seances.clear(); await db.seances.bulkPut(raw.seances as Seance[]); }
    if (Array.isArray(raw.voies)) { await db.voies.clear(); await db.voies.bulkPut(raw.voies as Voie[]); }
    if (Array.isArray(raw.readiness)) { await db.readiness.clear(); await db.readiness.bulkPut(raw.readiness as ReadinessTest[]); }
    if (Array.isArray(raw.finger)) { await db.finger.clear(); await db.finger.bulkPut(raw.finger as FingerSession[]); }
    if (Array.isArray(raw.bilans)) { await db.bilans.clear(); await db.bilans.bulkPut(raw.bilans as Bilan[]); }
  });
}

/** Toutes les données enregistrées sont effacées et le cycle repart de S1 aujourd'hui. */
export async function resetAll(): Promise<void> {
  const profile = await db.profile.get('me');
  const cycleStart = format(new Date(), 'yyyy-MM-dd');
  await db.transaction('rw', [db.profile, db.checkins, db.seances, db.voies, db.readiness, db.finger, db.bilans], async () => {
    await Promise.all([
      db.checkins.clear(), db.seances.clear(), db.voies.clear(),
      db.readiness.clear(), db.finger.clear(), db.bilans.clear(),
    ]);
    await db.profile.put({
      ...profile, id: 'me', cycleStart, weekOffset: 0,
      lestOnOff3: undefined, onoff3Serie: undefined, onoff3Last: undefined, onoff3LastDate: undefined,
    });
  });
}
