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
```

Si un gestionnaire n'a aucun véhicule santé confirmé, ne propose rien pour lui et signale-le
dans le récap (Pierre décidera de le retirer de `funds/funds.json`).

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
`--check` indique `"fit":"missing"`, ajoute à la proposition :
- `evidence` (0-4, échelle ci-dessus) + sa confiance dans `confidence.evidence` ;
- `fitInputs` : pour les ~8 gestionnaires de `funds/theses.json` les plus plausibles (lis-le),
  un objet par véhicule pertinent :

```jsonc
{ "fund": "bpifrance", "vehicle": "Patient Autonome",
  "thesis": 90,      // 0-100 : la startup colle-t-elle à la thèse/techno du véhicule ?
  "portfolio": 70,   // 0-100 : ressemble-t-elle à ses participations ? (cite-les dans peers)
  "peers": ["Société X", "Société Y"],
  "geo": 100,        // 0-100 : dans sa zone géographique ?
  "invested": false, // true si ce gestionnaire a déjà investi dans la startup (tour public
                     // sourcé) : l'app affiche « Déjà au capital »
  "why": "Thérapie numérique qui rend le patient acteur, proche de X et Y en portefeuille.",
  "whyEn": "Digital therapeutic empowering patients, close to X and Y in the portfolio." }
```

Règles : note honnêtement, sans tenir compte du stade ni des preuves (le script s'en
charge : il classe en « Aujourd'hui » si le véhicule peut investir maintenant, en « À suivre »
si c'est trop tôt, et écarte les véhicules pour qui la startup est trop avancée). `peers`
doivent venir du `portfolio` du gestionnaire. Une phrase `why` factuelle, sans superlatif.
Pour un `"fit":"missing"` seul (fiche `LOCKED` ou sans fait nouveau), propose uniquement
`name`, `evidence`, `confidence.evidence` et `fitInputs`.
