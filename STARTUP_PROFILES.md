# Fiches startups (étape commune aux routines)

Base des fiches affichées par l'app (bouton « i » du Journal et de Favoris) et répertoire
de recherche « Ajouter un favori ». Fichiers :
- `startups-db.json` : base de travail (confiance, FR + EN, sources). Jamais éditée à la main.
- `startups.json` / `startups.en.json` : versions publiées lues par l'app.
Tout passe par `node remember-startups.mjs` (règles garanties par le script).

## 1. Lister les sociétés du jour

Pour une édition : `lead.company`, `milestone.company`, `deal.company`, et le `company` de
chaque brève (`brefsEurope`, `brefsIntl`), SAUF les brèves de secteur `Fonds` /
`Réglementaire` (investisseurs, régulateurs : pas des startups).
Pour la routine Favoris : les noms de `union.json`.

## 2. Demander au script ce qu'il faut chercher

```bash
node remember-startups.mjs --check "Société A" "Société B" ...
```

- `NEW` : rédige la fiche complète (recherche web).
- `KNOWN` : ne cherche QUE si l'article du jour annonce un fait nouveau par rapport à ce qui
  est affiché (autre stade, nouveau tour). Sinon ne propose rien.
- `LOCKED` : fiche créée ou mise à jour il y a moins de 30 j. Ne cherche rien, ne propose rien
  (une même levée relayée plusieurs jours ne doit pas retoucher la fiche).

## 3. Rédiger les propositions : `startups-candidates.json`

```jsonc
{ "profiles": [ {
  "name": "Bioniria",
  "country": "France", "countryEn": "France",          // pays seulement, pas la ville
  "founded": 2021,                                      // année de création (entier)
  "sector": "MedTech", "sectorEn": "MedTech",           // MedTech | Biotech | TechBio | E-santé (EN: Digital Health) | Diagnostics
  "stage": "Série A", "stageEn": "Series A",            // Pré-amorçage, Amorçage, Série A, B, C…, Croissance, Cotée, Rachetée
  "lastRound": { "round": "Série A", "roundEn": "Series A",
                 "amount": "20 M€", "amountEn": "€20M",
                 "date": "2026-12", "lead": "Sofinnova Partners" },
  "linkedin": "https://www.linkedin.com/company/bioniria",   // page ENTREPRISE vérifiée, sinon null
  "confidence": { "linkedin": 0.9, "country": 0.95, "founded": 0.8, "sector": 0.9, "stage": 0.9, "lastRound": 0.9 },
  "sources": [ "https://…" ]                            // pages réellement consultées
} ] }
```

Règles :
- **Certitude** : donne pour chaque champ une confiance honnête entre 0 et 1. Le script met à
  null (affiché « Non renseigné ») tout champ < 0,7. Ne devine jamais : si tu ne trouves pas,
  mets `null` et confiance 0. Une info lue dans une seule source peu fiable reste < 0,7.
- La confiance n'est jamais affichée dans l'app ; elle ne sert qu'à filtrer.
- Pour `KNOWN`, ne mets que les champs que l'article du jour change (les autres à null : une
  valeur connue n'est jamais effacée).
- Aucune levée publique trouvée : laisse `stage` et `lastRound` à null (affichés « Non
  renseigné ») ; le Fit fonds traitera la société comme en pré-amorçage.
- N'invente aucune URL. LinkedIn : uniquement une page `linkedin.com/company/…` que tu as
  trouvée et qui correspond bien à cette société (même nom, même pays, même activité) ;
  jamais un profil de fondateur ni une URL devinée. Sinon `null`.

## 3bis. Fit fonds

Ajoute `evidence` et `fitInputs` comme décrit dans `FUND_FIT.md` (partie B), y compris
pour toute société dont `--check` renvoie `"fit":"missing"` ou `"fit":"stale"`.

## 4. Fusionner et publier

```bash
node remember-startups.mjs startups-candidates.json
rm startups-candidates.json
```

Puis ajoute au `git add` de la routine : `startups.json startups.en.json startups-db.json funds/theses.json`.
Un échec de cette étape n'empêche jamais la publication de l'édition.
