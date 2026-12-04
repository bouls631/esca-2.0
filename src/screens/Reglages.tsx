import { useState } from 'react';
import { db, COULEURS_BLOC, OBJECTIFS, resetAll, type CouleurBloc, type Objectif } from '../db';
import type { AppData } from '../App';
import { Btn, Card, Chip } from '../components/ui';
import { Aide } from '../components/Aide';
import { grade } from '../lib/generator';
import { cotationDuRatio, enduranceCycles, ratioLest } from '../lib/plan';

export default function Reglages({ data }: { data: AppData }) {
  const objectif: Objectif = data.profile.objectif ?? '6c';
  const objectifBloc: CouleurBloc = data.profile.objectifBloc ?? 'rouge';
  const [pdc, setPdc] = useState(String(data.profile.pdc ?? ''));
  const [lestTraction, setLestTraction] = useState(String(data.profile.lestTraction ?? 0));
  const [lestDoigts, setLestDoigts] = useState(String(data.profile.lestDoigts ?? 0));
  const [resetDone, setResetDone] = useState(false);

  async function setObjectif(o: Objectif) {
    await db.profile.put({ ...data.profile, id: 'me', objectif: o });
  }

  async function setObjectifBloc(c: CouleurBloc) {
    await db.profile.put({ ...data.profile, id: 'me', objectifBloc: c });
  }

  async function setPoids(champ: 'pdc' | 'lestTraction' | 'lestDoigts', value: string) {
    await db.profile.put({ ...data.profile, id: 'me', [champ]: Math.max(0, Number(value) || 0) });
  }

  const ratio = (lest: string) => {
    const r = ratioLest(Number(pdc) || 0, Number(lest) || 0);
    return r === null ? '—' : String(r).replace('.', ',');
  };
  const cotation = (lest: string, type: 'traction' | 'doigts') =>
    cotationDuRatio(ratioLest(Number(pdc) || 0, Number(lest) || 0), type) ?? '—';

  const champ = (key: 'pdc' | 'lestTraction' | 'lestDoigts', label: string, value: string, set: (v: string) => void) => (
    <label className="block">
      <span className="mb-1 block font-mono text-[10px] uppercase tracking-widest text-zinc-500">{label}</span>
      <input
        type="number" min={0} step={0.5} value={value}
        onChange={(e) => { set(e.target.value); void setPoids(key, e.target.value); }}
        className="w-full rounded-xl border border-zinc-700 bg-zinc-950 px-2 py-2 font-mono text-sm text-zinc-100 focus:border-emerald-400 focus:outline-none"
      />
    </label>
  );

  return (
    <div className="space-y-3">
      <Card>
        <p className="font-mono text-sm font-bold uppercase tracking-wider text-zinc-200">Objectif voie</p>
        <p className="mt-1 font-mono text-xs text-zinc-400">Ton projet : il pilote les cotations de la séance intensité (mardi).</p>
        <Aide text="Indépendant du curseur de niveau de l'onglet Aujourd'hui : l'objectif pilote les cotations du mardi, le curseur pilote les doigts et le renforcement. Défaut : 6c." />
        <div className="mt-3 grid grid-cols-4 gap-2">
          {OBJECTIFS.map((o) => (
            <Chip key={o} selected={objectif === o} onClick={() => void setObjectif(o)} className="justify-center">{o}</Chip>
          ))}
        </div>
        <p className="mt-2 font-mono text-[11px] text-zinc-500">
          Échauffement {grade(objectif, -3)} → projet {objectif} (2 essais ×2) → technique {grade(objectif, -1)}.
        </p>
      </Card>

      <Card>
        <p className="font-mono text-sm font-bold uppercase tracking-wider text-zinc-200">Objectif bloc</p>
        <p className="mt-1 font-mono text-xs text-zinc-400">Le bloc visé pilote la séance bloc.</p>
        <Aide text="Couleurs du plus facile au plus dur : jaune, orange, vert, bleu, rouge, noir, rose. Défaut : rouge." />
        <div className="mt-3 flex flex-wrap gap-2">
          {COULEURS_BLOC.map((c) => (
            <Chip key={c} selected={objectifBloc === c} onClick={() => void setObjectifBloc(c)}>{c}</Chip>
          ))}
        </div>
      </Card>

      <Card>
        <p className="font-mono text-sm font-bold uppercase tracking-wider text-zinc-200">Poids &amp; ratio</p>
        <p className="mt-1 font-mono text-xs text-zinc-400">Ratio de charge des tests : (PDC + lest) / PDC.</p>
        <Aide text={`Entre ton poids de corps, ton lest de traction 1RM (test 4 du bilan) et ta charge max 5 s sur 20 mm (test 2) : celle-ci sert de référence au 3"/3" du dimanche. Le ratio à 1 = poids du corps seul ; +25 kg à 75 kg donne 1,33. La cotation « voie ≈ » suit la table de correspondance ratio → cotation. L'endurance 7on/3off se fait à 60 % du 1RM doigts ; le nombre de cycles dépend de la cotation doigts (5c-6b 10, 6b+-7a 12, 7a+-7c 18, 7c+-8a+ 24).`} />
        <div className="mt-3 grid grid-cols-3 gap-2">
          {champ('pdc', 'PDC (kg)', pdc, setPdc)}
          {champ('lestTraction', 'Lest traction (kg)', lestTraction, setLestTraction)}
          {champ('lestDoigts', 'Lest doigts (kg)', lestDoigts, setLestDoigts)}
        </div>
        <div className="mt-3 space-y-1 border-t border-zinc-800 pt-3">
          <p className="font-mono text-xs text-zinc-300">
            Traction 1RM : ({pdc || 0} + {lestTraction || 0}) / {pdc || 0} = <b className="text-emerald-400">{ratio(lestTraction)}</b>
            {' '}→ voie <b className="text-emerald-400">≈ {cotation(lestTraction, 'traction')}</b>
          </p>
          <p className="font-mono text-xs text-zinc-300">
            Doigts 20 mm : ({pdc || 0} + {lestDoigts || 0}) / {pdc || 0} = <b className="text-emerald-400">{ratio(lestDoigts)}</b>
            {' '}→ voie <b className="text-emerald-400">≈ {cotation(lestDoigts, 'doigts')}</b>
          </p>
          <p className="font-mono text-xs text-zinc-300">
            Endurance 7on/3off à 60 % du 1RM doigts : <b className="text-emerald-400">+{Math.round(Number(lestDoigts) * 0.6 * 2) / 2} kg</b>
            {' · '}<b className="text-emerald-400">{enduranceCycles(cotationDuRatio(ratioLest(Number(pdc) || 0, Number(lestDoigts) || 0), 'doigts')) ?? '—'}</b> cycles
          </p>
        </div>
      </Card>

      <Card className="border-red-900/60 bg-red-950/15">
        <p className="font-mono text-sm font-bold uppercase tracking-wider text-red-300">Remise à zéro</p>
        <p className="mt-1 font-mono text-xs leading-relaxed text-zinc-300">
          Efface séances, voies, check-ins, tests readiness, records doigts et bilans ; le cycle repart à S1 aujourd&apos;hui. Objectifs, niveau et poids sont conservés.
        </p>
        <Btn
          variant="danger"
          className="mt-3 w-full"
          onClick={() => {
            if (!confirm('Effacer toutes les données et repartir de S1 ?')) return;
            void resetAll()
              .then(() => setResetDone(true))
              .catch((e: unknown) => alert('Remise à zéro impossible : ' + (e instanceof Error ? e.message : String(e))));
          }}
        >
          Tout effacer
        </Btn>
        {resetDone && <p className="mt-2 font-mono text-[11px] text-emerald-400">Données effacées · cycle S1.</p>}
      </Card>
    </div>
  );
}
