# AGENTS.md

Coach Voie : PWA française (React 19 + Vite 7 + TypeScript strict + Dexie), coach préventif pour un grimpeur 6a → 7a. Données 100 % locales (IndexedDB), pas de backend.

## Commandes

- `npm install`, `npm run dev` (localhost:5173)
- `npm test` = `vitest run`. Un seul fichier de tests : `tests/lib.test.ts`. Filtrer : `npx vitest run -t "nom du test"`.
- `npm run build` = `tsc --noEmit && vite build`. C'est le seul typecheck du repo.
- Avant de pousser : lancer `npm test` puis `npm run build`. Le CI (`.github/workflows/pages.yml`) lance `npx vitest run` puis `npx vite build` sans `tsc`, donc un type cassé peut passer le CI.
- `npm run fetch-routes` réécrit `src/data/routes.json` et `public/routes.json` depuis l'API Oblyk (réseau requis). Ne pas éditer ces fichiers à la main.
- `npm run icons` régénère `public/icons/*.png`.

## Déploiement

- Chaque push sur `main` déploie GitHub Pages (URL `https://bouls631.github.io/esca-2.0/`). Le repo est poussé directement sur `main` ; ne pas garder de travail non poussé.
- Settings → Pages → Source doit rester **GitHub Actions**. En mode « Deploy from a branch », Pages sert le `index.html` source (page blanche).
- `vite.config.ts` met `base = '/esca-2.0/'` seulement si `GITHUB_ACTIONS` est défini ; en local la base est `/`. Ne pas la figer en dur.
- Après déploiement, `/esca-2.0/manifest.webmanifest` et `/esca-2.0/assets/index-*.js` doivent répondre 200.
- Windows : `git push` écrit sur stderr, PowerShell affiche alors `NativeCommandError` alors que le push a réussi. Vérifier la ligne `main -> main`, pas le code de sortie.

## Architecture

- `src/lib/` : logique métier pure, testée. Les composants ne doivent pas contenir d'algorithme.
  - `generator.ts` : génère la séance du jour à partir d'un `GenCtx` (mardi intensité, jeudi volume, maison, repos forcé). `GenCtx.day` choisit le plan : 0 dimanche J3, 1 lundi blocage, 3 mercredi repos complet, 5 vendredi doigts et 1RM, 6 samedi renforcement ; le fallback maison reste pour les check-ins hors planning.
  - `surmenage.ts`, `readiness.ts`, `analyse-causes.ts`, `cycles.ts`, `plan.ts`, `routes.ts`, `bilan.ts`.
- `src/components/Aide.tsx` : aide contextuelle repliable (`? aide`) utilisée sur tous les écrans.
- `src/screens/` : écrans. `CheckIn.tsx` assemble le `GenCtx` et écrit checkin + séance. `BilanSheet.tsx` : 8 tests initiaux → facteur limitant. `Reglages.tsx` : objectifs, poids/lests + ratios `(PDC + lest) / PDC`, remise à zéro avec confirmation.
- `src/App.tsx` : charge toutes les tables via `useLiveQuery`, et définit `AppData` (importé en `import type` par les écrans).
- `src/db.ts` : schéma Dexie (v1, v2, v3 — table `bilans`), types d'entités, export/import JSON, `resetAll()` (efface les données et relance le cycle à S1).
- `src/lib/types.ts` : unions et libellés FR. Les libellés affichés viennent d'ici.

## Deux échelles de cotation (ne pas les confondre)

- `Niveau` (`types.ts`) : `'5+' | '6a' | '6b' | '6b+' | '6c' | '7a'`, utilisé par les blocs, les voies loggées et l'UI. Tout ce qui est sous 6a est `'5+'` (`cotationToNiveau` dans `routes.ts`).
- `PLAN_GRADES` (`plan.ts`) : `'4a'…'8a'`, utilisé par le curseur `profile.level` (1..9, 5 = 6c) et les cibles de volume.
- `Objectif` (`types.ts`) : `'6a' | '6b' | '6c' | '7a'`, stocké dans `profile.objectif` (défaut 6c). La fonction `grade(obj, d)` de `generator.ts` calcule les cotations à `d` crans de l'objectif. L'échauffement est à −3 crans (6c → 5c), le projet à 0, la technique à −1.
- Le curseur de niveau et l'objectif sont indépendants. Le curseur pilote doigts et renforcement.
- Règles encore figées sur le 6c : porte 7a (tops 6c le mardi), `lastMardiIntense`. Elles ne suivent pas `objectif`.

## Règles métier (ne pas bifurquer sans demande)

- Calendrier fixe : mardi = intensité, jeudi = volume. Hors calendrier, le check-in force le type.
- Surmenage (14 j glissants) : douleurs sur les 3 derniers relevés (check-in ou test readiness) avec douleur → bloqué (`pains3`) ; un relevé sans douleur coupe la série ; récupération entre voies en hausse (`restDelta`) → bloqué ; énergie 1 et séance < 48 h → repos actif (`epuise48`). Source : `surmenage.ts`.
- « J'assume le risque » est toujours possible, mais le check-in garde `override: true` et Stats l'affiche avec ⚠.
- Readiness : baisse > 20 % vs moyenne des 4 tests précédents → intensité −20 %.
- Bilan initial (table `bilans`, db v3) : 8 scores → facteur limitant = axe le plus faible, départagé doigts > technique > endurance > bras > mobilité > récup (`bilan.ts`). Stocké à l'enregistrement, injecté dans `GenCtx.limite` par `CheckIn.tsx` ; le générateur ajoute alors un bloc « Priorité … » **uniquement en club**, sauf si le facteur est « doigts » (jamais en séance de grimpe : les doigts se font vendredi et dimanche). Sans bilan (`limite: null`), le plan est identique — ne pas casser les tests qui vérifient les blocs exacts. Le bilan est rejouable à chaque décharge.
- Porte 7a : 3 tops 6c le mardi en 4 semaines + readiness stable + pas de blocage.
- Mardi intense (essais 6c/7a loggés) → jeudi limité à 7 voies, sans 6c.
- Pratique voie/bloc (check-in, club uniquement) : `Checkin.pratique` (défaut voie). Bloc = couleurs `COULEURS_BLOC` (jaune → rose), objectif `profile.objectifBloc` (défaut rouge), bornées au jaune/rose, sans `niveau` (donc pas de journal voie).
- Planning validé (après bilan et voie max mardi / volume jeudi) : lundi J2 allégé (blocage, front lever, dips), mercredi repos complet, vendredi J1 doigts et 1RM, samedi renforcement, dimanche J3 endurance des doigts. Le fingerboard n'est plus le lundi : il est au vendredi, à trois jours de la voie max, pour ne pas charger les doigts deux jours de suite.
- Poutre : plan 8 semaines inspiré de Rocklands (répétitions 7 s/3 s S1-3, récup S4, suspensions max 10 s S5-7, test 10 s S8) mappé sur les 12 semaines du cycle dans `fingerSpec`. Le vendredi, le lest utilisé est noté (`db.finger`) ; le dimanche, `enduranceDoigtsSpec` enchaîne cluster, 7"/3" et 3"/3" avec 3 min de repos entre séries et entre exercices (protocoles 7/3 courants : 2-3 min entre positions, ~3 min entre séries). Le leste du 3"/3" (20 mm) vient de la charge max 5 s sur 20 mm (`profile.lestDoigts` ou bilan test 2), jamais de la 1RM traction : `0,9 × (PDC + max doigts) − PDC`. Progression `onoff3Next` : +2,5 kg après 2 dimanches réussis d'affilée, −2,5 kg au premier échec, un seul résultat par date (`profile.onoff3LastDate`). Blocage 2 bras 90° (lundi) : même règle, avec `profile.lestBlocage`, `blocageSerie`, `blocageLastDate`.
- `restDelta` ignore les séances d'intensité avec moins de 3 voies (`surmenage.ts`, « il faut ≥2 intervalles »).

## Pièges TypeScript / React

- `verbatimModuleSyntax` : imports de types en `import type`.
- `dexie-react-hooks` 1.1.7 : écrire `useLiveQuery<AppData, null>(querier, [], null)`, sinon le type ne se réduit pas.
- JSX : ne jamais écrire `>20%` en texte brut (TS1382). Utiliser `≥20%` ou `{'>'}`.
- `noUnusedLocals` et `noUnusedParameters` sont actifs : les imports inutilisés cassent le build.
- Dexie : ajouter un champ optionnel (ex. `profile.objectif`) ne demande pas de migration. Un nouveau champ indexé demande une nouvelle `db.version(n)`.
- Tests : les fixtures de `voie(...)` doivent recevoir un vrai `seanceId` (un `undefined` explicite prend la valeur par défaut).

## Décisions déjà refusées (ne pas re-proposer)

- Notifications locales, mode bêta qui change mardi/jeudi, catalogue complet des 36 relais (suggestions par profil seulement).

## Docs

- `README.md` : garder le nombre de tests synchro avec `npm test` (44 actuellement).
- Ce fichier et `README.md` décrivent les règles métier ; si une règle change, mettre à jour les deux.
