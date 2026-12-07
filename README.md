# Coach Voie — PWA grimpeur 6a → 7a

Coach préventif et adaptatif pour un grimpeur **6a-6b en tête, 6c en travail, objectif 7a en tête**. Planning validé : **2 séances de salle (mardi voie max, jeudi volume) + 3 séances maison (lundi blocage allégé, vendredi doigts et 1RM, dimanche endurance des doigts)**, renforcement le samedi, repos complet le mercredi.

- **Au club** : mur 36 relais (dalles, dévers, toits, dièdres, arêtes), max 5-6 voies/séance, **max 2× 6c**.
- **À la maison** : poutre verticale et anneaux (dips du lundi), pas de campus board.

## Démarrage

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # 47 tests unitaires (logique métier)
npm run build    # build PWA offline-first → dist/
```

## Lancer / installer

- Sur téléphone : ouvrir l'URL (dev ou Pages) → « Ajouter à l'écran d'accueil » → mode standalone, offline après première visite.
- Données 100% locales (IndexedDB), export JSON depuis l'onglet Stats. Onglet **Réglages** : poids de corps, lests et ratios `(PDC + lest) / PDC`, et « Tout effacer » pour repartir de S1 (confirmation ; pense à exporter avant).

## Déployer sur GitHub Pages

Le workflow `.github/workflows/pages.yml` est déjà présent. Dans **Settings → Pages → Source : GitHub Actions**.
À chaque push sur `main` : tests + build (base `/esca-2.0/` automatique) + déploiement.
URL finale : `https://bouls631.github.io/esca-2.0/`.

## Architecture

```
src/
  main.tsx               Amorçage React
  App.tsx                Tabs (Aujourd'hui / Séance / Stats) + données live Dexie
  db.ts                  Schéma Dexie + export JSON
  styles.css             Tailwind v4 + thème sombre terminal
  components/
    ui.tsx               Btn/Card/Chip/Tag/Bar/TimerCard (gros boutons, thumb zone)
    Aide.tsx             Aide contextuelle repliable (? aide) sur tous les écrans
    Sheet.tsx            Feuilles modales basses (une main)
  lib/
    types.ts             Types métier + libellés FR
    cycles.ts            Rotation anti-spécialisation (4 semaines ISO)
    surmenage.ts         Détecteur de surmenage 14 jours glissants
    readiness.ts         Test hebdo + facteur −20% + porte 7a
    bilan.ts             Bilan initial (8 tests) → facteur limitant + prescription
    generator.ts         Générateur de séances adaptatif (mardi/jeudi/maison/repos)
    analyse-causes.ts    Analyse des chutes → jauges + prescriptions (blocage du lundi)
    timer.ts             Timer de récupération (vibration + bip, survit aux onglets)
    useSwipe.ts          Swipe droite=Fait, gauche=Reporté, bas=Modifié
  screens/
    Aujourdhui.tsx       selon le jour : check-in (mar/jeu) / blocage J2 (lun) / repos (mer) / doigts J1 (ven) / renforcement (sam) / readiness + J3 (dim) / porte 7a
    Seance.tsx           check-in 30 s + plan swipeable + journal de voie + timer
    CheckIn.tsx          check-in quadruple (lieu/énergie/douleurs/ressenti/intention)
    JournalVoie.tsx      niveau + point de chute + cause (20 s)
    ReadinessSheet.tsx   deadhang poutre + tractions + ressenti (dimanche, 5 min)
    BilanSheet.tsx       8 tests initiaux → facteur limitant (avant le programme)
    Stats.tsx            calendrier 14 j, jauges, porte 7a, historique, export JSON
tests/lib.test.ts        47 tests : surmenage, readiness, 7a, générateur, analyse, ratio de charge, progression 3"/3"
```

### Schéma Dexie (v3)

| Table      | Index          | Contenu |
|----------- | -------------- | ------- |
| `profile`  | `id`           | prise de référence du deadhang, objectifs, niveau, cycle, poids de corps et lests |
| `checkins` | `++id, date`   | lieu, énergie 1-4, douleurs, ressenti dernière séance, intention, **override** |
| `seances`  | `++id, date`   | type, note d'adaptation, blocs (avec état fait/reporté) |
| `voies`    | `++id, date, seanceId` | niveau, profil, chute, cause, n° d'essai |
| `readiness`| `++id, date`   | deadhang s (prise), tractions, ressenti 1-10 |
| `finger`   | `++id, date`   | séances poutre (prise, kg, séries, semaine) |
| `bilans`   | `++id, date`   | 8 scores du bilan initial + facteur limitant |

## Logique métier

### Détecteur de surmenage (14 jours glissants) — par priorité
1. **Douleurs récurrentes** (3 derniers check-ins ≠ aucune) → **séance bloquée**.
2. **Récupération entre voies +5 min** (médianes des 2 dernières séances d'intensité) → **repos forcé**.
3. **Énergie épuisée + séance < 48 h** → **repos actif** (mobilité 20 min).
   Override « J'assume le risque » : tout est possible, la décision est tracée (check-in `override`).

### Bilan initial (tests avant programme)
8 mesures (flash par profil, charge doigts 5 s/20 mm, répétitions doigts, 1RM traction lesté, gainage, 4×4, douleur mobilité, sommeil) → chaque axe ramené sur 100 → **facteur limitant** = le plus faible, départagé dans l'ordre doigts > technique > endurance > bras > mobilité > récup. Le gainage est affiché mais non pondéré. Le facteur est injecté dans le générateur (`GenCtx.limite`) : un bloc « Priorité … » est ajouté aux séances de club, sauf si le facteur est les doigts (travaillés vendredi et dimanche). **Sans bilan, le plan reste inchangé.** Le bilan est rejouable à chaque décharge.

### Readiness (dimanche)
deadhang (prise choisie) + tractions + ressenti /10. **Baisse > 20 % vs moyenne des 4 précédentes → intensité −20 %** (1 essai chrono sur le 6c au lieu de 2, plus de volume facile).

### Porte 7a
3 tops 6c **le mardi** en 4 semaines + readiness stable + aucun blocage → le mardi passe en **projet 7a (3 essais, repos 20 min)**.

### Rotation anti-spécialisation (semaines ISO)
S1 dévers/dalle · S2 toit/libre · S3 dièdre/dévers · S4 libre ou récupération.

### Journal de chute → analyse (fenêtre 14 jours)
- 3× « Fin » → déficit endurance → jeudi +1 voie d'enchaînement.
- 2× « Milieu » sur dévers/toit → déficit lock-off → blocage 1 bras et front lever le lundi.
- 2× cause « Mental » → respiration 4-7-8 + visualisation avant chaque séance.

### Planning hebdomadaire validé
- **Lundi — J2 allégé** — blocage 2 bras 90° (10 s, lest progressif comme le 3"/3"), front lever 1/4 et dips aux anneaux (3 reps), sans fingerboard : on arrive frais à la voie max de mardi.
- **Mardi — voie max** — séance d'intensité, profils tournants, priorité au profil faible.
- **Mercredi — repos complet** — pas de salle, pas de musculation, pas de doigts. Marche tranquille 20 min et sommeil.
- **Jeudi — volume** — enchaînement de voies, chute → voie suivante, pas de nouvel essai.
- **Vendredi — J1 doigts et 1RM** — chrono poutre (plan Rocklands 8 semaines : 7 s/3 s S1-3, récup S4, max 10 s S5-7, test S8), plus 3 doigts tendus (0 kg), traction lestée 1RM à +25 kg et 5"On/5"Off (5 → 8 reps). Le lest est noté et suivi par prise.
- **Samedi — renforcement** — fentes bulgares, pompes, gainage latéral, Y-T-W, poignets, sans anneaux. Séries 2 à 4 selon le niveau, une de moins en décharge (S4/S8/S12).
- **Dimanche — readiness + J3** — test hebdo 5 min, puis endurance des doigts : cluster (10 → 20 reps), 7"On/3"Off, 3"On/3"Off sur 20 mm, 3 min de repos entre séries et entre exercices. Le leste du 3"/3" est calculé à partir de ta charge max 5 s sur 20 mm (PDC réglage + test 2 du bilan) : `0,9 × (PDC + max doigts) − PDC`. Boutons ✓ Réussi / ✗ Raté : **+2,5 kg après 2 dimanches réussis d'affilée** (règle 2-for-2, ACSM 2-10 %), **−2,5 kg au premier échec** ; paliers 1-3 % recommandés pour les tendons (Lattice).

Charges de référence du programme escalade externe (non collectées par l'app) : suspension 20 mm +10 kg, 3 doigts tendus 0 kg, traction 1RM +25 kg. Le +13,5 kg du 3"/3" venait de l'exemple du tableur (PDC 90 kg + 1RM traction 25 kg → 0,9 × 115 − 90) ; l'app le recalcule désormais depuis tes doigts, pas depuis ta 1RM traction. La suspension et la 1RM sont mesurées dans le bilan (tests 2 et 4) ; à re-tester toutes les 4 à 6 semaines.

## Scénarios concrets

### 1) Semaine type
- **Mardi** (semaine 1 = dévers) — check-in : ok, ok, aucune, moyen → plan : 2 voies 5+/6a fluides → 2× 6c dévers (2 essais chacun, repos 15 min) → 6b+ technique → retour au calme. Journal : 6c #1 `Top ✓`, 6c #2 `Milieu — souffle`, 6b+ `Top ✓`.
- **Jeudi** — mardi était intense : 6a échauffement → 7 voies 6a/6b dalle (repos 8-12 min, timer) → pas de 6c. Journal noté voie par voie.

### 2) Semaine avec alerte surmenage
- **Mardi -1** : 6c → `Fin — souffle`. **Mardi J** : check-in ok → 6c → `Milieu — force`.
- Si en plus les douleurs « doigts » apparaissent sur 3 relevés consécutifs (check-in ou test readiness) → **séance bloquée** ; un relevé sans douleur (test readiness compris) lève le blocage : l'app propose « Repos forcé » ou « J'assume le risque » (décision notée, marqueur ⚠ dans l'historique).

### 3) Semaine avec adaptation (readiness bas)
- **Dimanche** : deadhang 76s vs moyenne 100s (−24 %) → le test est invalidé (>20 %).
- **Mardi** : check-in pleine forme → plan allégé « intensité −20 % » : 2 voies 5+/6a → **1 essai chrono 6c** (pas de 2e essai si échec franc) → 5 voies 6b lecture → retour au calme. La porte 7a reste fermée jusqu'à un readiness stable.

## Choix techniques

- React 19 + Vite 7 + TypeScript strict, Tailwind v4 (thème sombre « terminal », mono système → zéro webfont hors ligne).
- **Composants UI maison type shadcn** (Btn/Card/Chip/Sheet) plutôt que shadcn/CLI : même apparence/emptabilité, zéro dépendance radix.
- Dexie.js + dexie-react-hooks (`useLiveQuery`) : réactive, offline-first, `vite-plugin-pwa` (autoUpdate, precache complet).
- Algorithme métier 100 % pur + testé (`npm test`) — pas de logique cachée dans les composants.
