/**
 * fit.mjs : calcul déterministe du « Fit fonds » d'une startup (v2).
 *
 * L'IA de la routine note, pour chaque véhicule plausible, des critères qualitatifs (0-100,
 * `criteria`, liste CRITERIA_AI) et nomme les concurrents de la startup déjà présents dans
 * le portefeuille du gestionnaire (`competitors`). Ce module calcule lui-même les critères
 * objectifs (CRITERIA_CALC) à partir de la fiche et des thèses, applique la pénalité
 * « concurrent en portefeuille » et la décote « portefeuille trop large », puis classe.
 *
 * 25 critères, regroupés en 5 blocs (poids des blocs, total 100) :
 *   Thèse & techno 34 · Portefeuille 18 · Stade & preuves 26 · Géographie 8 · Fonds 14.
 * Pénalité concurrents : -12 par concurrent direct, -5 par concurrent adjacent (plafond -30),
 * vérifiés contre le `portfolio` du gestionnaire (un nom absent du portefeuille est ignoré).
 * Décote portefeuille large : la ressemblance au portefeuille d'un gestionnaire de plus de
 * 20 participations santé est décotée jusqu'à -30 % (à 60+), car un portefeuille immense
 * ressemble à tout : c'est ce qui faisait remonter toujours les mêmes géants.
 *
 * « Aujourd'hui » : le véhicule peut investir maintenant (stade et preuves au niveau).
 * « À suivre »    : trop tôt pour le véhicule (stade, preuves ou taille de tour en dessous),
 *                   bonne thèse :
 *                   même calcul sans le bloc « Stade & preuves ».
 *   « Trop tôt » par le ticket (v3) : si le ticket MINIMUM du véhicule dépasse la moitié du
 *   tour que la startup peut lever à son stade (dernier tour connu, ou taille typique du
 *   stade), le fonds ne peut pas encore y entrer. Ex. : startup en seed (tour ≈ 2-3 M€),
 *   fonds à tickets 5-15 M€ (des tickets de Série A/B) → « À suivre », pas « Aujourd'hui ».
 * Un même gestionnaire n'apparaît qu'une fois par liste (son meilleur véhicule), top 10.
 */

export const FIT_VERSION = 3;

/** Échelle des stades : 0 pré-amorçage … 6 coté. */
export const STAGES = ['preseed', 'seed', 'serie-a', 'serie-b', 'serie-c', 'growth', 'listed'];

/** Niveaux de preuve : 0 recherche/préclinique, 1 premier essai chez l'humain / pilote,
 *  2 essai pivot / résultats cliniques solides, 3 marquage CE / autorisation FDA,
 *  4 commercialisé / remboursé. */
export const EVIDENCE_MAX = 4;

/** Critères notés par l'IA (0-100), avec leur poids (points sur 100). */
export const CRITERIA_AI = {
  // Thèse & techno (34)
  technology: 7, //       techno / modalité au cœur de la thèse du véhicule
  indication: 6, //       aire thérapeutique / pathologie visée par le véhicule
  clinicalNeed: 4, //     besoin médical non couvert, tel que le fonds le valorise
  businessModel: 4, //    modèle (vente hôpital, remboursement, SaaS, licence) cohérent
  regulatoryPath: 4, //   voie réglementaire (classe, CE/FDA, DiGA/PECAN) que le fonds sait gérer
  marketSize: 3, //       taille de marché à l'échelle des multiples visés par le fonds
  aiData: 2, //           composante IA / données, si la thèse la recherche (sinon 50)
  impact: 2, //           mission / impact (accès aux soins, ESG) si le fonds l'affiche
  scalability: 2, //      passage à l'échelle, coût marginal, international
  // Portefeuille (18)
  portfolioSimilarity: 7, // ressemblance avec ses participations (cite `peers`)
  synergies: 4, //        complémentarité avec des participations (sans concurrence)
  coInvestors: 3, //      investisseurs déjà au capital = co-investisseurs habituels du fonds
  exitPath: 2, //         sortie plausible avec les acquéreurs habituels du fonds
  team: 2, //             profil des fondateurs (serial, spin-off académique…) que le fonds soutient
  // Géographie (part IA, 4)
  ecosystem: 4, //        proximité réseau : pôle, incubateur, CHU, labo partenaire du fonds
};

/** Critères calculés ici (points sur 100). */
export const CRITERIA_CALC = {
  stage: 10, //           stade de la startup vs stades du véhicule
  evidence: 8, //         niveau de preuve vs minimum exigé
  ticket: 5, //           taille du dernier tour vs ticket du véhicule
  momentum: 3, //         levée récente (< 18 mois) = tour suivant prévisible
  geoZone: 4, //          pays de la startup dans la zone du véhicule
  sectorFocus: 4, //      secteur de la startup dans les secteurs du véhicule
  specialist: 4, //       fonds 100 % santé > équipe santé d'un généraliste
  portfolioRoom: 3, //    décote des portefeuilles pléthoriques
  followOn: 3, //         déjà au capital : réinvestissement probable
};

export const W = { ...CRITERIA_AI, ...CRITERIA_CALC };
const STAGE_BLOCK = ['stage', 'evidence', 'ticket', 'momentum'];

const MIN_TODAY = 40;
const MIN_WATCH = 55;
export const TOP = 10;
const PENALTY = { direct: 12, adjacent: 5, cap: 30 };

/** Stade libre (FR/EN) -> index de STAGES, ou null si inconnu. */
export function stageIndex(s) {
  if (s == null) return null;
  const t = String(s).toLowerCase();
  if (STAGES.includes(t)) return STAGES.indexOf(t);
  if (/pr[eé]-?(seed|amor)/.test(t)) return 0;
  if (/seed|amor/.test(t)) return 1;
  const m = t.match(/s[eé]ries?\s*([a-e])\b/);
  if (m) return Math.min(2 + 'abcde'.indexOf(m[1]), 5);
  if (/croissance|growth|late/.test(t)) return 5;
  if (/cot[eé]|listed|ipo|bourse/.test(t)) return 6;
  return null;
}

const clamp = (n, d = 0) => (n == null || Number.isNaN(Number(n)) ? d : Math.max(0, Math.min(100, Number(n))));
export const fold = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

/** Score de stade et sens de l'écart. */
export function stageFit(startupStage, vehicleStages) {
  const s = stageIndex(startupStage);
  const range = (vehicleStages || []).map(stageIndex).filter((x) => x != null);
  if (s == null || range.length === 0) return { score: 50, early: false, late: false };
  const lo = Math.min(...range);
  const hi = Math.max(...range);
  if (s > hi) return { score: 0, early: false, late: true };
  if (s >= lo) return { score: 100, early: false, late: false };
  return { score: lo - s === 1 ? 40 : 0, early: true, late: false };
}

/** Score de preuves (clinique/réglementaire). */
export function evidenceFit(level, minEvidence) {
  if (level == null || minEvidence == null) return { score: 50, early: false };
  if (level >= minEvidence) return { score: 100, early: false };
  return { score: minEvidence - level === 1 ? 40 : 0, early: true };
}

/** Montant libre ("12 M€", "400 k€", "5-50 M$") -> millions, ou liste de bornes. */
export function amounts(s) {
  if (s == null) return [];
  const t = String(s).toLowerCase().replace(/,/g, '.');
  const out = [];
  for (const m of t.matchAll(/(\d+(?:\.\d+)?)\s*(?:-\s*(\d+(?:\.\d+)?))?\s*(mds?|md|bn|k|m)/g)) {
    const unit = m[3] === 'k' ? 0.001 : /^(md|mds|bn)$/.test(m[3]) ? 1000 : 1;
    out.push(Number(m[1]) * unit);
    if (m[2]) out.push(Number(m[2]) * unit);
  }
  return out.filter((x) => x > 0);
}

/** Ticket du véhicule vs dernier tour : un ticket ≈ 10-50 % d'un tour. */
export function ticketFit(lastRoundAmount, vehicleTicket) {
  const round = amounts(lastRoundAmount);
  const tk = amounts(vehicleTicket);
  if (!round.length || !tk.length) return 50;
  const r = Math.max(...round);
  const lo = Math.min(...tk);
  const hi = Math.max(...tk);
  // Tour suivant attendu ≈ 2× le dernier ; le véhicule doit pouvoir en prendre 10-50 %.
  const next = r * 2;
  if (hi >= next * 0.1 && lo <= next * 0.5) return 100;
  const gap = hi < next * 0.1 ? (next * 0.1) / hi : lo / (next * 0.5);
  return gap <= 2 ? 60 : gap <= 4 ? 30 : 0;
}

/** Taille typique d'un tour par stade, en M€ (index de STAGES). */
export const TYPICAL_ROUND = [0.5, 2, 10, 30, 60, 150, 300];

/**
 * Ticket trop gros pour le stade : le ticket minimum du véhicule dépasse la moitié du tour
 * de la startup (le plus grand entre son dernier tour connu et la taille typique de son
 * stade). Sans ticket connu, ou sans stade ni dernier tour, on ne conclut pas (false).
 */
export function ticketEarly(stage, lastRoundAmount, vehicleTicket) {
  const tk = amounts(vehicleTicket);
  if (!tk.length) return false;
  const s = stageIndex(stage);
  const r = amounts(lastRoundAmount);
  const refs = [...(r.length ? [Math.max(...r)] : []), ...(s != null ? [TYPICAL_ROUND[s]] : [])];
  if (!refs.length) return false;
  return Math.min(...tk) > Math.max(...refs) * 0.5;
}

/** Levée < 18 mois : 100 ; < 36 : 60 ; plus ancienne : 30 ; inconnue : 50. */
export function momentumFit(date, today) {
  if (!date || !today) return 50;
  const months = (new Date(today) - new Date(date)) / (30.44 * 86400000);
  if (Number.isNaN(months)) return 50;
  return months <= 18 ? 100 : months <= 36 ? 60 : 30;
}

const EUROPE =
  /france|allemagne|germany|royaume|uk|united kingdom|suisse|switzerland|italie|italy|espagne|spain|pays-bas|netherlands|belgique|belgium|suede|sweden|danemark|denmark|norvege|norway|finlande|finland|irlande|ireland|autriche|austria|portugal|pologne|poland|israel|luxembourg|estonie|europe/;
const DACH = /allemagne|germany|suisse|switzerland|autriche|austria/;
const BENELUX = /belgique|belgium|pays-bas|netherlands|luxembourg/;
const NA = /usa|etats-unis|united states|canada|north america|amerique/;

/** Pays de la startup dans la zone du véhicule. */
export function geoFit(country, geo) {
  const c = fold(country);
  const zones = (geo || []).map(fold);
  if (!c || !zones.length) return 50;
  const hit = zones.some((z) => {
    if (z.includes(c) || c.includes(z)) return true;
    if (z === 'ile de france') return /paris|ile de france/.test(c);
    if (z === 'europe') return EUROPE.test(c);
    if (z === 'dach') return DACH.test(c);
    if (z === 'benelux') return BENELUX.test(c);
    if (/usa|north america|amerique/.test(z)) return NA.test(c);
    return false;
  });
  if (hit) return 100;
  return zones.includes('europe') || !EUROPE.test(c) ? 0 : 30;
}

/** Secteur de la startup dans les secteurs du véhicule. */
export function sectorFit(sector, sectors) {
  const s = fold(sector);
  const list = (sectors || []).map(fold);
  if (!s || !list.length) return 50;
  if (list.some((x) => x.includes(s) || s.includes(x))) return 100;
  const near = { medtech: /device|dispositif|diagnos|imag/, 'digital health': /numerique|digital|e sante|sante numerique/ };
  return Object.entries(near).some(([k, re]) => s.includes(k) && list.some((x) => re.test(x))) ? 70 : 20;
}

/** Décote d'un portefeuille pléthorique : 1 jusqu'à 20 participations, 0,7 à 60+. */
export function breadthFactor(n) {
  if (!n || n <= 20) return 1;
  return 1 - 0.3 * Math.min(1, (n - 20) / 40);
}

/** Concurrents cités par l'IA, gardés seulement s'ils sont bien au portefeuille. */
export function competitorPenalty(list, portfolio, self) {
  const port = new Set((portfolio || []).map(fold));
  const me = fold(self);
  const kept = [];
  let p = 0;
  for (const c of list || []) {
    const name = typeof c === 'string' ? c : c?.name;
    const k = fold(name);
    if (!k || k === me || !port.has(k) || kept.some((x) => fold(x.name) === k)) continue;
    const overlap = c?.overlap === 'adjacent' ? 'adjacent' : 'direct';
    kept.push({ name, overlap });
    p += PENALTY[overlap];
  }
  return { penalty: Math.min(PENALTY.cap, p), competitors: kept };
}

/** Rétro-compatibilité : anciens fitInputs (thesis/portfolio/geo) -> critères v2. */
function aiCriteria(i) {
  const c = i.criteria && typeof i.criteria === 'object' ? i.criteria : {};
  const legacy = {
    thesis: clamp(i.thesis, 50),
    portfolio: clamp(i.portfolio, 50),
    geo: clamp(i.geo, 50),
  };
  const block = {
    technology: 'thesis', indication: 'thesis', clinicalNeed: 'thesis', businessModel: 'thesis',
    regulatoryPath: 'thesis', marketSize: 'thesis', aiData: 'thesis', impact: 'thesis', scalability: 'thesis',
    portfolioSimilarity: 'portfolio', synergies: 'portfolio', coInvestors: 'portfolio', exitPath: 'portfolio',
    team: 'portfolio', ecosystem: 'geo',
  };
  return Object.fromEntries(
    Object.keys(CRITERIA_AI).map((k) => [k, clamp(c[k], i[k] != null ? clamp(i[k]) : legacy[block[k]])])
  );
}

/**
 * @param profile  fiche startup (stage, evidence, country, sector, lastRound)
 * @param inputs   [{ fund, vehicle, criteria, competitors, peers, invested, why, whyEn }]
 * @param theses   { <fundId>: { name, kind?, portfolio, vehicles: [{ name, stages, minEvidence,
 *                   geo, sectors, ticket, active }] } }
 * @param opts     { today: 'AAAA-MM-JJ', kinds: { <fundId>: 'sante'|'generaliste' } }
 * @returns { today: Item[], watch: Item[] }
 */
export function computeFit(profile, inputs, theses, opts = {}) {
  const today = [];
  const watch = [];
  const stage = profile.stage ?? (profile.lastRound ? null : 'preseed');
  for (const i of inputs || []) {
    const fund = theses[i.fund];
    if (!fund) continue;
    const vehicle =
      (fund.vehicles || []).find((v) => v.name === i.vehicle && v.active !== false) ??
      (fund.vehicles || []).find((v) => v.active !== false);
    if (!vehicle) continue;
    const st = stageFit(stage, vehicle.stages);
    if (st.late) continue; // trop avancée pour ce véhicule : ni aujourd'hui ni à suivre
    const ev = evidenceFit(profile.evidence ?? null, vehicle.minEvidence ?? null);
    const invested = i.invested === true;
    const kind = fund.kind ?? opts.kinds?.[i.fund];
    const nPort = (fund.portfolio || []).length;
    const s = aiCriteria(i);
    s.portfolioSimilarity *= breadthFactor(nPort);
    s.synergies *= breadthFactor(nPort);
    Object.assign(s, {
      stage: st.score,
      evidence: ev.score,
      ticket: ticketFit(profile.lastRound?.amount, vehicle.ticket),
      momentum: momentumFit(profile.lastRound?.date, opts.today),
      geoZone: geoFit(profile.country, vehicle.geo),
      sectorFocus: sectorFit(profile.sector, vehicle.sectors),
      specialist: kind === 'sante' ? 100 : kind === 'generaliste' ? 40 : 60,
      portfolioRoom: Math.round(100 * breadthFactor(nPort) ** 3),
      followOn: invested ? 100 : 50,
    });
    const { penalty, competitors } = invested
      ? { penalty: 0, competitors: [] }
      : competitorPenalty(i.competitors, fund.portfolio, profile.name);
    const tkEarly = ticketEarly(stage, profile.lastRound?.amount, vehicle.ticket);
    const early = st.early || ev.early || tkEarly;
    const keys = Object.keys(W).filter((k) => !(early && STAGE_BLOCK.includes(k)));
    const total = keys.reduce((n, k) => n + W[k], 0);
    const raw = keys.reduce((n, k) => n + W[k] * s[k], 0) / total;
    const score = Math.max(0, Math.round(raw - penalty));
    const item = {
      fund: fund.name,
      fundId: i.fund,
      vehicle: vehicle.name,
      score,
      invested,
      competitors: competitors.map((c) => c.name),
      penalty,
      why: i.why ?? null,
      whyEn: i.whyEn ?? i.why ?? null,
    };
    if (early) {
      if (score >= MIN_WATCH) watch.push(item);
    } else if (score >= MIN_TODAY) today.push(item);
  }
  const top = (list) => {
    const seen = new Set();
    return list
      .sort((a, b) => b.score - a.score)
      .filter((x) => (seen.has(x.fundId) ? false : (seen.add(x.fundId), true)))
      .slice(0, TOP);
  };
  return { today: top(today), watch: top(watch) };
}
