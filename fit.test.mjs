import test from 'node:test';
import assert from 'node:assert/strict';
import { computeFit, stageIndex, ticketEarly } from './fit.mjs';
import { mergeProfiles } from './remember-startups.mjs';

const theses = {
  bpifrance: { name: 'Bpifrance', vehicles: [
    { name: 'Patient Autonome', stages: ['seed', 'serie-b'], minEvidence: 1 },
    { name: 'Large Venture', stages: ['serie-b', 'growth'], minEvidence: 3 } ] },
  kurma: { name: 'Kurma Partners', vehicles: [{ name: 'Kurma Biofund', stages: ['serie-a', 'serie-c'], minEvidence: 0 }] },
};
const inp = (fund, vehicle, t, p = 70, g = 100) => ({ fund, vehicle, thesis: t, portfolio: p, geo: g, why: 'x' });

test('stades FR/EN', () => {
  assert.equal(stageIndex('Série A'), 2);
  assert.equal(stageIndex('Series B'), 3);
  assert.equal(stageIndex('Amorçage'), 1);
  assert.equal(stageIndex('Pré-amorçage'), 0);
});

test('aujourd hui vs à suivre', () => {
  const f = computeFit({ stage: 'Seed', evidence: 1 },
    [inp('bpifrance', 'Patient Autonome', 90), inp('bpifrance', 'Large Venture', 90), inp('kurma', 'Kurma Biofund', 80)], theses);
  assert.deepEqual(f.today.map((x) => x.vehicle), ['Patient Autonome']);
  assert.deepEqual(f.watch.map((x) => x.fund), ['Bpifrance', 'Kurma Partners']);
});

test('pas de preuve clinique : à suivre', () => {
  const f = computeFit({ stage: 'Seed', evidence: 0 }, [inp('bpifrance', 'Patient Autonome', 90)], theses);
  assert.equal(f.today.length, 0);
  assert.equal(f.watch[0].vehicle, 'Patient Autonome');
});

test('trop avancée : exclue', () => {
  const f = computeFit({ stage: 'Série C', evidence: 3 }, [inp('bpifrance', 'Patient Autonome', 95)], theses);
  assert.equal(f.today.length + f.watch.length, 0);
});

test('fit ajouté à une fiche verrouillée qui n en a pas', () => {
  const C = { stage: 0.9 };
  const { base } = mergeProfiles({}, [{ name: 'A', stage: 'Seed', confidence: C }], '2026-12-01', theses);
  assert.equal(base.A.fit, undefined);
  mergeProfiles(base, [{ name: 'A', fitInputs: [inp('bpifrance', 'Patient Autonome', 90)] }], '2026-12-02', theses);
  assert.equal(base.A.fit.today[0].fund, 'Bpifrance');
  assert.equal(base.A.updatedAt, '2026-12-01');
});

test('aucune levée publique : traitée en pré-amorçage, donc trop tôt pour un fonds seed', () => {
  const t = { karista: { name: 'Karista', vehicles: [{ name: 'K', stages: ['seed', 'serie-a'], minEvidence: 1 }] } };
  const f = computeFit({ stage: null, lastRound: null, evidence: 0 }, [inp('karista', 'K', 80)], t);
  assert.equal(f.today.length, 0);
  assert.equal(f.watch[0].fund, 'Karista');
});

test('déjà au capital : conservé avec la mention', () => {
  const f = computeFit({ stage: 'Seed', evidence: 1 }, [{ ...inp('bpifrance', 'Patient Autonome', 90), invested: true }], theses);
  assert.equal(f.today[0].invested, true);
});

test('v2 : concurrent direct au portefeuille fait baisser le score', async () => {
  const th = {
    a: { name: 'A', portfolio: ['Rival', 'Autre'], vehicles: [{ name: 'V', stages: ['seed', 'serie-a'], minEvidence: 1, geo: ['France'] }] },
    b: { name: 'B', portfolio: ['Autre'], vehicles: [{ name: 'V', stages: ['seed', 'serie-a'], minEvidence: 1, geo: ['France'] }] },
  };
  const c = { technology: 90, indication: 90, portfolioSimilarity: 80 };
  const p = { name: 'Moi', stage: 'Seed', evidence: 1, country: 'France' };
  const f = computeFit(p, [
    { fund: 'a', vehicle: 'V', criteria: c, competitors: [{ name: 'Rival', overlap: 'direct' }, { name: 'Inventé' }] },
    { fund: 'b', vehicle: 'V', criteria: c },
  ], th);
  assert.deepEqual(f.today.map((x) => x.fund), ['B', 'A']);
  assert.deepEqual(f.today[1].competitors, ['Rival']); // « Inventé » absent du portefeuille : ignoré
  assert.equal(f.today[0].score - f.today[1].score, 12);
});

test('v2 : un portefeuille pléthorique est décoté', () => {
  const port = (n) => Array.from({ length: n }, (_, i) => `S${i}`);
  const v = [{ name: 'V', stages: ['seed'], minEvidence: 0 }];
  const th = { geant: { name: 'Géant', portfolio: port(80), vehicles: v }, niche: { name: 'Niche', portfolio: port(10), vehicles: v } };
  const c = { technology: 80, portfolioSimilarity: 80, synergies: 80 };
  const f = computeFit({ name: 'X', stage: 'Seed', evidence: 1 }, [
    { fund: 'geant', criteria: c }, { fund: 'niche', criteria: c }], th);
  assert.deepEqual(f.today.map((x) => x.fund), ['Niche', 'Géant']);
});

test('v2 : jusqu à 10 fonds', () => {
  const th = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [`f${i}`, { name: `F${i}`, vehicles: [{ name: 'V', stages: ['seed'] }] }]));
  const f = computeFit({ name: 'X', stage: 'Seed', evidence: 2 },
    Object.keys(th).map((k, i) => ({ fund: k, criteria: { technology: 60 + i } })), th);
  assert.equal(f.today.length, 10);
});

test('v3 : ticket trop gros pour le stade', () => {
  // seed à 2 M€, fonds à tickets 5-15 M€ : trop tôt
  assert.equal(ticketEarly('Seed', '2 M€', '5-15 M€'), true);
  // seed sans montant connu : taille typique 2 M€, même verdict
  assert.equal(ticketEarly('Amorçage', null, '5-15 M€'), true);
  // Série A à 12 M€ : un ticket de 5 M€ passe
  assert.equal(ticketEarly('Série A', '12 M€', '5-15 M€'), false);
  // ticket inconnu : on ne conclut pas
  assert.equal(ticketEarly('Seed', '2 M€', null), false);
  const th = { big: { name: 'Big Fund', vehicles: [{ name: 'BF I', stages: ['seed', 'serie-b'], ticket: '5-15 M€', minEvidence: 0 }] } };
  const r = computeFit({ name: 'X', stage: 'Seed', evidence: 2, lastRound: { amount: '2 M€' } }, [inp('big', 'BF I', 90)], th);
  assert.equal(r.today.length, 0);
  assert.equal(r.watch.length, 1);
});

test('remember-funds : un rafraîchissement sans ticket garde le ticket estimé', async () => {
  const { mergeTheses } = await import('./remember-funds.mjs');
  const db = { f: { id: 'f', name: 'F', updatedAt: '2026-01-01', vehicles: [{ name: 'V', ticket: '1-5 M€ (estimation)' }] } };
  mergeTheses(db, [{ id: 'f', name: 'F' }], [{ id: 'f', vehicles: [{ name: 'V', stages: ['seed'] }] }], '2026-12-09');
  assert.equal(db.f.vehicles[0].ticket, '1-5 M€ (estimation)');
});
