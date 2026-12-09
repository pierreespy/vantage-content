# Fit fonds (thèses des fonds + adéquation des startups)

Deux volets. Le calcul des scores est fait par `fit.mjs` (déterministe) : l'IA fournit des
notes qualitatives et des faits, jamais le score final.

## A. Thèses des fonds (une fois par jour, dans la routine MedTech seulement)

```bash
node remember-funds.mjs --check 6
```

Pour chaque gestionnaire listé (`NEW` ou `STALE`), recherche sur son site officiel et ses
communiqués récents :
- **tous ses véhicules qui investissent en santé** (fonds santé, équipe santé d'un fonds
  généraliste, fonds thématiques : ex. Bpifrance -> Patient Autonome, InnoBio 2, Large Venture…).
  `vehicleHint` donne des pistes, pas une liste complète.
  **Exclus** (ne les liste pas comme véhicules) : les studios / startup studios et
  incubateurs qui n'investissent que dans les sociétés qu'ils créent eux-mêmes (ex. MD Start
  chez Sofinnova), les aides et subventions (Bourse French Tech, i-Lab, prêts d'innovation
  Bpifrance…) et les programmes d'accélération sans prise de participation. Un véhicule
  doit pouvoir investir dans une startup externe qui vient le solliciter. Ne garde que des véhicules actifs
  (période d'investissement ouverte) ; un véhicule clos : `"active": false`.
- pour chaque véhicule : `stages` (parmi preseed, seed, serie-a, serie-b, serie-c, growth,
  listed), `sectors`, `themes` (la thèse en une ou deux phrases, FR) + `themesEn`, `geo`,
  `ticket`, `minEvidence` (niveau de preuve minimum où il entre, échelle ci-dessous).
- `portfolio` : les participations santé publiques du gestionnaire (noms exacts, ≤ 60).
- `sources` : pages réellement consultées.

Écris `funds-candidates.json` = `{ "theses": [ { "id": "<id de funds.json>", ... } ] }`, puis :

```bash
node remember-funds.mjs funds-candidates.json && rm funds-candidates.json
node remember-startups.mjs --refit   # recalcule les fits avec les thèses à jour
```

Si un gestionnaire n'a aucun véhicule santé confirmé, ne propose rien pour lui et signale-le
dans le récap (Pierre décidera de le retirer de `funds/funds.json`).

**`ticket` indispensable** (fit v3) : renseigne toujours la fourchette de ticket du véhicule
(ex. `"5-15 M€"`). L'app classe une startup « À suivre » quand le ticket minimum du fonds
dépasse la moitié du tour qu'elle peut lever à son stade (ex. une startup en seed, tour
≈ 2-3 M€, est trop jeune pour un fonds qui met 5 M€ minimum : c'est un ticket de Série A/B).
Un ticket suivi de `(estimation)` a été déduit (décembre 2026) de la taille du fonds, du nombre
de participations visé et du portefeuille. Garde-le tel quel au rafraîchissement, sauf si une
source publique donne la vraie fourchette : remplace-le alors (sans la mention).

**`minEvidence` réaliste** : la plupart des fonds, même seed, n'entrent en MedTech qu'avec
au moins un premier essai chez l'humain (1) ; mets 0 uniquement si le fonds affiche
explicitement investir au stade préclinique (business angels, pré-amorçage). Dans le doute,
mets 1 plutôt que 0.

**Échelle de preuve (`evidence` / `minEvidence`)** :
0 recherche / préclinique (y compris tests sur fantômes, sur banc, sur animal) · 1 premier essai chez l'humain ou pilote clinique · 2 essai pivot
ou résultats cliniques solides · 3 marquage CE / autorisation FDA · 4 commercialisé ou remboursé.

Affichage : seul **Bpifrance** montre son véhicule dans l'app (« Bpifrance · Patient
Autonome ») ; pour tous les autres gestionnaires, seul le nom s'affiche.

## B. Fit d'une startup (dans `STARTUP_PROFILES.md`)

Quand tu rédiges une fiche (`NEW`), une mise à jour (`KNOWN` avec fait nouveau) ou quand
`--check` indique `"fit":"missing"` ou `"fit":"stale"` (calculé par une ancienne version),
ajoute à la proposition :
- `evidence` (0-4, échelle ci-dessus) + sa confiance dans `confidence.evidence` ;
- `fitInputs` : pour **chaque gestionnaire de `funds/theses.json`** dont un véhicule actif
  n'est pas manifestement hors sujet (vise au moins 12 gestionnaires : l'app affiche un top
  10), un objet par véhicule pertinent. Lis le `portfolio` de chaque gestionnaire avant de noter.

```jsonc
{ "fund": "bpifrance", "vehicle": "Patient Autonome",
  "criteria": {               // 15 critères notés 0-100 ; 50 = neutre / inconnu
    "technology": 90,         // techno / modalité au cœur de la thèse du véhicule
    "indication": 80,         // aire thérapeutique visée par le véhicule
    "clinicalNeed": 70,       // besoin médical non couvert, tel que le fonds le valorise
    "businessModel": 60,      // modèle (hôpital, remboursement, SaaS, licence) cohérent
    "regulatoryPath": 70,     // voie réglementaire que le fonds sait accompagner
    "marketSize": 60,         // marché à l'échelle des multiples visés
    "aiData": 50,             // composante IA / données, si la thèse la recherche
    "impact": 80,             // mission / accès aux soins, si le fonds l'affiche
    "scalability": 60,        // passage à l'échelle, international
    "portfolioSimilarity": 70,// ressemblance avec ses participations (cite-les dans peers)
    "synergies": 60,          // complémentarité avec des participations, sans concurrence
    "coInvestors": 50,        // actionnaires actuels = co-investisseurs habituels du fonds
    "exitPath": 50,           // acquéreurs habituels des sorties du fonds
    "team": 60,               // profil fondateurs (spin-off, serial) que le fonds soutient
    "ecosystem": 70           // pôle, incubateur, CHU ou labo partenaire du fonds
  },
  "competitors": [            // participations du gestionnaire qui concurrencent la startup
    { "name": "Société Z", "overlap": "direct" },   // même produit / même indication
    { "name": "Société W", "overlap": "adjacent" }  // même indication, autre approche
  ],
  "peers": ["Société X", "Société Y"],
  "invested": false, // true si ce gestionnaire a déjà investi dans la startup (tour public
                     // sourcé) : l'app affiche « Déjà au capital »
  "why": "Thérapie numérique qui rend le patient acteur, proche de X et Y en portefeuille.",
  "whyEn": "Digital therapeutic empowering patients, close to X and Y in the portfolio." }
```

Règles : note honnêtement, sans tenir compte du stade, des preuves, du ticket, du pays ni de
la taille du fonds (le script les calcule : 10 critères objectifs, voir l'en-tête de
`fit.mjs`). `peers` et `competitors` doivent venir mot pour mot du `portfolio` du
gestionnaire (un nom absent est ignoré). **Concurrents** : cherche-les vraiment, c'est ce qui
départage les grands fonds ; chaque concurrent direct retire 12 points, adjacent 5 (plafond
30) : une techno jamais entrée au portefeuille doit l'emporter. Ne note pas
`portfolioSimilarity` haut juste parce que le portefeuille est grand : le script décote déjà
les portefeuilles de plus de 20 sociétés. Une phrase `why` factuelle, sans superlatif ; si un
concurrent est en portefeuille, nomme-le dans `why`.
Pour un `"fit":"missing"` ou `"stale"` seul (fiche `LOCKED` ou sans fait nouveau), propose
uniquement `name`, `evidence`, `confidence.evidence` et `fitInputs`.

Après un rafraîchissement des thèses (partie A), recalcule les fits sans rien rechercher :

```bash
node remember-startups.mjs --refit
```
