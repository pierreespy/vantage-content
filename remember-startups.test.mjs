import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeProfiles, sanitize, publish } from './remember-startups.mjs';

const C = { country: 0.9, founded: 0.9, sector: 0.9, stage: 0.9, lastRound: 0.9 };
const p = (o) => ({ name: 'Bioniria', country: 'France', countryEn: 'France', founded: 2021,
  sector: 'MedTech', stage: 'Série A', stageEn: 'Series A',
  lastRound: { round: 'Série A', amount: '20 M€', amountEn: '€20M', date: '2026-12', lead: 'Sofinnova' },
  confidence: C, ...o });

test('champ incertain -> null', () => {
  const s = sanitize(p({ confidence: { ...C, founded: 0.5 } }));
  assert.equal(s.founded, null);
  assert.equal(s.country, 'France');
});

test('même levée plusieurs jours de suite : une seule écriture', () => {
  let { base } = mergeProfiles({}, [p()], '2026-12-01');
  for (const d of ['2026-12-02', '2026-12-03', '2026-12-05']) {
    const r = mergeProfiles(base, [p()], d);
    assert.match(r.log[0], /rien de nouveau/);
  }
  assert.equal(base.Bioniria.updatedAt, '2026-12-01');
});

test('fait nouveau mais < 30 j : verrouillé ; après 30 j : mis à jour', () => {
  let { base } = mergeProfiles({}, [p()], '2026-12-01');
  const b = p({ stage: 'Série B', lastRound: { round: 'Série B', amount: '60 M€', date: '2027-01' } });
  assert.match(mergeProfiles(base, [b], '2026-12-10').log[0], /verrouillée/);
  mergeProfiles(base, [b], '2027-01-05');
  assert.equal(base.Bioniria.stage, 'Série B');
  assert.equal(base.Bioniria.founded, 2021);
});

test('une valeur connue n est pas effacée', () => {
  let { base } = mergeProfiles({}, [p()], '2026-01-01');
  mergeProfiles(base, [p({ stage: 'Série B', confidence: { ...C, country: 0.1 } })], '2026-06-01');
  assert.equal(base.Bioniria.country, 'France');
});

test('publication EN sans confiance', () => {
  const { base } = mergeProfiles({}, [p()], '2026-01-01');
  const en = publish(base.Bioniria, 'en');
  assert.equal(en.stage, 'Series A');
  assert.equal(en.lastRound.amount, '€20M');
  assert.equal(en.confidence, undefined);
});

test('linkedin : page entreprise seulement', () => {
  const ok = sanitize(p({ linkedin: 'https://linkedin.com/company/bioniria', confidence: { ...C, linkedin: 0.9 } }));
  assert.equal(ok.linkedin, 'https://www.linkedin.com/company/bioniria');
  const bad = sanitize(p({ linkedin: 'https://www.linkedin.com/in/jean', confidence: { ...C, linkedin: 0.9 } }));
  assert.equal(bad.linkedin, null);
  assert.equal(sanitize(p({ linkedin: 'https://www.linkedin.com/company/x' })).linkedin, null);
});

test('véhicule publié pour Bpifrance seulement', () => {
  const fit = { today: [
    { fund: 'Bpifrance', fundId: 'bpifrance', vehicle: 'Patient Autonome', score: 88 },
    { fund: 'Eurazeo', fundId: 'eurazeo', vehicle: 'Nov Santé', score: 76 } ], watch: [] };
  const out = publish({ name: 'P', fit }, 'fr').fit.today;
  assert.equal(out[0].vehicle, 'Patient Autonome');
  assert.equal(out[1].vehicle, null);
});
