import { useRef, useState } from 'react';
import { format, parse, subDays } from 'date-fns';
import { fr } from 'date-fns/locale';
import type { AppData } from '../App';
import { AXIS_LABELS, exportAll, importAll, NIVEAU_LABELS, PROFIL_LABELS, type Axis, type Niveau } from '../db';
import { Bar, Btn, Card, Tag } from '../components/ui';
import { Aide } from '../components/Aide';
import { Sheet } from '../components/Sheet';
import { ReadinessSheet } from './ReadinessSheet';
import { BilanSheet } from './BilanSheet';
import Seance from './Seance';
import { evaluateSurmenage } from '../lib/surmenage';
import { ready7a, readinessAssessment } from '../lib/readiness';
import { analyses, gauges } from '../lib/analyse-causes';
import { analyseBilan, LIMITE_LABELS } from '../lib/bilan';
import { cycleInfo, fingerBestByHold, HOLD_LABELS, profileSuccessStats } from '../lib/plan';

const AXES: Axis[] = ['force', 'endurance', 'technique', 'mental'];
const NIVEAUX: Niveau[] = ['5+', '6a', '6b', '6b+', '6c', '7a'];

export default function Stats({ data, now }: { data: AppData; now: Date }) {
  const [readinessOpen, setReadinessOpen] = useState(false);
  const [bilanOpen, setBilanOpen] = useState(false);
  const [openDay, setOpenDay] = useState<Date | null>(null);
  const lastBilan = [...data.bilans].sort((a, b) => b.createdAt - a.createdAt)[0];
  const bilan = lastBilan ? analyseBilan(lastBilan.scores) : null;
  const cyc = cycleInfo(now, data.profile.cycleStart, data.profile.weekOffset);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const verdict = evaluateSurmenage(data, now);
  const gate = ready7a({ seances: data.seances, voies: data.voies, readiness: data.readiness }, now, verdict);
  const ra = readinessAssessment(data.readiness);
  const pStats = profileSuccessStats(data.voies);
  const fBest = fingerBestByHold(data.finger);

  const voies14 = data.voies.filter((v) => v.date >= subDays(now, 14).getTime());
  const g = gauges(voies14);
  const presc = analyses(voies14);

  const todayKey = format(now, 'yyyy-MM-dd');
  const days = Array.from({ length: 14 }, (_, i) => {
    const d = subDays(now, 13 - i);
    const key = format(d, 'yyyy-MM-dd');
    return {
      d,
      isToday: key === todayKey,
      voies: data.voies.filter((v) => format(v.date, 'yyyy-MM-dd') === key).length,
      planned: data.seances.some((s) => s.date === key),
    };
  });

  const sessions = [...data.seances].sort((a, b) => b.createdAt - a.createdAt).slice(0, 10);

  async function doExport() {
    const all = await exportAll();
    const blob = new Blob([JSON.stringify(all, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `coach-voie-${format(now, 'yyyy-MM-dd')}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  async function doImport(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const txt = await file.text();
      await importAll(JSON.parse(txt) as Record<string, unknown>);
    } catch {
      alert('Fichier de sauvegarde invalide.');
    } finally {
      e.target.value = '';
    }
  }

  return (
    <div className="space-y-3">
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
        {(!bilan || cyc.deload) && (
          <Btn size="lg" className="mt-3" variant={bilan ? 'ghost' : 'primary'} onClick={() => setBilanOpen(true)}>
            {bilan ? 'Refaire les tests' : 'Faire les tests'}
          </Btn>
        )}
      </Card>

      <Card>
        <p className="font-mono text-xs font-bold uppercase tracking-widest text-zinc-500">Porte 7a</p>
        <Aide text="3 tops 6c le mardi sur 4 semaines + readiness stable (pas de baisse >20%) + aucun blocage surmenage sur 14 jours. Le mardi passe alors en projet 7a (3 essais)." />
        <div className="mt-2 space-y-1">
          {gate.checks.map((c) => (
            <p key={c.label} className={`font-mono text-xs ${c.ok ? 'text-emerald-400' : 'text-zinc-400'}`}>
              {c.ok ? '✓' : '✗'} {c.label}
            </p>
          ))}
        </div>
        <p className={`mt-3 font-mono text-sm font-black uppercase ${gate.ready ? 'text-emerald-400' : 'text-zinc-500'}`}>
          {gate.ready ? '🔓 Prêt pour le 7a' : 'Pas encore prêt — les ✓ se construisent en grimpant le mardi'}
        </p>
      </Card>

      <Card>
        <p className="font-mono text-xs font-bold uppercase tracking-widest text-zinc-500">Jauges (14 jours)</p>
        <Aide text="Calculées à partir de tes chutes sur 14 jours (cause + point de chute). Une jauge basse déclenche une prescription : endurance, lock-off, technique ou mental." />
        <div className="mt-3 space-y-3">
          {AXES.map((a) => <Bar key={a} label={AXIS_LABELS[a]} score={g[a].score} n={g[a].n} />)}
        </div>
        {presc.length > 0 && (
          <div className="mt-3 space-y-1 border-t border-zinc-800 pt-3">
            {presc.map((p) => (
              <p key={p.deficit} className="font-mono text-[11px] text-zinc-300"><span className="font-bold text-sky-300">{p.titre}</span> — {p.detail}</p>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <div className="flex items-center justify-between">
          <p className="font-mono text-xs font-bold uppercase tracking-widest text-zinc-500">Calendrier 14 jours</p>
          <Tag tone="zinc">{format(now, 'd MMM', { locale: fr })}</Tag>
        </div>
        <div className="mt-2 grid grid-cols-7 gap-1">
          {days.map(({ d, isToday, voies, planned }) => (
            <button key={d.getTime()} onClick={() => setOpenDay(d)} className={isToday ? 'rounded-lg border border-zinc-400 px-0.5 py-1.5 text-center' : 'rounded-lg border border-zinc-800 px-0.5 py-1.5 text-center'}>
              <p className="font-mono text-[9px] uppercase text-zinc-500">{format(d, 'EEE', { locale: fr }).slice(0, 2)}</p>
              <p className={`font-mono text-sm font-bold tabular-nums ${planned ? (voies > 0 ? 'text-emerald-400' : 'text-amber-400') : 'text-zinc-600'}`}>
                {voies > 0 ? voies : '·'}
              </p>
            </button>
          ))}
        </div>
        <p className="mt-2 font-mono text-[10px] text-zinc-600">chiffre = voies loggées · vert = séance loggée · ambre = planifiée sans log · touche un jour pour le rouvrir</p>
      </Card>

      <Card>
        <div className="flex items-center justify-between">
          <p className="font-mono text-xs font-bold uppercase tracking-widest text-zinc-500">Historique</p>
          <div className="flex gap-1.5">
            <input ref={fileRef} type="file" accept="application/json" className="hidden" onChange={(e) => void doImport(e)} />
            <Btn variant="ghost" className="min-h-8 px-2 py-1 text-xs" onClick={() => fileRef.current?.click()}>Import JSON</Btn>
            <Btn className="min-h-8 px-2 py-1 text-xs" onClick={() => void doExport()}>Export JSON</Btn>
          </div>
        </div>
        <div className="mt-2 space-y-1.5">
          {sessions.length === 0 && <p className="font-mono text-xs text-zinc-500">Aucune séance enregistrée.</p>}
          {sessions.map((s) => {
            const vs = data.voies.filter((v) => v.seanceId === s.id);
            const tops = vs.filter((v) => v.chute === 'top').length;
            return (
              <button key={s.id} onClick={() => setOpenDay(parse(s.date, 'yyyy-MM-dd', now))} className="block w-full text-left font-mono text-xs text-zinc-300">
                <span className="text-zinc-500">{format(parse(s.date, 'yyyy-MM-dd', now), 'EEE d MMM', { locale: fr }).slice(0, 8)}</span>{' '}
                <span className="font-bold">{s.type === 'intensite' ? 'INT' : 'VOL'}</span>{' '}
                {vs.length > 0
                  ? `— ${vs.length} voies, ${tops} tops${vs.some((v) => v.niveau === '6c' || v.niveau === '7a') ? ` (max ${maxNiveau(vs.map((v) => v.niveau))})` : ''}`
                  : '— pas de voie loggée'}
                {data.checkins.some((c) => c.date === s.date && c.override) && <span className="text-amber-400"> · ⚠ override</span>}
              </button>
            );
          })}
        </div>
      </Card>

      <Card>
        <p className="font-mono text-xs font-bold uppercase tracking-widest text-zinc-500">Par niveau</p>
        <div className="mt-2 space-y-1">
          {NIVEAUX.map((n) => {
            const vs = data.voies.filter((v) => v.niveau === n);
            const tops = vs.filter((v) => v.chute === 'top').length;
            return (
              <p key={n} className="font-mono text-xs text-zinc-300">
                <span className="inline-block w-10 font-bold">{NIVEAU_LABELS[n]}</span>
                {vs.length} voie{vs.length > 1 ? 's' : ''} · <b className="text-emerald-400">{tops} top{tops > 1 ? 's' : ''}</b>
                {vs.length > 0 && <span className="text-zinc-500"> · {Math.round((tops / vs.length) * 100)}%</span>}
              </p>
            );
          })}
        </div>
      </Card>

      <Card>
        <p className="font-mono text-xs font-bold uppercase tracking-widest text-zinc-500">Réussite par profil</p>
        <Aide text="Taux de top par type de mur sur tes 40 dernières voies. Le profil le plus faible (avec au moins 2 voies notées) est priorisé le jeudi." />
        {pStats.list.length === 0 ? (
          <p className="mt-2 font-mono text-xs text-zinc-500">Note des voies pour voir tes taux par profil.</p>
        ) : (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {pStats.list.map((x) => (
              <span
                key={x.profil}
                className="rounded-full border border-zinc-700 bg-zinc-950 px-2.5 py-1 font-mono text-xs text-zinc-300"
              >
                {PROFIL_LABELS[x.profil]} <b className="text-emerald-400">{x.pct}%</b> · {x.n}v
              </span>
            ))}
          </div>
        )}
        {pStats.weak && (
          <p className="mt-2 font-mono text-xs text-amber-300">
            Point faible : <b>{PROFIL_LABELS[pStats.weak.profil]}</b> ({pStats.weak.pct}% sur {pStats.weak.n} voies) — à prioriser le jeudi.
          </p>
        )}
      </Card>

      {data.finger.length > 0 && (
        <Card>
          <p className="font-mono text-xs font-bold uppercase tracking-widest text-zinc-500">Records force de doigts (poutre)</p>
          <p className="mt-1 font-mono text-xs text-emerald-300">
            {Object.entries(fBest)
              .map(([h, kg]) => `${HOLD_LABELS[h] ?? h} : ${kg > 0 ? `+${kg} kg` : 'poids du corps'}`)
              .join(' · ')}
          </p>
          <div className="mt-2 space-y-1">
            {data.finger.slice().sort((a, b) => b.createdAt - a.createdAt).slice(0, 5).map((f) => (
              <p key={f.id} className="font-mono text-xs text-zinc-400">
                {f.date} (S{f.week}) · {f.sets}×{f.work}s en {f.hold} · {f.kg > 0 ? `+${f.kg} kg` : 'PDC'}
              </p>
            ))}
          </div>
        </Card>
      )}

      <Card>
        <div className="flex items-center justify-between">
          <p className="font-mono text-xs font-bold uppercase tracking-widest text-zinc-500">Readiness</p>
          <Aide text="Test du dimanche : deadhang + tractions + ressenti. Compare-le à la moyenne des 4 précédents ; une baisse >20% allège l'intensité de la semaine suivante." />
          <Btn className="min-h-8 px-2 py-1 text-xs" onClick={() => setReadinessOpen(true)}>Nouveau test</Btn>
        </div>
        {ra.last ? (
          <p className="mt-2 font-mono text-xs text-zinc-300">
            {format(ra.last.createdAt, 'd MMM', { locale: fr })} : {ra.last.deadhangS}s deadhang ({ra.last.holdLabel}), {ra.last.tractions} tractions, ressenti {ra.last.ressenti}/10.
            {ra.enoughTests && (ra.drop ? <span className="font-bold text-amber-300"> Baisse ≥20% → prochaines séances allégées.</span> : <span className="font-bold text-emerald-300"> Stable.</span>)}
          </p>
        ) : (
          <p className="mt-2 font-mono text-xs text-zinc-500">Aucun test enregistré.</p>
        )}
      </Card>

      <Card className="border-red-900/60 bg-red-950/15">
        <p className="font-mono text-xs font-bold uppercase tracking-widest text-red-300">Santé des doigts</p>
        <p className="mt-1 font-mono text-xs leading-relaxed text-zinc-300">
          <b className="text-red-300">Stop immédiat</b> si douleur vive dans un doigt (poulie/tendon).{' '}
          <b className="text-amber-300">1 semaine de repos</b> si douleur articulaire persistante.{' '}
          <b className="text-emerald-300">Normal</b> : raideur matinale qui disparaît en 10 min. Mieux vaut 2 semaines de repos que 6 mois d'arrêt.
        </p>
      </Card>

      <Sheet open={openDay !== null} onClose={() => setOpenDay(null)} title={openDay ? format(openDay, 'EEEE d MMM', { locale: fr }) : ''}>
        {openDay && <Seance data={data} now={openDay} />}
      </Sheet>

      <ReadinessSheet open={readinessOpen} onClose={() => setReadinessOpen(false)} profile={data.profile} existing={data.readiness} />
      <BilanSheet open={bilanOpen} onClose={() => setBilanOpen(false)} bilans={data.bilans} />
    </div>
  );
}

function maxNiveau(ns: Niveau[]): Niveau {
  const order: Niveau[] = ['5+', '6a', '6b', '6b+', '6c', '7a'];
  return ns.reduce((best, n) => (order.indexOf(n) > order.indexOf(best) ? n : best), order[0]);
}
