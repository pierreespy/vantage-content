#!/usr/bin/env node
/**
 * remember-funds.mjs : base des THÈSES DES FONDS (`funds/theses.json`), utilisée par le
 * Fit fonds (fit.mjs). Liste des gestionnaires suivis : `funds/funds.json` (validée à la main).
 *
 *   node remember-funds.mjs --check [N]
 *     Affiche jusqu'à N (défaut 6) gestionnaires à (re)documenter aujourd'hui : d'abord ceux
 *     qui n'ont pas de thèse, puis ceux dont la thèse a ≥ 30 j. Étale le travail sur le mois.
 *
 *   node remember-funds.mjs <funds-candidates.json>
 *     { "theses": [ { id, vehicles: [ { name, active, stages, sectors, themes, themesEn,
 *       geo, ticket, minEvidence } ], portfolio: [ "Société", ... ], sources: [ "https://…" ] } ] }
 *     Écrit funds/theses.json (une thèse < 30 j n'est pas réécrite).
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { STAGES, EVIDENCE_MAX, stageIndex } from './fit.mjs';

export const REFRESH_DAYS = 30;
const LIST = 'funds/funds.json';
const DB = 'funds/theses.json';
const days = (a, b) => Math.floor((Date.parse(b) - Date.parse(a)) / 86400000);

export function sanitizeThesis(t) {
  const vehicles = (Array.isArray(t.vehicles) ? t.vehicles : [])
    .filter((v) => v && typeof v.name === 'string' && v.name.trim())
    .map((v) => {
      const ev = Number(v.minEvidence);
      return {
        name: v.name.trim(),
        active: v.active !== false,
        stages: (Array.isArray(v.stages) ? v.stages : [])
          .map((s) => STAGES[stageIndex(s)])
          .filter(Boolean),
        sectors: Array.isArray(v.sectors) ? v.sectors.map(String) : [],
        themes: typeof v.themes === 'string' ? v.themes : '',
        themesEn: typeof v.themesEn === 'string' ? v.themesEn : '',
        geo: Array.isArray(v.geo) ? v.geo.map(String) : [],
        ticket: typeof v.ticket === 'string' ? v.ticket : null,
        minEvidence: Number.isInteger(ev) && ev >= 0 && ev <= EVIDENCE_MAX ? ev : null,
      };
    });
  return {
    vehicles,
    portfolio: (Array.isArray(t.portfolio) ? t.portfolio : []).map(String).slice(0, 60),
    sources: (Array.isArray(t.sources) ? t.sources : []).filter((u) => /^https?:\/\//.test(u)).slice(0, 6),
  };
}

export function mergeTheses(db, list, candidates, today) {
  const byId = new Map(list.map((f) => [f.id, f]));
  const log = [];
  for (const c of candidates) {
    const f = byId.get(c?.id);
    if (!f) {
      log.push(`? ${c?.id} (absent de funds.json, ignoré)`);
      continue;
    }
    const cur = db[f.id];
    if (cur && days(cur.updatedAt, today) < REFRESH_DAYS) {
      log.push(`# ${f.name} (thèse récente, inchangée)`);
      continue;
    }
    const t = sanitizeThesis(c);
    if (t.vehicles.length === 0) {
      log.push(`! ${f.name} (aucun véhicule santé confirmé, non écrit)`);
      continue;
    }
    // Un ticket déjà connu (vrai ou estimé) n'est jamais effacé par un rafraîchissement
    // qui n'en trouve pas : on garde l'ancien pour le véhicule du même nom.
    for (const v of t.vehicles) {
      if (!v.ticket) v.ticket = cur?.vehicles?.find((o) => o.name === v.name)?.ticket ?? null;
    }
    db[f.id] = { id: f.id, name: f.name, ...t, updatedAt: today };
    log.push(`${cur ? '~' : '+'} ${f.name} (${t.vehicles.length} véhicule(s))`);
  }
  return log;
}

function main() {
  const today = new Date().toISOString().slice(0, 10);
  const list = JSON.parse(readFileSync(LIST, 'utf8')).funds;
  const db = existsSync(DB) ? JSON.parse(readFileSync(DB, 'utf8')).theses || {} : {};
  const args = process.argv.slice(2);
  if (args[0] === '--check') {
    const n = Number(args[1]) || 6;
    const todo = list
      .map((f) => ({ ...f, age: db[f.id] ? days(db[f.id].updatedAt, today) : Infinity }))
      .filter((f) => f.age >= REFRESH_DAYS)
      .sort((a, b) => b.age - a.age)
      .slice(0, n);
    for (const f of todo) console.log(JSON.stringify({ id: f.id, name: f.name, vehicleHint: f.vehicleHint, status: db[f.id] ? 'STALE' : 'NEW' }));
    if (!todo.length) console.log('Toutes les thèses ont moins de 30 j : rien à faire.');
    return;
  }
  if (!args[0]) {
    console.error('usage: node remember-funds.mjs --check [N] | <funds-candidates.json>');
    process.exit(1);
  }
  const cand = JSON.parse(readFileSync(args[0], 'utf8'));
  const log = mergeTheses(db, list, Array.isArray(cand?.theses) ? cand.theses : [], today);
  writeFileSync(DB, JSON.stringify({ generatedAt: today, theses: db }, null, 2) + '\n');
  log.forEach((l) => console.log(l));
}

if (import.meta.url === `file://${process.argv[1]}`) main();
