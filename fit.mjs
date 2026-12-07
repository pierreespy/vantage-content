/**
 * fit.mjs : calcul déterministe du « Fit fonds » d'une startup.
 *
 * L'IA de la routine note, pour chaque fonds plausible, 3 critères qualitatifs (0-100) :
 *   thesis    adéquation thèse / techno (ex. « patient acteur de sa santé »),
 *   portfolio ressemblance avec les participations du fonds (avec 2 sociétés citées),
 *   geo       adéquation géographique.
 * Ce module calcule lui-même les 2 critères objectifs à partir des fiches :
 *   stage     stade de la startup vs stades visés par le véhicule,
 *   evidence  niveau de preuve clinique/réglementaire vs minimum exigé par le véhicule.
 *
 * Score « Aujourd'hui » = 35 % thèse + 25 % portefeuille + 15 % stade + 15 % preuves + 10 % géo.
 * Score « À suivre »    = même calcul sans stade ni preuves (thèse 50 %, portefeuille ~36 %, géo ~14 %).
 * « Aujourd'hui » : le véhicule peut investir maintenant (stade et preuves au niveau).
 * « À suivre »    : trop tôt pour le véhicule (stade ou preuves en dessous), mais bonne thèse.
 * Un même gestionnaire n'apparaît qu'une fois par liste (son meilleur véhicule).
 */

/** Échelle des stades : 0 pré-amorçage … 6 coté. */
export const STAGES = ['preseed', 'seed', 'serie-a', 'serie-b', 'serie-c', 'growth', 'listed'];

/** Niveaux de preuve : 0 recherche/préclinique, 1 premier essai chez l'humain / pilote,
 *  2 essai pivot / résultats cliniques solides, 3 marquage CE / autorisation FDA,
 *  4 commercialisé / remboursé. */
export const EVIDENCE_MAX = 4;

export const W = { thesis: 0.35, portfolio: 0.25, stage: 0.15, evidence: 0.15, geo: 0.1 };
const MIN_TODAY = 40;
const MIN_WATCH = 60;
const TOP = 3;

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

const clamp = (n) => Math.max(0, Math.min(100, Number(n) || 0));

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

/**
 * @param profile  fiche startup (stage, evidence)
 * @param inputs   [{ fund, vehicle, thesis, portfolio, geo, peers, why, whyEn }]
 * @param theses   { <fundId>: { name, vehicles: [{ name, stages, minEvidence }] } }
 * @returns { today: Item[], watch: Item[] } avec Item = { fund, vehicle, score, why, whyEn }
 */
export function computeFit(profile, inputs, theses) {
  const today = [];
  const watch = [];
  for (const i of inputs || []) {
    const fund = theses[i.fund];
    if (!fund) continue;
    const vehicle =
      (fund.vehicles || []).find((v) => v.name === i.vehicle && v.active !== false) ??
      (fund.vehicles || []).find((v) => v.active !== false);
    if (!vehicle) continue;
    const T = clamp(i.thesis);
    const P = clamp(i.portfolio);
    const G = clamp(i.geo);
    // Aucune levée publique connue = tout début (pré-amorçage), pas « inconnu ».
    const stage = profile.stage ?? (profile.lastRound ? null : 'preseed');
    const st = stageFit(stage, vehicle.stages);
    const ev = evidenceFit(profile.evidence ?? null, vehicle.minEvidence ?? null);
    if (st.late) continue; // trop avancée pour ce véhicule : ni aujourd'hui ni à suivre
    const item = {
      fund: fund.name,
      fundId: i.fund,
      vehicle: vehicle.name,
      invested: i.invested === true,
      why: i.why ?? null,
      whyEn: i.whyEn ?? i.why ?? null,
    };
    if (st.early || ev.early) {
      const score = Math.round((W.thesis * T + W.portfolio * P + W.geo * G) / (W.thesis + W.portfolio + W.geo));
      if (score >= MIN_WATCH) watch.push({ ...item, score });
    } else {
      const score = Math.round(
        W.thesis * T + W.portfolio * P + W.stage * st.score + W.evidence * ev.score + W.geo * G
      );
      if (score >= MIN_TODAY) today.push({ ...item, score });
    }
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
