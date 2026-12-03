import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_SETTINGS, nextQuestion, normaliseSettings, pickDistractors, recordingMatches, stateFromLocality, summary } from '../assets/quiz-core.js';

const config = JSON.parse(readFileSync(new URL('../data/decks/central-texas/species.json', import.meta.url)));
const bySci = (sci) => config.species.find((s) => s.sci === sci);

function fakeRecordings() {
  const recs = [];
  let id = 1;
  for (const s of config.species) {
    recs.push({ id: id++, sci: s.sci, kind: 'call', month: 1, st: 'TX', file: 'x', len: 5 });
    recs.push({ id: id++, sci: s.sci, kind: 'call', month: 7, st: 'TX', file: 'x', len: 5 });
    recs.push({ id: id++, sci: s.sci, kind: 'call', month: 1, st: 'WA', file: 'x', len: 5 });
    recs.push({ id: id++, sci: s.sci, kind: 'song', month: 12, st: 'GA', file: 'x', len: 5 });
  }
  return recs;
}

test('seed data is consistent', () => {
  const scis = new Set(config.species.map((s) => s.sci));
  assert.equal(scis.size, config.species.length, 'duplicate species');
  for (const g of config.confusionGroups) for (const s of g.species) assert.ok(scis.has(s), `${g.name}: unknown ${s}`);
});

test('default filters keep winter calls from the southern US', () => {
  const s = { ...DEFAULT_SETTINGS };
  assert.equal(recordingMatches({ kind: 'call', month: 1, st: 'TX' }, s), true);
  assert.equal(recordingMatches({ kind: 'call', month: 12, st: 'FL' }, s), true);
  assert.equal(recordingMatches({ kind: 'call', month: 7, st: 'TX' }, s), false);
  assert.equal(recordingMatches({ kind: 'song', month: 1, st: 'TX' }, s), false);
  assert.equal(recordingMatches({ kind: 'both', month: 12, st: 'GA' }, s), true);
  assert.equal(recordingMatches({ kind: 'call', month: 1, st: 'WA' }, s), false);
  assert.equal(recordingMatches({ kind: 'call', month: 1, st: null }, s), false);
  assert.equal(recordingMatches({ kind: 'call', month: 1, st: 'WA' }, { ...s, region: 'us' }), true);
  assert.equal(recordingMatches({ kind: 'call', month: 4, st: 'TX' }, { ...s, season: 'spring' }), true);
  assert.equal(recordingMatches({ kind: 'call', month: 7, st: 'TX' }, { ...s, season: 'summer' }), true);
  assert.equal(recordingMatches({ kind: 'call', month: 7, st: 'TX' }, { ...s, season: 'any' }), true);
  const sum = summary(config, fakeRecordings(), s);
  assert.equal(sum.species, config.species.length);
  assert.equal(sum.recordings, config.species.length);
});

test('old saved settings are migrated', () => {
  const s = normaliseSettings({ region: 'near', season: 'any', nearKm: 1000, difficulty: 'hard' });
  assert.equal(s.region, 'south');
  assert.equal(s.season, 'any');
  assert.equal(s.difficulty, 'hard');
  assert.equal('nearKm' in s, false);
});

test('state parsing', () => {
  assert.equal(stateFromLocality('Bastrop State Park, Bastrop County, Texas'), 'TX');
  assert.equal(stateFromLocality('Canaan Valley, Tucker County, West Virginia'), 'WV');
  assert.equal(stateFromLocality('Great Falls, Fairfax County, Virginia'), 'VA');
  assert.equal(stateFromLocality('Ottawa, Ontario'), null);
});

test('every Central Texas species has a call description and source', () => {
  for (const s of config.species) {
    assert.ok(s.callDesc && s.callDesc.length > 5, s.en);
    assert.match(s.soundsUrl, /^https:\/\/www\.allaboutbirds\.org\/guide\/[A-Za-z_-]+\/sounds$/);
  }
});

test('hard mode prefers sound-alikes', () => {
  const answer = bySci('Melospiza melodia');
  const settings = { ...DEFAULT_SETTINGS, difficulty: 'hard', choices: 4 };
  for (let i = 0; i < 50; i++) {
    const d = pickDistractors(answer, config, settings);
    assert.equal(d.length, 3);
    assert.ok(!d.some((x) => x.sci === answer.sci));
    const group = config.confusionGroups.find((g) => g.name.startsWith('Chimp')).species;
    assert.ok(d.every((x) => group.includes(x.sci)), d.map((x) => x.en).join(', '));
  }
});

test('medium mode stays in the same family or group', () => {
  const answer = bySci('Setophaga coronata');
  const settings = { ...DEFAULT_SETTINGS, difficulty: 'medium', choices: 4 };
  for (let i = 0; i < 50; i++) {
    const d = pickDistractors(answer, config, settings);
    assert.ok(d.every((x) => x.family === answer.family || x.group === answer.group));
  }
});

test('group filter limits answers and distractors', () => {
  const settings = { ...DEFAULT_SETTINGS, groups: ['Warblers'], choices: 4 };
  const recs = fakeRecordings();
  for (let i = 0; i < 30; i++) {
    const q = nextQuestion(config, recs, settings, {}, {});
    assert.equal(q.answer.group, 'Warblers');
    assert.equal(q.options.length, 4);
    assert.ok(q.options.every((o) => o.group === 'Warblers'));
    assert.ok(q.options.some((o) => o.sci === q.answer.sci));
  }
});

test('no recordings yields null, not a crash', () => {
  assert.equal(nextQuestion(config, [], DEFAULT_SETTINGS), null);
});

test('focus on misses asks weak species more', () => {
  const recs = fakeRecordings();
  const stats = Object.fromEntries(config.species.map((s) => [s.sci, { seen: 10, correct: 10 }]));
  stats['Junco hyemalis'] = { seen: 10, correct: 0 };
  let hits = 0;
  const N = 2000;
  for (let i = 0; i < N; i++) if (nextQuestion(config, recs, DEFAULT_SETTINGS, stats, {}).answer.sci === 'Junco hyemalis') hits++;
  assert.ok(hits / N > 3 / config.species.length, `junco rate ${hits / N}`);
});
