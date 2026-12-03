import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { deckRegions, inRegion, normaliseSettings, photoFor, US_REGION_KEYS, REGIONS } from '../assets/quiz-core.js';

const read = (p) => JSON.parse(readFileSync(new URL(`../${p}`, import.meta.url)));
const index = read('data/decks.json');

test('every deck in decks.json has its data files and consistent references', () => {
  assert.ok(index.decks.some((d) => d.id === index.default));
  for (const d of index.decks) {
    for (const f of ['species.json', 'recordings.json', 'photos.json']) {
      assert.ok(existsSync(new URL(`../data/decks/${d.id}/${f}`, import.meta.url)), `${d.id}/${f}`);
    }
    const cfg = read(`data/decks/${d.id}/species.json`);
    const scis = new Set(cfg.species.map((s) => s.sci));
    assert.equal(scis.size, cfg.species.length, `${d.id}: duplicate species`);
    for (const g of cfg.confusionGroups || []) for (const s of g.species) assert.ok(scis.has(s), `${d.id} ${g.name}: unknown ${s}`);
    for (const r of deckRegions(cfg)) assert.ok(REGIONS[r], `${d.id}: unknown region ${r}`);
    for (const s of cfg.species) assert.match(s.soundsUrl || '', /^https:\/\/(www\.allaboutbirds\.org|ebird\.org)\//, `${d.id}: ${s.en} soundsUrl`);
  }
});

test('central Texas deck keeps the original US regions and defaults', () => {
  const tx = read('data/decks/central-texas/species.json');
  assert.deepEqual(deckRegions(tx), US_REGION_KEYS);
  const s = normaliseSettings({}, tx);
  assert.equal(s.region, 'south');
  assert.equal(s.season, 'winter');
  assert.equal(s.soundType, 'calls');
});

test('Puerto Rico deck defaults and region migration', () => {
  const pr = read('data/decks/puerto-rico/species.json');
  const s = normaliseSettings({}, pr);
  assert.equal(s.region, 'pr');
  assert.equal(s.season, 'any');
  assert.equal(s.soundType, 'both');
  assert.equal(normaliseSettings({ region: 'south', difficulty: 'hard' }, pr).region, 'pr');
  assert.equal(normaliseSettings({ region: 'caribbean' }, pr).region, 'caribbean');
});

test('country-based regions', () => {
  assert.equal(inRegion({ cnt: 'Puerto Rico' }, 'pr'), true);
  assert.equal(inRegion({ cnt: 'United States', st: 'PR' }, 'pr'), true);
  assert.equal(inRegion({ cnt: 'Dominican Republic' }, 'pr'), false);
  assert.equal(inRegion({ cnt: 'Dominican Republic' }, 'caribbean'), true);
  assert.equal(inRegion({ cnt: 'Mexico' }, 'caribbean'), false);
  assert.equal(inRegion({ cnt: 'St Lucia' }, 'caribbean'), true);
  assert.equal(inRegion({ cnt: 'Mexico' }, 'anywhere'), true);
  assert.equal(inRegion({ cnt: 'United States', st: 'TX' }, 'south'), true);
});

test('Macaulay photos use their own URL', () => {
  const ph = read('data/decks/puerto-rico/photos.json');
  const p = photoFor(ph, 'Todus mexicanus', 'winter');
  assert.match(p.src, /^https:\/\/cdn\.download\.ams\.birds\.cornell\.edu\/api\/v2\/asset\/\d+\/640$/);
  assert.ok(p.credit);
});
