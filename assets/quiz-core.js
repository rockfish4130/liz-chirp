// Pure quiz logic (no DOM) so it can be unit-tested in Node.

export const WINTER_MONTHS = [11, 12, 1, 2];

export const DEFAULT_SETTINGS = {
  difficulty: 'medium', // easy | medium | hard
  soundType: 'calls', // calls | songs | both
  season: 'winter', // winter | any
  region: 'any', // near | any (near home cut too many species; scoring already favours nearby clips)
  nearKm: 1000,
  groups: null, // null = all groups
  choices: 4,
  focusMisses: true,
  autoplay: true,
  showSpectrogram: true,
};

export function speciesGroups(config) {
  return [...new Set(config.species.filter((s) => s.active !== false).map((s) => s.group || 'Other'))];
}

/** Species allowed by the group filter (used both as answers and as distractors). */
export function activeSpecies(config, settings) {
  const groups = settings.groups;
  return config.species.filter(
    (s) => s.active !== false && (!groups || groups.length === 0 || groups.includes(s.group || 'Other'))
  );
}

export function recordingMatches(rec, settings) {
  if (settings.soundType === 'calls' && rec.kind === 'song') return false;
  if (settings.soundType === 'songs' && rec.kind === 'call') return false;
  if (settings.season === 'winter' && rec.month && !WINTER_MONTHS.includes(rec.month)) return false;
  if (settings.region === 'near' && rec.distKm != null && rec.distKm > settings.nearKm) return false;
  return true;
}

/** Map sci -> recordings that pass the current filters, for species in the pool. */
export function eligibleRecordings(config, recordings, settings) {
  const pool = new Set(activeSpecies(config, settings).map((s) => s.sci));
  const bySpecies = new Map();
  for (const r of recordings) {
    if (!pool.has(r.sci) || !recordingMatches(r, settings)) continue;
    if (!bySpecies.has(r.sci)) bySpecies.set(r.sci, []);
    bySpecies.get(r.sci).push(r);
  }
  return bySpecies;
}

function genus(sci) {
  return String(sci).split(' ')[0];
}

/**
 * Similarity between the answer and a candidate distractor. Higher = more confusable.
 * Medium leans on taxonomy; hard adds the hand-curated sound-alike groups.
 */
export function similarity(a, b, config, difficulty) {
  if (difficulty === 'easy') return 0;
  let s = 0;
  const sameGenus = genus(a.sci) === genus(b.sci);
  const sameFamily = a.family && b.family && a.family === b.family;
  const sameGroup = (a.group || '') === (b.group || '');
  if (difficulty === 'medium') {
    if (sameFamily || sameGroup) s += 3;
    if (sameGenus) s += 1;
    return s;
  }
  // hard
  const groups = config.confusionGroups || [];
  if (groups.some((g) => g.species.includes(a.sci) && g.species.includes(b.sci))) s += 6;
  if (sameGenus) s += 3;
  if (sameFamily) s += 2;
  if (sameGroup) s += 1;
  return s;
}

export function pickDistractors(answer, config, settings, rand = Math.random) {
  const n = Math.max(1, (settings.choices || 4) - 1);
  const pool = activeSpecies(config, settings).filter((s) => s.sci !== answer.sci);
  // Fall back to every active species if the group filter leaves too few options.
  const wide = pool.length >= n ? pool : config.species.filter((s) => s.active !== false && s.sci !== answer.sci);
  if (settings.difficulty === 'easy') return shuffle(wide, rand).slice(0, n);

  // Rank by similarity with a little jitter so the same lineup doesn't repeat.
  const ranked = wide
    .map((s) => ({ s, score: similarity(answer, s, config, settings.difficulty) + rand() * 1.5 }))
    .sort((x, y) => y.score - x.score);
  return ranked.slice(0, n).map((x) => x.s);
}

export function shuffle(arr, rand = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function weightedPick(items, weights, rand) {
  const total = weights.reduce((a, b) => a + b, 0);
  let x = rand() * total;
  for (let i = 0; i < items.length; i++) {
    x -= weights[i];
    if (x <= 0) return items[i];
  }
  return items[items.length - 1];
}

/**
 * Choose the next question.
 * history: { recentSpecies: [sci], recentRecordings: [id] }
 * stats: { [sci]: { seen, correct } }
 */
export function nextQuestion(config, recordings, settings, stats = {}, history = {}, rand = Math.random) {
  const eligible = eligibleRecordings(config, recordings, settings);
  const speciesList = config.species.filter((s) => eligible.has(s.sci));
  if (speciesList.length === 0) return null;

  const recent = new Set((history.recentSpecies || []).slice(-Math.min(3, speciesList.length - 1)));
  const candidates = speciesList.filter((s) => !recent.has(s.sci));
  const list = candidates.length ? candidates : speciesList;

  const weights = list.map((s) => {
    if (!settings.focusMisses) return 1;
    const st = stats[s.sci];
    if (!st || st.seen === 0) return 1.5; // unseen species get a nudge
    const missRate = 1 - st.correct / st.seen;
    return 0.5 + missRate * 3;
  });
  const answer = weightedPick(list, weights, rand);

  const recs = eligible.get(answer.sci);
  const recentRecs = new Set(history.recentRecordings || []);
  const fresh = recs.filter((r) => !recentRecs.has(r.id));
  const recording = (fresh.length ? fresh : recs)[Math.floor(rand() * (fresh.length || recs.length))];

  const options = shuffle([answer, ...pickDistractors(answer, config, settings, rand)], rand);
  return { answer, recording, options };
}

export function summary(config, recordings, settings) {
  const eligible = eligibleRecordings(config, recordings, settings);
  let count = 0;
  for (const v of eligible.values()) count += v.length;
  return { species: eligible.size, recordings: count, poolSize: activeSpecies(config, settings).length };
}
