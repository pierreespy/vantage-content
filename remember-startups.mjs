#!/usr/bin/env node
/**
 * remember-startups.mjs : tient à jour la BASE DES FICHES STARTUPS (`startups.json` +
 * `startups.en.json`), lue par l'app (fiche « i » du Journal et de Favoris, et répertoire
 * « Ajouter un favori »).
 *
 * Deux modes :
 *
 *   node remember-startups.mjs --check "Nom A" "Nom B" ...
 *     Dit, pour chaque nom, s'il faut chercher quelque chose (sans rien écrire) :
 *       NEW      -> absente de la base : rédiger sa fiche complète ;
 *       KNOWN    -> déjà fichée : ne chercher QUE si l'article du jour apporte un fait
 *                   nouveau (stade différent, nouveau tour) ; affiche ce qui est stocké ;
 *       LOCKED   -> fichée ou mise à jour il y a < 30 j : ne RIEN chercher.
 *
 *   node remember-startups.mjs <candidats.json> [startups.json]
 *     Fusionne les fiches proposées par la routine. `candidats.json` :
 *       { "profiles": [ Fiche, ... ] }
 *     Fiche = {
 *       name, country, countryEn, founded, sector, sectorEn, stage, stageEn,
 *       lastRound: { round, roundEn, amount, amountEn, date: "AAAA-MM", lead } | null,
 *       linkedin: "https://www.linkedin.com/company/<slug>" | null,
 *       confidence: { country, founded, sector, stage, lastRound, linkedin },   // 0..1, interne
 *       sources: [ "https://..." ]
 *     }
 *
 * Règles (garanties ici, pas laissées à l'IA) :
 *   - Certitude : tout champ dont la confiance est < 0,7 (ou absente) est stocké à null,
 *     l'app affiche alors « Non renseigné ». La confiance n'est jamais publiée.
 *   - Barrière anti-répétition : une fiche existante n'est modifiée que si la proposition
 *     apporte un FAIT NOUVEAU (stade différent, tour d'une autre date ou d'un autre montant,
 *     ou champ inconnu enfin renseigné) ET si sa dernière mise à jour date d'au moins 30 j.
 *     Une même levée relayée plusieurs jours de suite ne touche donc la fiche qu'une fois.
 *   - Une valeur connue n'est jamais effacée par une valeur inconnue (null).
 *   - Aucune rétention : la base grossit indéfiniment, dédup par nom (casse/accents ignorés).
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { computeFit, EVIDENCE_MAX, FIT_VERSION } from './fit.mjs';

export const MIN_CONFIDENCE = 0.7;
export const LOCK_DAYS = 30;
const FIELDS = ['country', 'founded', 'sector', 'stage', 'lastRound', 'linkedin', 'evidence'];
/** Seules les pages entreprise LinkedIn sont acceptées. */
const LINKEDIN_RE = /^https:\/\/(www\.)?linkedin\.com\/company\/[^/?#\s]+\/?$/i;
/** Champs traduits : `x` (FR) et `xEn` (EN) vont et viennent ensemble. */
const PAIRED = { country: 'countryEn', sector: 'sectorEn', stage: 'stageEn' };

export const fold = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

const daysBetween = (a, b) => Math.floor((Date.parse(b) - Date.parse(a)) / 86400000);

/** Applique le seuil de certitude : ce qui n'est pas sûr devient null. */
export function sanitize(p) {
  const conf = p.confidence || {};
  const ok = (f) => typeof conf[f] === 'number' && conf[f] >= MIN_CONFIDENCE;
  const str = (v) => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const out = { name: str(p.name) };
  out.country = ok('country') ? str(p.country) : null;
  out.countryEn = out.country ? str(p.countryEn) ?? out.country : null;
  const year = Number(p.founded);
  out.founded = ok('founded') && Number.isInteger(year) && year > 1900 && year < 2100 ? year : null;
  out.sector = ok('sector') ? str(p.sector) : null;
  out.sectorEn = out.sector ? str(p.sectorEn) ?? out.sector : null;
  out.stage = ok('stage') ? str(p.stage) : null;
  out.stageEn = out.stage ? str(p.stageEn) ?? out.stage : null;
  const r = p.lastRound;
  if (ok('lastRound') && r && typeof r === 'object' && (str(r.round) || str(r.amount))) {
    out.lastRound = {
      round: str(r.round),
      roundEn: str(r.roundEn) ?? str(r.round),
      amount: str(r.amount),
      amountEn: str(r.amountEn) ?? str(r.amount),
      date: /^\d{4}-\d{2}/.test(String(r.date ?? '')) ? String(r.date).slice(0, 7) : null,
      lead: str(r.lead),
    };
  } else {
    out.lastRound = null;
  }
  const li = str(p.linkedin);
  out.linkedin = ok('linkedin') && li && LINKEDIN_RE.test(li) ? li.replace(/^https:\/\/linkedin/i, 'https://www.linkedin') : null;
  const ev = Number(p.evidence);
  out.evidence = ok('evidence') && Number.isInteger(ev) && ev >= 0 && ev <= EVIDENCE_MAX ? ev : null;
  out.fitInputs = Array.isArray(p.fitInputs) ? p.fitInputs : null;
  out.sources = Array.isArray(p.sources) ? p.sources.filter((u) => /^https?:\/\//.test(u)).slice(0, 4) : [];
  return out;
}

/** Vrai si la proposition apporte quelque chose que la fiche n'a pas. */
export function hasNewFact(cur, next) {
  if (next.stage && fold(next.stage) !== fold(cur.stage)) return true;
  const a = cur.lastRound;
  const b = next.lastRound;
  if (b) {
    if (!a) return true;
    if (b.date && b.date !== a.date) return true;
    if (b.amount && fold(b.amount) !== fold(a.amount)) return true;
  }
  return FIELDS.some((f) => cur[f] == null && next[f] != null);
}

/** Fusionne `proposals` dans `base` (objet nom -> fiche). Renvoie { base, log }. */
/** Fit absent ou calculé par une ancienne version de fit.mjs. */
export const needsFit = (p) => !p.fit || p.fitVersion !== FIT_VERSION;

/** Recalcule le fit des fiches qui gardent leurs fitInputs (après rafraîchissement des
 *  thèses ou changement de version), sans rien demander à l'IA. */
export function refit(base, today, theses, opts = {}) {
  let n = 0;
  for (const [k, p] of Object.entries(base)) {
    if (!Array.isArray(p.fitInputs)) continue;
    base[k] = { ...p, fit: computeFit(p, p.fitInputs, theses, { today, ...opts }), fitAt: today, fitVersion: FIT_VERSION };
    n++;
  }
  return n;
}

export function mergeProfiles(base, proposals, today, theses = {}, opts = {}) {
  const index = new Map(Object.keys(base).map((k) => [fold(k), k]));
  const log = [];
  for (const raw of proposals) {
    const next = sanitize(raw);
    if (!next.name) continue;
    const key = index.get(fold(next.name));
    const { fitInputs, ...fields } = next;
    const withFit = (p) =>
      fitInputs
        ? { ...p, fitInputs, fit: computeFit(p, fitInputs, theses, { today, ...opts }), fitAt: today, fitVersion: FIT_VERSION }
        : p;
    if (!key) {
      base[next.name] = withFit({ ...fields, createdAt: today, updatedAt: today });
      index.set(fold(next.name), next.name);
      log.push(`+ ${next.name} (nouvelle fiche)`);
      continue;
    }
    const cur = base[key];
    // Fit fonds manquant (fiche créée avant que les thèses existent) : on le complète
    // sans toucher au reste de la fiche, hors barrière des 30 j.
    if (needsFit(cur) && fitInputs && !hasNewFact(cur, fields)) {
      base[key] = withFit(cur);
      log.push(`f ${key} (fit fonds ajouté)`);
      continue;
    }
    if (!hasNewFact(cur, fields)) {
      log.push(`= ${key} (rien de nouveau)`);
      continue;
    }
    const age = daysBetween(cur.updatedAt || cur.createdAt || '1970-01-01', today);
    if (age < LOCK_DAYS) {
      if (needsFit(cur) && fitInputs) base[key] = withFit(cur);
      log.push(`# ${key} (mise à jour il y a ${age} j, verrouillée ${LOCK_DAYS - age} j de plus)`);
      continue;
    }
    const merged = { ...cur };
    for (const f of FIELDS) {
      if (next[f] == null) continue;
      merged[f] = next[f];
      if (PAIRED[f]) merged[PAIRED[f]] = next[PAIRED[f]];
    }
    merged.sources = [...new Set([...(next.sources || []), ...(cur.sources || [])])].slice(0, 4);
    merged.updatedAt = today;
    base[key] = withFit(merged);
    log.push(`~ ${key} (fiche mise à jour)`);
  }
  return { base, log };
}

/** Statut d'un nom pour le mode --check. */
export function status(base, name, today) {
  const key = Object.keys(base).find((k) => fold(k) === fold(name));
  if (!key) return { name, status: 'NEW' };
  const cur = base[key];
  const age = daysBetween(cur.updatedAt || cur.createdAt || '1970-01-01', today);
  return {
    name: key,
    status: age < LOCK_DAYS ? 'LOCKED' : 'KNOWN',
    stage: cur.stage,
    lastRound: cur.lastRound,
    updatedAt: cur.updatedAt,
    fit: !cur.fit ? 'missing' : needsFit(cur) ? 'stale' : 'ok',
  };
}

/** Version publiée d'une fiche, dans une langue (sans confiance ni champs de l'autre langue). */
export function publish(p, lang) {
  const en = lang === 'en';
  const r = p.lastRound;
  return {
    name: p.name,
    country: (en ? p.countryEn : p.country) ?? null,
    founded: p.founded ?? null,
    sector: (en ? p.sectorEn : p.sector) ?? null,
    stage: (en ? p.stageEn : p.stage) ?? null,
    lastRound: r
      ? {
          round: (en ? r.roundEn : r.round) ?? null,
          amount: (en ? r.amountEn : r.amount) ?? null,
          date: r.date ?? null,
          lead: r.lead ?? null,
        }
      : null,
    linkedin: p.linkedin ?? null,
    fit: p.fit
      ? Object.fromEntries(
          ['today', 'watch'].map((k) => [
            k,
            (p.fit[k] || []).map((x) => ({
              fund: x.fund,
              // Seul Bpifrance affiche son véhicule (Patient Autonome, Large Venture…).
              vehicle: x.fundId === 'bpifrance' ? x.vehicle ?? null : null,
              score: x.score,
              invested: x.invested === true,
              competitors: Array.isArray(x.competitors) ? x.competitors : [],
              why: (en ? x.whyEn : x.why) ?? null,
            })),
          ])
        )
      : null,
    updatedAt: p.updatedAt,
  };
}

function readBase(path) {
  if (!existsSync(path)) return {};
  try {
    const j = JSON.parse(readFileSync(path, 'utf8'));
    return j && j.profiles && typeof j.profiles === 'object' ? j.profiles : {};
  } catch {
    return {};
  }
}

/** La base de travail (avec confiance et EN) vit dans startups-db.json ; l'app lit les
 *  versions publiées startups.json / startups.en.json. */
function main() {
  const today = new Date().toISOString().slice(0, 10);
  const args = process.argv.slice(2);
  const dbPath = 'startups-db.json';
  if (args[0] === '--check') {
    const base = readBase(dbPath);
    for (const n of args.slice(1)) console.log(JSON.stringify(status(base, n, today)));
    return;
  }
  let theses = {};
  try {
    theses = JSON.parse(readFileSync('funds/theses.json', 'utf8')).theses || {};
  } catch {
    // pas encore de thèses : les fiches sont écrites sans Fit fonds
  }
  let kinds = {};
  try {
    const f = JSON.parse(readFileSync('funds/funds.json', 'utf8')).funds || [];
    kinds = Object.fromEntries(f.map((x) => [x.id, x.kind]));
  } catch {
    // sans funds.json : critère « fonds spécialiste » neutre
  }
  const opts = { kinds };
  if (args[0] === '--refit') {
    const base = readBase(dbPath);
    console.log(`${refit(base, today, theses, opts)} fit(s) recalculé(s).`);
    return write(base);
  }
  const candPath = args[0];
  const out = args[1] || 'startups.json';
  if (!candPath || candPath.startsWith('--')) {
    console.error('usage: node remember-startups.mjs --check <noms...> | --refit | <candidats.json> [startups.json]');
    process.exit(1);
  }
  const cand = JSON.parse(readFileSync(candPath, 'utf8'));
  const proposals = Array.isArray(cand?.profiles) ? cand.profiles : [];
  const { base, log } = mergeProfiles(readBase(dbPath), proposals, today, theses, opts);
  log.forEach((l) => console.log(l));
  write(base, out);
}

function write(base, out = 'startups.json') {
  const today = new Date().toISOString().slice(0, 10);
  const dbPath = 'startups-db.json';
  writeFileSync(dbPath, JSON.stringify({ generatedAt: today, profiles: base }, null, 2) + '\n');
  for (const lang of ['fr', 'en']) {
    const startups = Object.values(base)
      .map((p) => publish(p, lang))
      .sort((a, b) => a.name.localeCompare(b.name));
    const path = lang === 'fr' ? out : out.replace(/\.json$/, '.en.json');
    writeFileSync(path, JSON.stringify({ generatedAt: today, startups }, null, 2) + '\n');
  }
  console.log(`${Object.keys(base).length} fiche(s) dans la base.`);
}

if (import.meta.url === `file://${process.argv[1]}`) main();
