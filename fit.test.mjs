import test from 'node:test';
import assert from 'node:assert/strict';
import { computeFit, stageIndex } from './fit.mjs';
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
