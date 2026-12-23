import { describe, expect, it } from 'vitest';
import { evaluateSurmenage, lastMardiIntense } from '../src/lib/surmenage';
import { generateSeance, maisonSeriesFor } from '../src/lib/generator';
import { rotationFor } from '../src/lib/cycles';
import { readinessAssessment, ready7a } from '../src/lib/readiness';
import { analyses, gauges, microWorkout } from '../src/lib/analyse-causes';
import { cotationToNiveau, filterRoutes, RAPPEL_ROUTES, relaisToProfil, suggestRoutesFor, uniqueGrades } from '../src/lib/routes';
import { blocageSpec, coachLevelVerdict, cotationDuRatio, cycleInfo, enduranceCycles, enduranceDoigtsSpec, fingerBestByHold, fingerSpec, homeSpec, j1Exos, levelConfig, mobiliteSpec, onoff3Base, onoff3Next, profileSuccessStats, renfoSpec, ratioLest } from '../src/lib/plan';
import { analyseBilan, bilanScoresNormalises, PRESCRIPTION, type BilanScores } from '../src/lib/bilan';
import { carnetParJour, periode, resume } from '../src/lib/carnet';
import type { Checkin, ReadinessTest, Seance, Voie } from '../src/db';

const MIN = 60_000;
const HOUR = 60 * MIN;
const now = new Date('2026-06-09T19:00:00'); // mardi

const checkin = (partial: Partial<Checkin> = {}): Checkin => ({
  date: '2026-06-09', type: 'intensite', location: 'club', energy: 3, pains: ['aucune'],
  feel: 'moyen', intent: 'standard', override: false, createdAt: now.getTime(),
  ...partial,
});
const voie = (atMs: number, niveau: Voie['niveau'], chute: Voie['chute'], cause?: Voie['cause'], seanceId = 1): Voie => ({
  seanceId, date: now.getTime() + atMs, createdAt: now.getTime() + atMs, niveau, chute, cause, essai: 1, profil: 'devers',
});
const seance = (type: Seance['type'], createdAt: number): Seance => ({ id: ++sid, date: '2026-06-02', type, blocs: [], createdAt });
let sid = 100;
const rd = (deadhangS: number, tractions: number, atMs: number): ReadinessTest => ({
  date: '2026-05-31', holdLabel: 'réglette 2 doigts', deadhangS, tractions, ressenti: 7, createdAt: atMs,
});
const U = (checkins: Checkin[] = [], seances: Seance[] = [], voies: Voie[] = []) => ({ checkins, seances, voies });

describe('ratio de charge (PDC + lest) / PDC', () => {
  it('vaut 1 au poids du corps et suit le lest ajouté', () => {
    expect(ratioLest(75, 0)).toBe(1);
    expect(ratioLest(75, 25)).toBe(1.33);
    expect(ratioLest(0, 10)).toBeNull();
  });

  it('convertit le ratio en cotation estimée (traction et doigts)', () => {
    expect(cotationDuRatio(null, 'traction')).toBeNull();
    expect(cotationDuRatio(1.0, 'traction')).toBe('6a+');
    expect(cotationDuRatio(1.33, 'traction')).toBe('7a+');
    expect(cotationDuRatio(1.5, 'traction')).toBe('8a');
    expect(cotationDuRatio(2, 'traction')).toBe('9a');
    expect(cotationDuRatio(1.0, 'doigts')).toBe('6a');
    expect(cotationDuRatio(1.25, 'doigts')).toBe('6c+');
    expect(cotationDuRatio(1.9, 'doigts')).toBe('9a');
    expect(enduranceCycles('5b')).toBeNull();
    expect(enduranceCycles('5c')).toBe(10);
    expect(enduranceCycles('7a')).toBe(12);
    expect(enduranceCycles('7c')).toBe(18);
    expect(enduranceCycles('8a+')).toBe(24);
    expect(enduranceCycles('8b')).toBeNull();
  });
});

describe('progression du 3"/3" sur 20 mm', () => {
  it('déduit le leste de la charge max doigts, pas de la 1RM traction', () => {
    expect(onoff3Base(75, 10)).toBe(1.5);
    expect(onoff3Base(90, 25)).toBe(13.5);
    expect(onoff3Base(undefined, 10)).toBeNull();
  });
  it('ajoute 2,5 kg après 2 réussites et recule au premier échec', () => {
    expect(onoff3Next(15, true, 0)).toEqual({ load: 15, serie: 1 });
    expect(onoff3Next(15, true, 1)).toEqual({ load: 17.5, serie: 0 });
    expect(onoff3Next(17.5, false, 1)).toEqual({ load: 15, serie: 0 });
    expect(onoff3Next(0, false, 0)).toEqual({ load: 0, serie: 0 });
  });
});

describe('rotation anti-spécialisation', () => {
  const tuesdays = [0, 1, 2, 3].map((i) => new Date(2026, 0, 6 + i * 7)); // 4 mardis consécutifs
  it('couvre les 4 profils sur 4 semaines', () => {
    const nos = tuesdays.map((d) => rotationFor(d).no);
    expect(new Set(nos)).toEqual(new Set([1, 2, 3, 4]));
  });
  it('la semaine 4 est libre', () => {
    const free = tuesdays.map(rotationFor).find((r) => r.liberation);
    expect(free?.mardi).toBeNull();
  });
});

describe('détection de surmenage (14 j glissants)', () => {
  it('3 derniers check-ins avec douleur → bloque', () => {
    const v = evaluateSurmenage(U([
      checkin({ pains: ['doigts'], createdAt: now.getTime() - 20 * HOUR }),
      checkin({ pains: ['doigts'], createdAt: now.getTime() - 44 * HOUR }),
      checkin({ pains: ['avant_bras'], createdAt: now.getTime() - 68 * HOUR }),
    ]), now);
    expect(v.state).toBe('bloque');
    expect(v.alerts.some((a) => a.id === 'pains3')).toBe(true);
  });

  it('un test readiness sans douleur coupe la série de douleurs', () => {
    const v = evaluateSurmenage({
      ...U([
        checkin({ pains: ['doigts'], createdAt: now.getTime() - 20 * HOUR }),
        checkin({ pains: ['doigts'], createdAt: now.getTime() - 44 * HOUR }),
      ]),
      readiness: [{ ...rd(60, 10, now.getTime() - 2 * HOUR), pains: [] }],
    }, now);
    expect(v.alerts.some((a) => a.id === 'pains3')).toBe(false);
  });

  it('écarts entre voies loggées ne bloquent jamais la séance', () => {
    const s1 = seance('intensite', now.getTime() - 14 * 24 * HOUR);
    const s2 = seance('intensite', now.getTime() - 7 * 24 * HOUR);
    const v14 = [
      voie(0, '6b', 'top', undefined, s1.id),
      voie(10 * MIN, '6b', 'top', undefined, s1.id),
      voie(20 * MIN, '6b', 'top', undefined, s1.id),
      voie(-40 * MIN, '6b', 'top', undefined, s2.id),
      voie(-22 * MIN, '6b', 'fin', 'souffle', s2.id),
      voie(-4 * MIN, '6b', 'top', undefined, s2.id),
    ];
    const v = evaluateSurmenage(U([checkin()], [s1, s2], v14), now);
    expect(v.state).toBe('ok');
  });

  it('énergie épuisée + séance < 48h → repos actif', () => {
    const ses = [seance('volume', now.getTime() - 20 * HOUR)];
    const v = evaluateSurmenage(U([checkin({ energy: 1 })], ses, []), now);
    expect(v.state).toBe('repos_actif');
  });

  it('rien à signaler → ok', () => {
    const v = evaluateSurmenage(U([checkin()], [], []), now);
    expect(v.state).toBe('ok');
  });
});

describe('readiness', () => {
  it('baisse >20% → drop', () => {
    const ra = readinessAssessment([rd(100, 20, -4 * 7 * 24 * HOUR), rd(100, 20, -3 * 7 * 24 * HOUR), rd(80, 14, now.getTime())]);
    expect(ra.drop).toBe(true);
  });
  it('stabilité → nominal', () => {
    const ra = readinessAssessment([rd(100, 20, -4 * 7 * 24 * HOUR), rd(100, 20, -3 * 7 * 24 * HOUR), rd(97, 19, now.getTime())]);
    expect(ra.drop).toBe(false);
  });
  it('porte 7a : 3 tops 6c le mardi en 4 semaines + stable', () => {
    const ses = new Array(3).fill(null).map((_, i) => seance('intensite', now.getTime() - (i + 1) * 7 * 24 * HOUR));
    const vs = ses.map((s, i) => voie(-(i + 1) * 7 * 24 * HOUR, '6c', 'top', undefined, s.id));
    const gpt = {
      seances: ses, voies: vs,
      readiness: [rd(100, 20, -4 * 7 * 24 * HOUR), rd(100, 20, -3 * 7 * 24 * HOUR), rd(97, 19, now.getTime())],
    };
    const g = ready7a(gpt, now, evaluateSurmenage(U([checkin()], ses, vs), now));
    expect(g.ready).toBe(true);
    // 2 tops seulement → pas prêt
    expect(ready7a({ ...gpt, voies: vs.slice(0, 2) }, now, evaluateSurmenage(U([], ses, vs.slice(0, 2)), now)).ready).toBe(false);
  });
});

describe('générateur de séances', () => {
  const ctx = (over: Partial<Parameters<typeof generateSeance>[0]> = {}) => ({
    type: 'intensite' as const, location: 'club' as const, energy: 3 as const, intent: 'standard' as const,
    readinessDrop: false, mardiIntense: false, focus: 'devers' as const,
    focusAutre: 'dalle' as const, liberation: false, gate7a: false, maisonSeries: 3, objectif: '6c' as const,
    pratique: 'voie' as const, objectifBloc: 'rouge' as const, ...over,
  });

  it('bloc : séance intensité sans niveau de voie, projet sur la couleur objectif', () => {
    const g = generateSeance(ctx({ pratique: 'bloc', objectifBloc: 'bleu' }));
    expect(g.blocs.every((b) => b.niveau === undefined)).toBe(true);
    expect(g.blocs.some((b) => b.titre === 'Projet bleu')).toBe(true);
    expect(g.blocs[0].titre).toBe('Échauffement jaune');
  });
  it('bloc : objectif jaune → plus de couleur sous jaune, jamais undefined', () => {
    const g = generateSeance(ctx({ pratique: 'bloc', objectifBloc: 'jaune' }));
    expect(g.blocs.map((b) => `${b.titre} ${b.detail}`).join(' ')).not.toContain('undefined');
    expect(g.blocs[0].titre).toBe('Échauffement jaune');
  });
  it('J1 vendredi : un chrono par exercice (3 doigts, 1RM, 5"On/5"Off), repos de 3 min entre séries et avant chaque exercice', () => {
    const [doigts, oneRm, onOff] = j1Exos().map((e) => e.seq);
    expect(doigts.filter((s) => s.k === 'count' && s.d === 5)).toHaveLength(4);
    expect(oneRm.filter((s) => s.k === 'wait')).toHaveLength(5);
    expect(onOff.filter((s) => s.k === 'count' && s.d === 5)).toHaveLength(32);
    expect([doigts, oneRm, onOff].flat().filter((s) => s.k === 'count' && s.d !== 5).every((s) => s.d === 180 || s.d === 10)).toBe(true);
    expect(onOff.at(-1)?.t).toContain('5"Off');
  });
  it('volume : échauffement à objectif −4 puis −3, niveaux 5x valides', () => {
    const g = generateSeance(ctx({ type: 'volume', objectif: '6c' }));
    const echauf = g.blocs.find((b) => b.titre === 'Échauffement');
    expect(echauf?.detail).toContain('5b fluide');
    expect(echauf?.detail).toContain('5c fluide');
    expect(echauf?.niveau).toBe('5+');
    expect(g.blocs.every((b) => b.niveau === undefined || b.niveau === '5+' || b.niveau >= '6a')).toBe(true);
  });

  it('mardi fort + porte 7a + énergie 4 → projet 7a', () => {
    const g = generateSeance(ctx({ energy: 4, gate7a: true, intent: 'renforcer', objectif: '7a' }));
    expect(g.type).toBe('intensite');
    expect(g.blocs.some((b) => b.niveau === '7a')).toBe(true);
  });
  it('mardi intensité → 5c, 6a, 2× 6c, 6b, 6a dans cet ordre', () => {
    const g = generateSeance(ctx());
    expect(g.blocs.map((b) => b.niveau)).toEqual(['5+', '6a', '6c', '6c', '6b', '6a']);
  });
  it('objectif 6b → échauffement 5b, projets 6b, technique 6a (pas de 6c)', () => {
    const g = generateSeance(ctx({ objectif: '6b' }));
    expect(g.blocs.map((b) => b.niveau)).toEqual(['5+', '5+', '6b', '6b', '6a', '5+']);
    expect(g.blocs[0].detail).toContain('5b');
  });
  it('readiness en baisse → intensité −20% (1 seul essai chrono + volume facile)', () => {
    const g = generateSeance(ctx({ readinessDrop: true }));
    expect(g.note).toContain('20%');
    expect(g.blocs.filter((b) => b.niveau === '6c').length).toBe(1);
  });
  it('forme épuisée (energy ≤ 2) → mode volume', () => {
    const g = generateSeance(ctx({ energy: 1 }));
    expect(g.type).toBe('volume');
    expect(g.note).toContain('volume');
  });
  it('mardi intense → jeudi limité à 7 voies, pas de 6c', () => {
    const g = generateSeance(ctx({ type: 'volume', mardiIntense: true }));
    expect(g.blocs.some((b) => b.niveau === '6c')).toBe(false);
    expect(g.note).toContain('Mardi était intense');
    expect(g.note).toContain('7 voies');
  });
  it('mardi facile → 9 voies + 6c test fatigue', () => {
    const g = generateSeance(ctx({ type: 'volume' }));
    expect(g.blocs.some((b) => b.niveau === '6c')).toBe(true);
    expect(g.note).toContain('9 voies');
  });
  it('maison → plan poutre/anneaux, club → 2h mur', () => {
    expect(generateSeance(ctx({ location: 'maison' })).blocs.some((b) => b.titre.toLowerCase().includes('anneaux'))).toBe(true);
    expect(generateSeance(ctx({ location: 'repos_force' })).note).toContain('mobilité');
  });
  it('maison : séries du jour = maisonSeriesFor', () => {
    const g = generateSeance(ctx({ location: 'maison', maisonSeries: 2 }));
    expect(g.blocs.some((b) => b.detail.includes('2 × 8 tractions'))).toBe(true);
    expect(g.note).toContain('on allège');
  });
  it('maison par jour : lundi blocage, vendredi doigts et 1RM, dimanche J3', () => {
    const lundi = generateSeance(ctx({ location: 'maison', day: 1 })).blocs.map((b) => b.titre).join(' ');
    const vendredi = generateSeance(ctx({ location: 'maison', day: 5 })).blocs.map((b) => b.titre).join(' ');
    const dimanche = generateSeance(ctx({ location: 'maison', day: 0 })).blocs.map((b) => b.titre).join(' ');
    expect(lundi).toContain('Blocage 2 bras 90°');
    expect(lundi).not.toContain('lock-offs');
    expect(vendredi).toContain('1RM');
    expect(dimanche).toContain('7"On/3"Off');
    expect(generateSeance(ctx({ location: 'maison' })).blocs.some((b) => b.titre === 'Poutre lock-offs')).toBe(true);
  });
});

describe('ressenti des exos maison → séries suivantes', () => {
  const blocs = (ressentis: Array<'facile' | 'moyen' | 'dur'>) =>
    ressentis.map((ressenti, i) => ({ id: `b${i}`, titre: 'exo', detail: '', restMin: 0, done: true, ressenti }));
  const maison = (ressentis: Array<'facile' | 'moyen' | 'dur'>, createdAt: number) => {
    const ck = checkin({ id: ++sid, location: 'maison', createdAt });
    return { ck, s: { id: ++sid, date: '2026-06-04', type: 'volume' as const, checkinId: ck.id, blocs: blocs(ressentis), createdAt } };
  };

  it('2 exos durs → 2 séries', () => {
    const { s } = maison(['dur', 'dur', 'moyen'], now.getTime() - HOUR);
    expect(maisonSeriesFor([s], [checkin({ id: s.checkinId, location: 'maison' })])).toBe(2);
  });
  it('2 exos faciles sans dur → 4 séries', () => {
    const { s, ck } = maison(['facile', 'facile', 'moyen'], now.getTime() - HOUR);
    expect(maisonSeriesFor([s], [ck])).toBe(4);
  });
  it('pas de séance maison / rien de noté → 3 séries', () => {
    expect(maisonSeriesFor([], [])).toBe(3);
    const ck = checkin({ id: ++sid, location: 'club' });
    const s = { id: ++sid, date: '2026-06-04', type: 'volume' as const, checkinId: ck.id, blocs: blocs(['dur', 'dur']), createdAt: now.getTime() };
    expect(maisonSeriesFor([s], [ck])).toBe(3);
  });
  it('seule la dernière séance maison compte', () => {
    const old = maison(['dur', 'dur'], now.getTime() - 3 * 24 * HOUR);
    const recent = maison(['facile', 'facile'], now.getTime() - HOUR);
    expect(maisonSeriesFor([old.s, recent.s], [old.ck, recent.ck])).toBe(4);
  });
});

describe('analyse des causes', () => {
  it('jauges : les échecs souffle tirent l\'endurance vers le bas', () => {
    const g = gauges([voie(0, '6b', 'fin', 'souffle'), voie(1, '6b', 'fin', 'souffle'), voie(2, '6b', 'fin', 'force'), voie(3, '6b', 'top')]);
    expect(g.endurance.score).toBeLessThan(g.force.score!);
  });
  it('3 chutes en fin de voie → prescription endurance', () => {
    const vs = new Array(3).fill(null).map(() => voie(0, '6b', 'fin', 'souffle'));
    expect(analyses(vs).some((p) => p.deficit === 'endurance')).toBe(true);
  });
  it('2 chutes en milieu sur dévers → lock-off', () => {
    const vs = [voie(0, '6b', 'milieu', 'force'), voie(1, '6b', 'milieu', 'doigts')];
    expect(analyses(vs).some((p) => p.deficit === 'lockoff')).toBe(true);
  });
  it('micro-workouts prescrits par cause', () => {
    const txt = (c: Parameters<typeof microWorkout>[0]) => microWorkout(c).map((b) => b.titre + ' ' + b.detail).join(' ');
    expect(txt('force')).toContain('Lock-offs');
    expect(txt('technique')).toContain('silent');
    expect(txt('mental')).toContain('4-7-8');
    expect(txt('souffle')).toContain('Corde');
  });
  it('lastMardiIntense : détection essais 6c sur séance intensité', () => {
    const ses = [seance('intensite', now.getTime() - 2 * HOUR)]; // mardi même jour
    const vs = [voie(-10 * MIN, '6c', 'fin', 'force', ses[0].id)];
    expect(lastMardiIntense(U([checkin()], ses, vs), now)).toBe(true);
    expect(lastMardiIntense(U([checkin()], ses, []), now)).toBe(false);
  });
});

describe('bilan initial → facteur limitant', () => {
  const bon: BilanScores = {
    flash: 80, doigtsMax: 10, doigtsRes: 12, bras: 25, gainage: 60,
    endurance: 14, mobiliteDouleur: false, recup: 5,
  };
  const ctx = (over: Partial<Parameters<typeof generateSeance>[0]> = {}) => ({
    type: 'intensite' as const, location: 'club' as const, energy: 3 as const, intent: 'standard' as const,
    readinessDrop: false, mardiIntense: false, focus: 'devers' as const,
    focusAutre: 'dalle' as const, liberation: false, gate7a: false, maisonSeries: 3, objectif: '6c' as const,
    pratique: 'voie' as const, objectifBloc: 'rouge' as const, ...over,
  });

  it('détecte le doigt comme facteur limitant et prescribe 2 séances', () => {
    const r = analyseBilan({ ...bon, doigtsRes: 2 });
    expect(r.limite).toBe('doigts');
    expect(r.prescription).toEqual(PRESCRIPTION.doigts);
  });

  it('départage les égalités par la priorité (doigts avant technique)', () => {
    expect(analyseBilan({ ...bon, flash: 10, doigtsRes: 1 }).limite).toBe('doigts');
  });

  it('une douleur de mobilité devient prioritaire', () => {
    expect(analyseBilan({ ...bon, mobiliteDouleur: true }).limite).toBe('mobilite');
  });

  it('les scores sont ramenés sur 100', () => {
    const n = bilanScoresNormalises(bon);
    expect(n.technique).toBe(80);
    expect(n.bras).toBe(100);
    expect(n.mobilite).toBe(100);
  });

  it('sans bilan le plan est inchangé, avec bilan un bloc Priorité est ajouté', () => {
    const base = generateSeance(ctx());
    expect(generateSeance(ctx({ limite: null })).blocs).toHaveLength(base.blocs.length);
    const avec = generateSeance(ctx({ limite: 'endurance' }));
    expect(avec.blocs).toHaveLength(base.blocs.length + 1);
    expect(avec.blocs.at(-1)?.titre).toContain('Endurance');
    expect(avec.note).toContain('Priorité bilan');
    expect(generateSeance(ctx({ limite: 'endurance', location: 'maison' })).blocs.some((b) => b.titre.startsWith('Priorité'))).toBe(false);
    expect(generateSeance(ctx({ limite: 'doigts' })).blocs).toHaveLength(base.blocs.length);
  });
});

describe('intégration Oblyk RAPPEL & cycle 12 semaines (Escalade Pro)', () => {
  it('charge les voies de la salle RAPPEL et filtre par cotation/secteur', () => {
    expect(RAPPEL_ROUTES.length).toBeGreaterThan(50);
    expect(uniqueGrades().length).toBeGreaterThan(10);
    const sixB = filterRoutes(33, 33);
    expect(sixB.every((r) => r.cotation === '6b')).toBe(true);
    expect(cotationToNiveau('6a+')).toBe('6a');
    expect(relaisToProfil(1)).toBe('dalle');
    expect(relaisToProfil(15)).toBe('devers');
    expect(relaisToProfil(25)).toBe('toit');
    expect(relaisToProfil(36)).toBe('devers');
    expect(suggestRoutesFor('6c', 'devers').length).toBeGreaterThan(0);
  });

  it('calcule le niveau 5b→8a, le cycle 12 semaines et les séquences doigts/anneaux', () => {
    expect(levelConfig(1).grade).toBe('5b');
    expect(levelConfig(5).grade).toBe('6c');
    expect(levelConfig(9).grade).toBe('8a');
    const c4 = cycleInfo(now, '2026-05-19', 0); // 3 semaines avant → S4 décharge
    expect(c4.week).toBe(4);
    expect(c4.deload).toBe(true);
    const f4 = fingerSpec(levelConfig(5), c4);
    expect(f4.mode).toBe('recovery');
    expect(f4.sets).toBe(2);
    expect(f4.seq[0].d).toBe(10);
    const f1 = fingerSpec(levelConfig(5), cycleInfo(now, '2026-06-09', 0));
    expect(f1.mode).toBe('repeaters');
    expect(f1.sets).toBe(3);
    expect(f1.seq.filter((p) => p.t.startsWith('Travail')).length).toBe(18);
    const f6 = fingerSpec(levelConfig(5), cycleInfo(now, '2026-05-05', 0));
    expect(f6.mode).toBe('max');
    expect(f6.sets).toBe(5);
    expect(f6.seq.some((p) => p.d === 180)).toBe(true);
    const h = homeSpec(levelConfig(5), c4);
    expect(h.seq.some((p) => p.k === 'wait')).toBe(true);
    expect(fingerBestByHold([{ date: '2026-06-01', hold: '15mm', kg: 10, sets: 5, work: 7, week: 1, createdAt: 1 }])['15mm']).toBe(10);
  });

  it('mercredi mobilité & samedi renforcement : adaptés au niveau et à la décharge', () => {
    const debutant = mobiliteSpec(levelConfig(1));
    const avance = mobiliteSpec(levelConfig(9));
    expect(debutant.tier).toBe('debutant');
    expect(avance.hold).toBeGreaterThan(debutant.hold);
    expect(avance.items.length).toBeGreaterThan(debutant.items.length);
    expect(mobiliteSpec(levelConfig(5)).minutes).toBe(15);

    const s2 = cycleInfo(now, '2026-06-01', 0); // S2
    const s4 = cycleInfo(now, '2026-05-19', 0); // S4 décharge
    expect(renfoSpec(levelConfig(5), s2).sets).toBe(3);
    expect(renfoSpec(levelConfig(9), s2).sets).toBe(4);
    expect(renfoSpec(levelConfig(1), s2).sets).toBe(2);
    expect(renfoSpec(levelConfig(5), s4).sets).toBe(2);
    expect(renfoSpec(levelConfig(5), s2).seq.filter((p) => p.k === 'wait').length).toBe(12);
    expect(renfoSpec(levelConfig(5), s2).seq.filter((p) => p.k === 'count' && p.d === 30).length).toBe(6);
  });

  it('planning validé : lundi blocage allégé, vendredi doigts, dimanche J3', () => {
    const cfg = levelConfig(5);
    const s2 = cycleInfo(now, '2026-06-01', 0);
    const lundi = blocageSpec(cfg, s2);
    const vendredi = fingerSpec(cfg, s2);
    const dimanche = enduranceDoigtsSpec(cfg);
    expect(lundi.items.map((i) => i.titre)).toEqual(['Blocage 2 bras 90°', 'Front lever 1/4', 'Dips aux anneaux']);
    expect(lundi.items.every((i) => i.rest <= 120)).toBe(true);
    expect(lundi.seq.filter((p) => p.k === 'count' && p.d === 10).length).toBe(3 * lundi.sets);
    expect(vendredi.mode).toBe('repeaters');
    expect(dimanche.items.every((i) => i.rest === 180)).toBe(true);
    expect(dimanche.seq.filter((p) => p.k === 'wait').length).toBe(dimanche.sets);
    expect(dimanche.seq.filter((p) => p.k === 'count' && p.d === 7).length).toBe(3 * dimanche.sets);
  });

  it('désigne le profil faible et le verdict coach sur 21 jours', () => {
    const vs: Voie[] = [
      { ...voie(-2 * 24 * HOUR, '6c', 'top'), profil: 'dalle' },
      { ...voie(-3 * 24 * HOUR, '6c', 'top'), profil: 'dalle' },
      { ...voie(-4 * 24 * HOUR, '6c', 'fin', 'force'), profil: 'devers' },
      { ...voie(-5 * 24 * HOUR, '6c', 'fin', 'force'), profil: 'devers' },
    ];
    expect(profileSuccessStats(vs).weak?.profil).toBe('devers');
    const fiveTops = [0, 1, 2, 3, 4].map((d) => voie(-d * 24 * HOUR, '6c', 'top'));
    expect(coachLevelVerdict(fiveTops, '6c', now).delta).toBe(1);
  });
});

describe('carnet', () => {
  it('regroupe par jour et résume une période', () => {
    const t = new Date(2026, 4, 12, 18).getTime();
    const seance = { id: 1, date: '2026-05-12', type: 'intensite', createdAt: t, blocs: [
      { id: 'a', titre: 'Renfo', detail: '', done: true },
      { id: 'b', titre: 'Voie', detail: '', niveau: '6c', done: true },
      { id: 'c', titre: 'Pas fait', detail: '' },
    ] } as Seance;
    const voie6c = { id: 1, seanceId: 1, date: t, niveau: '6c', profil: 'dalle', chute: 'top', essai: 1, createdAt: t } as Voie;
    const data = { seances: [seance], voies: [voie6c], finger: [], readiness: [] };
    const jours = carnetParJour(data);
    expect(jours.map((j) => j.date)).toEqual(['2026-05-12']);
    const r = resume(jours);
    expect(r).toMatchObject({ seances: 1, exercices: 1, voies: 1, tops: 1, niveauMax: '6c' });
    expect(resume(periode(jours, '2026-06-01', '2026-06-30')).seances).toBe(0);
  });
});
