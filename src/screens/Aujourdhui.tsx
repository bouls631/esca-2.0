import { useState } from 'react';
import { format } from 'date-fns';
import type { AppData, Tab } from '../App';
import { db, PROFIL_LABELS } from '../db';
import { Btn, Card, Chip, Tag, TimerCard } from '../components/ui';
import { Aide } from '../components/Aide';
import { SeqTimerCard } from '../components/SeqTimerCard';
import { rotationFor } from '../lib/cycles';
import { evaluateSurmenage } from '../lib/surmenage';
import { ready7a } from '../lib/readiness';
import { blocageSpec, coachLevelVerdict, cycleInfo, enduranceDoigtsSpec, fingerBestByHold, fingerSpec, HOLD_LABELS, j1Spec, levelConfig, onoff3Base, onoff3Next, profileSuccessStats, renfoSpec } from '../lib/plan';
import { analyseBilan, LIMITE_LABELS } from '../lib/bilan';
import { ReadinessSheet } from './ReadinessSheet';
import { BilanSheet } from './BilanSheet';

export default function Aujourdhui({ data, now, go }: { data: AppData; now: Date; go: (t: Tab) => void }) {
  const [readinessOpen, setReadinessOpen] = useState(false);
  const [bilanOpen, setBilanOpen] = useState(false);
  const [fingerKg, setFingerKg] = useState<string>('0');
  const dayN = now.getDay();
  const key = format(now, 'yyyy-MM-dd');
  const checkedToday = data.checkins.some((c) => c.date === key);
  const lastReadiness = [...data.readiness].sort((a, b) => b.createdAt - a.createdAt)[0];
  const readinessStale = !lastReadiness || now.getTime() - lastReadiness.createdAt > 9 * 24 * 3600 * 1000;
  const verdict = evaluateSurmenage(data, now);
  const gate7a = ready7a({ seances: data.seances, voies: data.voies, readiness: data.readiness }, now, verdict);
  const rotation = rotationFor(now);
  const isSessionDay = dayN === 2 || dayN === 4;
  const lastBilan = [...data.bilans].sort((a, b) => b.createdAt - a.createdAt)[0];
  const bilan = lastBilan ? analyseBilan(lastBilan.scores) : null;
  const refs = lastBilan?.scores;   // charges mesurées au bilan, sinon valeurs de référence

  const cfg = levelConfig(data.profile.level ?? 5);
  const cyc = cycleInfo(now, data.profile.cycleStart, data.profile.weekOffset);
  const maxDoigts = data.profile.lestDoigts ?? lastBilan?.scores.doigtsMax ?? null;
  const lest3 = data.profile.lestOnOff3 ?? onoff3Base(data.profile.pdc, maxDoigts);
  const fSpec = fingerSpec(cfg, cyc);
  const bSpec = blocageSpec(cfg, cyc);
  const j3Spec = enduranceDoigtsSpec(cfg, lest3);
  const rSpec = renfoSpec(cfg, cyc);
  const j1Seq = j1Spec();
  const fBest = fingerBestByHold(data.finger);
  const pStats = profileSuccessStats(data.voies);
  const cVerdict = coachLevelVerdict(data.voies, cfg.grade, now);

  async function setLevel(lv: number) {
    const clamped = Math.max(1, Math.min(9, lv));
    await db.profile.put({ ...data.profile, id: 'me', level: clamped });
  }

  async function nudgeWeek(delta: number) {
    const nextOff = (data.profile.weekOffset ?? 0) + delta;
    await db.profile.put({ ...data.profile, id: 'me', cycleStart: cyc.startIso, weekOffset: nextOff });
  }

  async function resetCycle(bump = 0) {
    const nextLv = Math.max(1, Math.min(9, cfg.level + bump));
    await db.profile.put({ ...data.profile, id: 'me', level: nextLv, cycleStart: key, weekOffset: 0 });
  }

  async function logFingerSession() {
    const kg = Math.max(0, parseFloat(fingerKg) || 0);
    await db.finger.add({
      date: key,
      hold: fSpec.hold,
      kg,
      sets: fSpec.sets,
      work: fSpec.work,
      week: cyc.week,
      createdAt: Date.now(),
    });
  }

  async function logOnOff3(reussi: boolean) {
    if (lest3 == null || data.profile.onoff3LastDate === key) return;
    const next = onoff3Next(lest3, reussi, data.profile.onoff3Serie ?? 0);
    await db.profile.put({
      ...data.profile, id: 'me',
      lestOnOff3: next.load,
      onoff3Serie: next.serie,
      onoff3Last: reussi ? 'ok' : 'rate',
      onoff3LastDate: key,
    });
  }

  const dayLabel =
    dayN === 1 ? 'Lundi — Blocage et gainage allégés' :
    dayN === 2 ? 'Mardi — Voie max (intensité)' :
    dayN === 4 ? 'Jeudi — Volume / Endurance' :
    dayN === 5 ? 'Vendredi — Doigts + 1RM' :
    dayN === 0 ? 'Dimanche — Readiness + endurance doigts' :
    dayN === 3 ? 'Mercredi — Repos complet' :
    'Samedi — Renforcement';

  return (
    <div className="space-y-3">
      <Card>
        <div className="flex items-center justify-between">
          <p className="font-mono text-sm font-bold uppercase tracking-wider text-zinc-200">{dayLabel}</p>
          <Tag tone={dayN === 2 ? 'amber' : dayN === 4 ? 'sky' : 'zinc'}>
            {dayN === 2 ? 'INTENSITÉ' : dayN === 4 ? 'VOLUME' : `S${cyc.week}/12`}
          </Tag>
        </div>
        <p className="mt-2 font-mono text-xs text-zinc-400">
          Rotation anti-spécialisation · semaine {rotation.no}/4 :{' '}
          {rotation.liberation
            ? 'SEMAINE LIBRE — profils au choix (ou récupération)'
            : `mardi : ${rotation.mardi} · jeudi : ${rotation.jeudi}`}
          {pStats.weak && ` · profil faible : ${PROFIL_LABELS[pStats.weak.profil]} (${pStats.weak.pct}% top)`}
        </p>
        <Aide text="Rotation de 4 semaines : on change de profil de mur chaque semaine pour éviter la spécialisation. La semaine 4 est libre (profils au choix ou récupération)." />
      </Card>

      <Card>
        <div className="flex items-center justify-between">
          <p className="font-mono text-sm font-bold uppercase tracking-wider text-zinc-200">Tests → programme</p>
          <Tag tone={bilan ? 'amber' : 'zinc'}>{bilan ? 'BILAN FAIT' : 'À FAIRE'}</Tag>
        </div>
        <p className="mt-2 font-mono text-xs text-zinc-400">
          {bilan
            ? `Facteur limitant : ${LIMITE_LABELS[bilan.limite]} (${bilan.score}/100). Cette priorité est ajoutée à tes séances de club (sauf doigts : travaillés vendredi et dimanche).`
            : '8 tests (~15 min) avant le programme : on identifie ce qui te freine vraiment, puis on adapte les séances.'}
        </p>
        {bilan && (
          <p className="mt-1 font-mono text-[11px] text-emerald-300">
            {bilan.prescription.join(' · ')}
          </p>
        )}
        <Btn size="lg" className="mt-3" variant={bilan ? 'ghost' : 'primary'} onClick={() => setBilanOpen(true)}>
          {bilan ? 'Refaire les tests' : 'Faire les tests'}
        </Btn>
      </Card>

      {verdict.state !== 'ok' && (
        <Card className={verdict.state === 'bloque' ? 'border-red-600 bg-red-950/30' : 'border-amber-600 bg-amber-950/20'}>
          {verdict.alerts.map((a) => (
            <div key={a.id} className="mb-2 last:mb-0">
              <p className={`font-mono text-sm font-bold ${a.sev === 'rouge' ? 'text-red-200' : 'text-amber-200'}`}>{a.title}</p>
              <p className="font-mono text-xs text-zinc-300">{a.message}</p>
            </div>
          ))}
        </Card>
      )}

      {isSessionDay && (
        <Card>
          {checkedToday ? (
            <>
              <p className="font-mono text-sm text-zinc-300">Check-in fait ✓ — plan généré.</p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <Btn size="lg" onClick={() => go('seance')}>Ma séance</Btn>
                <Btn size="lg" variant="ghost" onClick={() => go('salle')}>Roue RAPPEL</Btn>
              </div>
            </>
          ) : (
            <>
              <p className="font-mono text-sm text-zinc-300">30 secondes de check-in avant d'attaquer : j'évalue le surmenage et je génère ton plan.</p>
              <Btn size="lg" className="mt-3" onClick={() => go('seance')}>Commencer le check-in</Btn>
            </>
          )}
        </Card>
      )}

      {dayN === 1 && (
        <>
          <Card>
            <p className="font-mono text-sm font-bold uppercase text-zinc-200">J2 allégé — pas de fingerboard</p>
            <p className="mt-1 font-mono text-xs text-zinc-400">
              Blocage et gainage sans charger les doigts au max : on arrive frais à la voie max de mardi. Blocage lesté à 0 kg tant que 10 s au PDC ne sont pas tenues.
            </p>
            <Aide text="Le fingerboard est déplacé au vendredi, à trois jours de la voie max. Pas de test de force sur les doigts aujourd'hui." />
          </Card>
          <SeqTimerCard
            title="Chrono · Blocage et gainage allégés (lundi)"
            badge={`${bSpec.sets} séries`}
            seq={bSpec.seq}
          >
            <div className="mt-2 space-y-1">
              {bSpec.items.map((it) => (
                <p key={it.titre} className="font-mono text-xs text-zinc-400">
                  • <span className="font-bold text-zinc-200">{it.titre}</span> : {it.reps} (repos {Math.floor(it.rest / 60)}:{String(it.rest % 60).padStart(2, '0')})
                </p>
              ))}
            </div>
          </SeqTimerCard>
        </>
      )}

      {dayN === 5 && (
        <>
          <SeqTimerCard
            title={`Chrono · Force de doigts (vendredi) — ${fSpec.badge}`}
            badge={fSpec.hold}
            seq={fSpec.seq}
            meta={fSpec.meta}
            onComplete={() => void logFingerSession()}
          >
            <p className="mt-2 font-mono text-xs text-zinc-400">{fSpec.hint}</p>
            <Aide text="Plan poutre 8 semaines sur 12 : répétitions 7 s/3 s (S1-3), récup (S4), suspensions max 10 s (S5-7), test 10 s (S8). Le vendredi place les doigts à trois jours de la voie max du mardi. Note le lest utilisé pour suivre tes records." />
            <div className="mt-3 flex items-center gap-2">
              <input
                type="number"
                min={0}
                step={0.5}
                value={fingerKg}
                onChange={(e) => setFingerKg(e.target.value)}
                placeholder="Lest en kg (0 = PDC)"
                className="flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3 py-2 font-mono text-xs text-zinc-100"
              />
              <Chip onClick={() => void logFingerSession()}>Noter {fingerKg || 0} kg</Chip>
            </div>
            {Object.keys(fBest).length > 0 && (
              <p className="mt-2 font-mono text-[11px] text-zinc-400">
                Records :{' '}
                {Object.entries(fBest)
                  .map(([h, kg]) => `${HOLD_LABELS[h] ?? h} (${kg > 0 ? `+${kg}kg` : 'PDC'})`)
                  .join(' · ')}
              </p>
            )}
          </SeqTimerCard>
          <SeqTimerCard
            title={`Chrono · J1 — 3 doigts, 1RM et 5"/5"`}
            badge="3 min de repos"
            seq={j1Seq}
          >
            <div className="mt-2 space-y-1">
              <p className="font-mono text-xs text-zinc-300">• <span className="font-bold text-emerald-300">Suspension 20 mm</span> : charge de référence +{refs?.doigtsMax ?? 10} kg (mesurée au bilan) ; poutre selon le curseur de niveau.</p>
              <p className="font-mono text-xs text-zinc-300">• <span className="font-bold text-emerald-300">3 doigts tendus</span> : 4 × 5 s, 0 kg de lest, à ajuster selon ta sensation.</p>
              <p className="font-mono text-xs text-zinc-300">• <span className="font-bold text-emerald-300">Traction lestée 1RM</span> : 5 essais à +{refs?.bras ?? 25} kg (mesuré au bilan), 2 à 5 min de repos, vitesse max et 1 s de verrouillage.</p>
              <p className="font-mono text-xs text-zinc-300">• <span className="font-bold text-emerald-300">5"On/5"Off 20 mm</span> : 2 séries, 5 → 8 reps, arrêt à 6 min.</p>
            </div>
          </SeqTimerCard>
        </>
      )}

      {dayN === 3 && (
        <Card>
          <p className="font-mono text-sm font-bold uppercase text-zinc-200">Repos complet (mercredi)</p>
          <p className="mt-1 font-mono text-xs text-zinc-400">
            Coupure entre la voie max du mardi et le volume du jeudi : pas de salle, pas de musculation, pas de doigts. Marche tranquille 20 min et sommeil.
          </p>
          <Aide text="Si les doigts restent raides au réveil au-delà de 10 minutes, garde le repos : c'est ce qui permet d'enchaîner deux séances de salle par semaine." />
        </Card>
      )}

      {dayN === 6 && (
        <SeqTimerCard
          title="Chrono · Renforcement (samedi)"
          badge={`Niveau ${cfg.grade} · ${rSpec.sets} séries`}
          seq={rSpec.seq}
        >
          <div className="mt-2 space-y-1">
            {rSpec.items.map((it) => (
              <p key={it.titre} className="font-mono text-xs text-zinc-400">
                • <span className="font-bold text-zinc-200">{it.titre}</span> : {it.reps}
              </p>
            ))}
          </div>
        </SeqTimerCard>
      )}

      {(dayN === 0 || readinessStale) && (
        <Card>
          <p className="font-mono text-sm font-bold uppercase text-zinc-200">Readiness hebdo</p>
          <p className="mt-1 font-mono text-xs text-zinc-400">
            {lastReadiness && dayN !== 0
              ? `Dernier test le ${format(lastReadiness.createdAt, 'd MMM', { locale: undefined })} — plus de 9 jours.`
              : 'Dimanche soir : 5 min pour calibrer la semaine (deadhang poutre + tractions + ressenti).'}
          </p>
          <Aide text="Dimanche soir, 5 min : deadhang sur ta prise de référence + tractions + ressenti. Sert à détecter une baisse >20% et à alléger la semaine suivante." />
          <Btn size="lg" className="mt-3" onClick={() => setReadinessOpen(true)}>Faire le test</Btn>
        </Card>
      )}

      {dayN === 0 && (
        <SeqTimerCard
          title="Chrono · Endurance des doigts (dimanche — J3)"
          badge={`${j3Spec.sets} séries`}
          seq={j3Spec.seq}
        >
          <div className="mt-2 space-y-1">
            {j3Spec.items.map((it) => (
              <p key={it.titre} className="font-mono text-xs text-zinc-400">
                • <span className="font-bold text-zinc-200">{it.titre}</span> : {it.reps} (repos 10 min)
              </p>
            ))}
          </div>
          <div className="mt-3 space-y-2 border-t border-zinc-800 pt-3">
            <p className="font-mono text-xs text-zinc-300">
              3&quot;/3&quot; : <b className="text-emerald-400">{lest3 == null ? 'charge à renseigner' : `+${lest3} kg`}</b>
              {data.profile.onoff3Last && ` · dernier dimanche : ${data.profile.onoff3Last === 'ok' ? '✓ réussi' : '✗ raté'}`}
              {` · ${data.profile.onoff3Serie ?? 0}/2 avant +2,5 kg`}
            </p>
            {lest3 == null ? (
              <p className="font-mono text-[11px] text-amber-300">Renseigne ton PDC et ta charge max 5 s sur 20 mm dans Réglages.</p>
            ) : (
              <>
                <div className="flex gap-2">
                  <Btn className="flex-1" disabled={data.profile.onoff3LastDate === key} onClick={() => void logOnOff3(true)}>✓ Réussi</Btn>
                  <Btn variant="danger" className="flex-1" disabled={data.profile.onoff3LastDate === key} onClick={() => void logOnOff3(false)}>✗ Raté</Btn>
                </div>
                {data.profile.onoff3LastDate === key && <p className="font-mono text-[10px] text-zinc-500">Déjà noté ce dimanche.</p>}
              </>
            )}
          </div>
          <Aide text={`J3 : volume de tirage et endurance des doigts, 10 min de repos entre chaque série. Le test readiness reste isolé avant. Le 3"/3" se fait sur 20 mm : charge = 90 % de (PDC + charge max 5 s sur 20 mm) − PDC, pas la 1RM traction. +2,5 kg après 2 dimanches réussis d'affilée (règle 2-for-2, ACSM 2-10 %), −2,5 kg au premier échec ; les tendons des doigts s'adaptent plus lentement (Lattice : paliers 1-3 %).`} />
        </SeqTimerCard>
      )}

      {gate7a.ready && (
        <Card className="border-emerald-500 bg-emerald-950/30">
          <p className="font-mono text-sm font-bold text-emerald-300">🔓 PRÊT POUR LE 7a</p>
          <p className="font-mono text-xs text-zinc-300">
            3 tops 6c le mardi en 4 semaines + readiness stable + aucun blocage. Le mardi passe automatiquement en mode projet 7a (3 essais).
          </p>
        </Card>
      )}

      <Card>
        <div className="flex items-center justify-between">
          <p className="font-mono text-xs font-bold uppercase tracking-widest text-zinc-500">
            Cycle 12 sem · {cyc.phaseName}
          </p>
          <Tag tone={cyc.deload ? 'amber' : 'emerald'}>
            Semaine {cyc.week}/12 {cyc.deload ? '· décharge' : ''}
          </Tag>
        </div>
        <Aide text="Cycle de 12 semaines : S1-4 adaptation, S5-8 intensification, S9-12 conversion. Les semaines 4/8/12 sont des décharges (moins de volume, pas de lest). Le cycle avance tout seul ; les boutons S−1/S+1 permettent de corriger." />

        <div className="mt-3 flex items-center gap-2">
          <Chip onClick={() => void setLevel(cfg.level - 1)}>−</Chip>
          <div className="flex-1 text-center">
            <p className="font-mono text-xs text-zinc-400">
              Cible <span className="text-base font-black text-emerald-400">{cfg.grade}</span> · rythme {cfg.cruise} · échau {cfg.easy}
            </p>
            <p className="font-mono text-[11px] text-zinc-500">
              Doigts {cfg.hold} ({cfg.lest}) · charge {cfg.charge}
            </p>
          </div>
          <Chip onClick={() => void setLevel(cfg.level + 1)}>+</Chip>
        </div>

        <p className="mt-2 font-mono text-xs text-zinc-300">
          {cVerdict.need !== undefined
            ? `Avis coach (${cfg.grade}) : besoin de 5 voies sur 3 jours (actuel : ${cVerdict.need}).`
            : cVerdict.delta === 1
              ? `🔥 ${Math.round((cVerdict.rate ?? 0) * 100)}% de réussite sur ${cVerdict.n} voies à ${cfg.grade} → prêt à monter d'un cran.`
              : cVerdict.delta === -1
                ? `⚠ ${Math.round((cVerdict.rate ?? 0) * 100)}% sur ${cVerdict.n} voies à ${cfg.grade} → consolide un cran en dessous.`
                : `✓ ${Math.round((cVerdict.rate ?? 0) * 100)}% sur ${cVerdict.n} voies à ${cfg.grade} → niveau adapté, on consolide.`}
        </p>
        <Aide text="L'avis du coach demande au moins 5 voies à la cotation cible, sur 3 jours différents, dans les 21 derniers jours. ≥70% de tops → monter d'un cran ; ≤20% → consolidé en dessous." />
        {cVerdict.delta !== undefined && cVerdict.delta !== 0 && (
          <Btn className="mt-2 w-full" onClick={() => void setLevel(cfg.level + cVerdict.delta!)}>
            Appliquer le conseil ({cVerdict.delta > 0 ? '+1 cran' : '−1 cran'})
          </Btn>
        )}

        <div className="mt-3 flex items-center justify-between border-t border-zinc-800 pt-2">
          <div className="flex gap-1.5">
            <Chip className="px-2.5 py-1 text-xs" onClick={() => void nudgeWeek(-1)}>◀ S−1</Chip>
            <Chip className="px-2.5 py-1 text-xs" onClick={() => void nudgeWeek(1)}>S+1 ▶</Chip>
          </div>
          {cyc.week >= 12 ? (
            <Chip selected onClick={() => void resetCycle(cVerdict.delta === 1 ? 1 : 0)}>
              🎓 Nouveau cycle
            </Chip>
          ) : (
            <Chip className="px-2.5 py-1 text-xs" onClick={() => void resetCycle(0)}>Relancer S1</Chip>
          )}
        </div>
      </Card>

      <TimerCard />
      <ReadinessSheet open={readinessOpen} onClose={() => setReadinessOpen(false)} profile={data.profile} existing={data.readiness} />
      <BilanSheet open={bilanOpen} onClose={() => setBilanOpen(false)} bilans={data.bilans} />
    </div>
  );
}
