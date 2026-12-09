# Génération du contenu quotidien — la « règle du jeu »

Ce dossier décrit **comment est fabriquée l'édition du jour** que l'app télécharge.
Chaque matin, une tâche Claude produit deux fichiers, déposés à l'URL de contenu
(`config.contentUrl` côté app) :

- **`edition.json`** — le contenu affiché par l'app (voir `example-edition.json` pour le
  gabarit exact ; le format est défini par le type `Edition` dans `src/content/types.ts`).
- **`recent-words.json`** — la **mémoire des mots du jour** récents (~30 j), pour ne pas répéter un terme.
- **`recent-articles.json`** — la **mémoire des articles** publiés dans l'édition (~14 j),
  pour ne pas republier les mêmes actus d'un jour à l'autre. Mise à jour par
  `remember-articles.mjs` (voir « Mémoire des articles » plus bas).

> Tant que l'automatisation n'est pas branchée, ces fichiers se remplacent à la main.
> La tâche du matin, elle, suit la procédure ci-dessous à la lettre.

---

## La ligne éditoriale — veille MedTech européenne

Vantage Chronicle suit **l'écosystème MedTech européen** dans son ensemble : dispositifs
médicaux, implants, robotique chirurgicale, neurotech, diagnostic & imagerie, logiciels
dispositifs médicaux / IA médicale, biomatériaux, santé numérique. **La finance est un bras
parmi d'autres** : l'édition raconte d'abord ce qui **avance**. Chaque brève est rangée dans
une des **quatre rubriques** (`pillar`, voir `src/content/pillars.ts` du dépôt `vantage`), affichées dans cet
ordre dans le Journal :

| `pillar` | Rubrique | Exemples |
| --- | --- | --- |
| `innovation` | Tech & clinique | première mondiale, premier patient implanté, résultats d'essai, publication, brevet clé, partenariat industriel/hospitalier |
| `marche` | Réglementaire & marché | marquage CE / MDR / IVDR, FDA (510(k), De Novo, Breakthrough), remboursement (HAS, PECAN, DiGA, NICE), déploiement hospitalier, dirigeant clé |
| `naissances` | Nouvelles pousses | création, spin-off de labo, lauréat i-Lab / EIC, entrée en incubateur |
| `financement` | Financement | levées, M&A, IPO |

Sans `pillar`, l'app déduit la rubrique du `signalType` (et range en `financement` une
brève qui n'a ni l'un ni l'autre, comme les anciennes éditions).

- **Équilibre** : au plus ~1/3 des brèves en `financement` ; au moins 3 rubriques couvertes.
- **La une** (`lead`) privilégie une avancée tech/clinique/réglementaire ou une naissance.
- **L'avancée du jour** (`milestone`) décrypte l'étape franchie la plus parlante
  (`milestone` = libellé court du badge, `summary` = le fait, `why` = pourquoi ça compte).
- **Le deal du jour** (`deal`) est **optionnel** : on l'omet un jour calme côté argent.
- **Ticker** : genres mélangés — `tech` (◆), `reg` (✓), `new` (✦), `lev` (↑), `mna` (⇄) ;
  `amount` porte la valeur courte (« 1er patient », « CE », « Spin-off », « €24M »).
- **Périmètre** : le médicament pur (biotech/pharma) est hors champ, sauf
  combinaison dispositif-médicament ou diagnostic compagnon. **Europe d'abord** ; hors
  Europe (`brefsIntl`, 1 à 3) seulement pour ce qui pèse sur la MedTech européenne.

---

## Le « Mot du jour » — critères de choix

Le mot du jour doit être **un terme MedTech que Pierre peut réellement croiser** en
suivant l'écosystème (annonce de startup, essai clinique, décision réglementaire, pitch,
mémo d'investissement). Règles, dans l'ordre :

1. **Domaine** — MedTech (et santé numérique) : un terme **technologique, clinique,
   réglementaire ou d'accès au marché** propre aux dispositifs médicaux. Pas de jargon
   VC généraliste (le « term sheet » ou la « dilution » ne comptent pas ici), et pas de
   modalité purement médicamenteuse.
2. **Pertinence** — privilégier ce qui aide à **comprendre une avancée ou la trajectoire
   d'une startup MedTech** : une technologie en vogue, un concept clinique, une étape
   réglementaire structurante, un mécanisme d'accès au marché.
3. **Bon niveau** — ni trop basique (déjà connu de tous, ex. « vaccin »), ni trop pointu
   ou anecdotique. Vise le terme « utile à maîtriser » pour un futur analyste.
4. **PAS DE RÉPÉTITION** — ne jamais choisir un terme présent dans `recent-words.json`
   (fenêtre des ~30 derniers jours). C'est la règle non négociable.
5. **Variété** — faire tourner les familles d'un jour à l'autre, ne pas enchaîner deux
   fois la même catégorie :
   - **Dispositifs & implants** — neurostimulation en boucle fermée, BCI, valve
     transcathéter (TAVI), stent résorbable, pancréas artificiel, cochléaire…
   - **Chirurgie & robotique** — robot chirurgical, navigation peropératoire, chirurgie
     guidée par l'image, jumeau numérique…
   - **Diagnostic & imagerie** — échographie de poche, IRM bas champ, biopsie liquide,
     point-of-care, imagerie augmentée par IA, IVD…
   - **Matériaux & fabrication** — impression 3D d'implants, hydrogels, électronique
     souple, biomatériaux résorbables…
   - **Réglementaire / accès au marché** — classes de dispositifs, IVDR, 510(k) / De Novo /
     PMA, Breakthrough Device, PECAN / forfait innovation, DiGA, SaMD, investigation
     clinique, évaluation clinique…

   > Ces exemples ne sont qu'une amorce, pas une liste fermée — tout terme respectant
   > les règles 1–4 convient.

---

## La procédure du matin (pas à pas)

1. **Lire `recent-words.json`** → récupérer la liste des termes déjà utilisés récemment.
2. **Choisir un nouveau terme** respectant les règles 1–5 ci-dessus, **absent** de cette
   liste.
3. **Rédiger le bloc `word`** (mêmes champs que le gabarit) :
   `term`, `full`, `fr`, `field`, `definition` (vulgarisée, une phrase claire),
   `parts` (3 briques : label + rôle), `how` (3 étapes du mécanisme),
   `why` (pourquoi c'est en vogue, angle VC), `startups` (3-4 **startups réelles et
   actuelles** qui utilisent la techno/le process du jour : `name` + `use` (une ligne : ce
   qu'elles en font) + `place` optionnel. Noms précis et vérifiés, Europe d'abord).
   **Vérification obligatoire par recherche web, à chaque édition** : chaque startup existe,
   utilise vraiment la techno, et est **encore indépendante** — si elle vient d'être rachetée
   par une pharma (Tubulis→Gilead, Mersana→Day One, Myricx→Novartis…), la remplacer par une
   autre encore indépendante. Le `use` = un fait vérifié, jamais une généralité.
4. **Générer le reste de l'édition** (`dateLong`, `ticker`, `lead`, `deal`,
   `brefsEurope`, `brefsIntl`) — **règle éditoriale permanente : noms précis** (société,
   montant, investisseur lead ; ou, pour un signal faible, LE FAIT précis : désignation
   réglementaire, phase/endpoint d'essai, partenaire, dirigeant, brevet), jamais de
   descriptions vagues.
   - **Élargissement aux signaux faibles + rééquilibrage MedTech** (décision de Pierre,
     juillet 2026) : ne pas se limiter aux levées / M&A (signaux *tardifs* — « trop tard »
     pour entrer). Capter en priorité les **signaux faibles en amont** : réglementaire
     (FDA 510(k)/PMA/De Novo, Breakthrough Device, marquage CE ; EMA orphelines/EPAR ; HAS),
     clinique (changement de statut d'essai), remboursement, brevets, publications/preprints,
     nominations de dirigeants (wires officiels), partenariats/pilotes. Le **MedTech doit être
     au moins à parité avec la biotech** sur l'édition. Détail : `docs/signals-plan.md` (dépôt
     `vantage`).
   - **Champs `signalType` + `strength`** sur `lead` et chaque brève : le **type** de signal et
     sa **force** (1–5). `signalType` ∈ `leadership_hire | regulatory_milestone |
     clinical_update | reimbursement | patent_filing | publication_preprint |
     conference_abstract | early_partnership | grant_award | company_incorporation |
     funding_round | acquisition`. Barème dans
     `DAILY_PROMPT.md`. L'app badge le type (signaux précoces en accent, funding/M&A atténués).
   - **Candidats-signaux déterministes** : le pipeline `backend/signals/` publie chaque
     matin `medtech-leads.json` (leads scorés, avec le détail des signaux qui ont déclenché
     le score, et un drapeau `isNew` par signal). C'est une **source d'amorçage** pour les
     brèves : y piocher les signaux `isNew` de priorité haute/moyenne, puis les vérifier et
     les rédiger normalement (noms précis, fenêtre 24–72 h). Ne jamais recopier un lead tel
     quel — c'est un candidat, pas une brève.
   - **Champ `stage`** (optionnel) sur `lead` et chaque brève : le round de l'opération
     (`"Pre-seed"`, `"Seed"`, `"Series A"`, `"Series B"`, `"Series C"`, `"Growth"`,
     `"IPO"`…). L'app **mémorise** ce stade par société et l'affiche sur la carte Favoris.
     Ainsi le stade reste **dynamique et exact** (mis à jour à chaque nouvelle levée),
     plutôt que gravé en dur. À remplir dès que le round est connu.
   - **Focus France** (décision de Pierre, décembre 2026) : champ `country` (code ISO) sur
     chaque brève ; les brèves `"FR"` de `brefsEurope` forment la section « France » en tête du
     Journal (repli sur `place` pour les anciennes éditions). **Renforcé le 9 décembre 2026** :
     gros focus France, un peu du reste de l'Europe. Viser 6-7 brèves françaises et 3-4 du
     reste de l'Europe, une société française par défaut pour la une, l'avancée et le deal, et
     au moins 4 entrées françaises sur 6 au ticker, dans chaque thème (MedTech, biotech, santé
     numérique), sans remplissage (détail dans `DAILY_PROMPT.md`).
   - **Volume de brèves** (décision de Pierre, juillet 2026 — **remplace** le quota 5/3
     précédent) : **JUSQU'À 3 dans `brefsEurope` et JUSQU'À 3 dans `brefsIntl`** — un
     **maximum, pas un minimum**. QUALITÉ > QUANTITÉ : mieux vaut 1–2 signaux forts que 3
     tièdes ; le plafond de 3 n'a pas à être atteint. **Fenêtre de fraîcheur non négociable :
     24–72h.** Jamais de remplissage — **interdiction absolue d'élargir la fenêtre temporelle
     pour combler un manque** (pas de vieux deals de plusieurs semaines/mois pour faire du
     nombre).
     Avant de conclure qu'il manque d'actu : **creuser beaucoup plus large et beaucoup
     plus fort**. Il y a presque toujours assez d'actualité fraîche healthtech VC dans
     le monde — le problème vient d'une recherche trop étroite, pas d'un manque de
     news. Multiplier les sources et les angles de recherche : au minimum EU-Startups,
     Sifted, Tech.eu, MedCity News, MobiHealthNews, MedTech Dive, Fierce Biotech/
     Fierce Healthcare, BioPharma Dive, Labiotech, BeBeez, HTWorld, Endpoints News,
     StatNews, ainsi que la presse française spécialisée (Maddyness, French Tech
     Journal, La Tribune, Les Echos). Interroger chaque source pour la date du jour et
     la veille, pas seulement des requêtes génériques par mois. **Sources en anglais
     et en français toutes les deux acceptées sans restriction** (Pierre lit les
     deux) — ne pas se limiter à la presse francophone ni exclure les sources
     anglophones, la priorité reste la fraîcheur et la pertinence du deal, pas la
     langue de l'article.
     Si, malgré une recherche réellement approfondie sur toutes ces sources, le quota
     n'est vraiment pas atteignable un jour donné avec des news fraîches, **publier
     moins d'items plutôt que de tricher sur la fraîcheur** — et le signaler dans le
     commit.
5. **Écrire les fichiers + mémoires** :
   - `edition.json` (l'édition du jour) ;
   - `recent-words.json` **mis à jour** : ajouter `{ "term", "full", "date" }` (date du
     jour au format `AAAA-MM-JJ`) **en tête** de `recent`, puis **tronquer aux ~30 plus
     récents** ;
   - `recent-articles.json` **mis à jour** de façon déterministe : lancer
     `node remember-articles.mjs edition.json` (ajoute les articles du jour, dédoublonne
     par URL, élague > 14 j). Ne pas l'éditer à la main.
   - `words.json` (le **glossaire**) **mis à jour** de façon déterministe : lancer
     `node remember-word.mjs edition.json` (ajoute le `word` complet du jour, dédup par
     terme, le plus récent gagne, **aucune rétention**). Ne pas l'éditer à la main. C'est le
     fichier que l'app affiche dans l'écran Glossaire — distinct de `recent-words.json`.

   > **Anti-répétition (impératif) :** avant de choisir (étape 2-4), lire aussi
   > `recent-articles.json` et **exclure tout article dont l'`url` y figure**, et **ne pas
   > re-couvrir une affaire déjà publiée dans les 14 derniers jours** sauf développement
   > réellement nouveau. Chaque édition doit être neuve par rapport aux 14 jours passés.

---

## Publication (git)

Décision permanente de Pierre (8 juillet 2026) : **automatiser complètement**. Chaque
exécution de la tâche du matin doit :

1. Commiter `edition.json`, `recent-words.json`, `recent-articles.json`, `words.json` **et
   `access.json`** (voir « Le code d'accès quotidien » ci-dessous) avec un message clair
   (ex. « Edition du [date] »).
2. **Pousser directement sur `main`** — pas de branche intermédiaire, pas de pull
   request, pas de validation manuelle à attendre. Ce dépôt n'a ni CI ni collaborateurs ;
   le risque est faible et la volonté explicite de Pierre est de ne plus avoir à cliquer
   « merge » chaque jour.

Cette règle s'applique quelle que soit la session qui exécute la tâche (nouvelle session
ou session reprise), tant qu'elle n'est pas explicitement révoquée par Pierre.

---

## Le code d'accès quotidien — `access.json`

L'onglet Favoris a deux paliers : *restreint* (**1** startup) et *étendu* (**6**). Le
palier étendu se débloque avec le **code du jour**, que Pierre distribue à la demande
(LinkedIn). Chaque matin, la tâche produit **aussi** `access.json`, à côté de `edition.json`.

**On ne publie que le hash salé, jamais le code en clair.** C'est de la friction (rotation
quotidienne), pas de la sécurité forte. L'app vérifie le code **hors-ligne** contre ce hash.

Procédure (en plus des fichiers d'édition) — **le hash est calculé par un script
déterministe, jamais à la main** :

1. **Choisir la passphrase du jour** — lisible, NOUVELLE chaque jour : 2-3 mots ASCII
   minuscules + un nombre, tirets, sans caractères ambigus (pas de `o/0`, `l/1/I`), ex.
   `quorum-heron-73`.
2. **Lancer le script** (il génère le sel, calcule le hash avec la canonicalisation exacte
   de l'app, et écrit `access.json`) :
   ```bash
   node gen-access.mjs "<passphrase-du-jour>"
   ```
   Il **affiche le code en clair sur stdout** et écrit `access.json` avec **le hash salé
   uniquement** (jamais le clair — `access.json` est servi publiquement via GitHub Pages).
3. **Committer `access.json`** avec les fichiers d'édition (`git add … access.json`).
4. **Transmettre le code en clair à Pierre hors dépôt** : reprends-le dans le résumé de fin
   de run. Ne l'écris **jamais** dans un fichier ni un commit.

> Le palier étendu = **6** favoris. Ce cap doit rester en phase avec `EXTENDED_LIMIT` (app)
> et les règles Firestore (`size() <= 6`). Contrat complet : `docs/perso-favoris.md`.

---

## Mémoire des articles — `recent-articles.json` (fenêtre 14 j)

Symétrique de `recent-words.json`, mais pour les **articles** : elle empêche l'édition de
republier les mêmes actus d'un jour à l'autre (surtout les jours creux).

```jsonc
{
  "articles": [
    { "date": "2026-07-11", "company": "Owkin",
      "title": "Owkin lève 30 M€ menée par Fidelity",
      "url": "https://…" }
    // une entrée par article de l'édition qui porte une URL
  ]
}
```

- **Contenu** : les articles de la une, du deal du jour et des brèves (Europe + International).
  Le ticker et les `word.startups` n'ont pas d'URL → non mémorisés.
- **Lecture (par la génération)** : exclure tout candidat dont l'`url` est déjà là, et ne pas
  re-couvrir une affaire présente dans les 14 derniers jours (sauf vrai nouveau développement).
- **Écriture (déterministe)** : `node remember-articles.mjs edition.json` ajoute les articles du
  jour, **dédoublonne par URL** et **élague au-delà de 14 jours**. Ne jamais éditer le fichier à
  la main (comme `access.json` / `gen-access.mjs`).
- **Rétention 14 j** : au-delà, une affaire peut légitimement revenir si elle refait l'actu.

---

## Glossaire — `words.json` (sans rétention, grossit indéfiniment)

Le **lexique** que l'app affiche dans l'écran Glossaire : chaque « mot du jour » passé avec
son **explication complète** (hero, anatomie, mécanisme, angle VC, startups). À ne pas
confondre avec `recent-words.json`, qui ne garde que `term/full/date` sur 30 j pour éviter de
répéter un terme.

```jsonc
{
  "generatedAt": "2026-07-11",
  "words": [
    { "term": "ADC", "full": "…", "fr": "…", "field": "…", "definition": "…",
      "parts": [...], "how": [...], "why": "…", "startups": [...],
      "date": "2026-07-11", "dateLong": "11 juil. 2026" }
    // le word complet de l'édition + sa date ; le plus récent en tête
  ]
}
```

- **Contenu** : le `word` complet de chaque édition, enrichi de `date` (AAAA-MM-JJ) et
  `dateLong` (libellé FR). Newest-first.
- **Écriture (déterministe)** : `node remember-word.mjs edition.json` ajoute le mot du jour,
  **dédoublonne par terme** (le plus récent gagne), **sans aucune rétention**. Ne jamais éditer
  le fichier à la main.
- **Lecture** : par l'app (`config.wordsUrl`), pas par la génération. Servi publiquement via
  GitHub Pages, comme `edition.json`.

---

## Pourquoi une mémoire séparée ?

L'app n'a pas besoin de connaître l'historique des mots ni des articles (elle n'affiche que
le jour). C'est **la génération** qui en a besoin, pour ne pas se répéter. On garde donc ces
mémoires dans leurs propres fichiers, à côté de `edition.json`, plutôt que de les mêler au
contenu affiché.
