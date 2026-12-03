// Pure quiz logic (no DOM) so it can be unit-tested in Node and shared with the fetch script.

export const SEASONS = {
  winter: { label: 'Winter (Nov–Feb)', months: [11, 12, 1, 2] },
  spring: { label: 'Spring migration (Mar–May)', months: [3, 4, 5] },
  summer: { label: 'Summer (Jun–Aug)', months: [6, 7, 8] },
  fall: { label: 'Fall migration (Sep–Oct)', months: [9, 10] },
  any: { label: 'Any time', months: null },
};

const SOUTHEAST = ['LA', 'AR', 'MS', 'AL', 'GA', 'FL', 'SC', 'NC', 'TN', 'KY', 'VA', 'WV', 'MD', 'DE', 'DC'];
const SOUTHWEST = ['TX', 'OK', 'NM', 'AZ'];
const MIDWEST = ['OH', 'IN', 'IL', 'MI', 'WI', 'MN', 'IA', 'MO', 'ND', 'SD', 'NE', 'KS'];
const NORTHEAST = ['ME', 'NH', 'VT', 'MA', 'RI', 'CT', 'NY', 'NJ', 'PA'];
const WEST = ['MT', 'ID', 'WY', 'CO', 'UT', 'NV', 'CA', 'OR', 'WA', 'AK', 'HI', 'NM', 'AZ'];

// Caribbean countries/territories as xeno-canto names them (matched case-insensitively).
const CARIBBEAN = [
  'Puerto Rico', 'Dominican Republic', 'Haiti', 'Jamaica', 'Cuba', 'Bahamas', 'Cayman Islands', 'Turks and Caicos Islands',
  'British Virgin Islands', 'United States Virgin Islands', 'Virgin Islands', 'Anguilla', 'Saint Martin', 'Sint Maarten',
  'Saint Barthélemy', 'Antigua and Barbuda', 'Saint Kitts and Nevis', 'Montserrat', 'Guadeloupe', 'Dominica', 'Martinique',
  'Saint Lucia', 'Saint Vincent and the Grenadines', 'Barbados', 'Grenada', 'Trinidad and Tobago', 'Aruba', 'Curaçao', 'Bonaire',
  // xeno-canto's own spellings
  'St Lucia', 'St Vincent & Grenadines', 'St Kitts & Nevis', 'Antigua & Barbuda', 'Trinidad & Tobago', 'Turks & Caicos Islands',
  'US Virgin Islands', 'Virgin Islands (USA)', 'Virgin Islands (UK)', 'St Barthélemy', 'St Martin',
];

// Southern US = US Census "South" plus New Mexico and Arizona.
// A region is matched by US state (`states`), by country (`countries`), or not at all (both null).
export const REGIONS = {
  texas: { label: 'Texas only', states: ['TX'] },
  south: { label: 'Southern US', states: [...SOUTHEAST, ...SOUTHWEST] },
  southeast: { label: 'Southeast', states: SOUTHEAST },
  southwest: { label: 'Southwest (TX, OK, NM, AZ)', states: SOUTHWEST },
  midwest: { label: 'Midwest', states: MIDWEST },
  northeast: { label: 'Northeast', states: NORTHEAST },
  west: { label: 'West', states: WEST },
  us: { label: 'Anywhere in US', states: null },
  pr: { label: 'Puerto Rico', countries: ['Puerto Rico'], states: ['PR'] },
  caribbean: { label: 'Caribbean', countries: CARIBBEAN, states: ['PR'] },
  anywhere: { label: 'Anywhere', states: null, countries: null },
};

/** Region keys offered when a deck doesn't list its own (the original US set). */
export const US_REGION_KEYS = ['texas', 'south', 'southeast', 'southwest', 'midwest', 'northeast', 'west', 'us'];

export function deckRegions(deck) {
  return (deck?.regions || US_REGION_KEYS).filter((k) => REGIONS[k]);
}

/** Does a recording (with `st` and `cnt`) fall inside a region? */
export function inRegion(rec, regionKey) {
  const r = REGIONS[regionKey];
  if (!r) return true;
  if (r.countries) {
    const cnt = String(rec.cnt || '').toLowerCase();
    return r.countries.some((c) => c.toLowerCase() === cnt) || (r.states || []).includes(rec.st);
  }
  return !r.states || r.states.includes(rec.st);
}

export const STATES = {
  Alabama: 'AL', Alaska: 'AK', Arizona: 'AZ', Arkansas: 'AR', California: 'CA', Colorado: 'CO', Connecticut: 'CT',
  Delaware: 'DE', 'District of Columbia': 'DC', Florida: 'FL', Georgia: 'GA', Hawaii: 'HI', Idaho: 'ID', Illinois: 'IL',
  Indiana: 'IN', Iowa: 'IA', Kansas: 'KS', Kentucky: 'KY', Louisiana: 'LA', Maine: 'ME', Maryland: 'MD',
  Massachusetts: 'MA', Michigan: 'MI', Minnesota: 'MN', Mississippi: 'MS', Missouri: 'MO', Montana: 'MT',
  Nebraska: 'NE', Nevada: 'NV', 'New Hampshire': 'NH', 'New Jersey': 'NJ', 'New Mexico': 'NM', 'New York': 'NY',
  'North Carolina': 'NC', 'North Dakota': 'ND', Ohio: 'OH', Oklahoma: 'OK', Oregon: 'OR', Pennsylvania: 'PA',
  'Puerto Rico': 'PR', 'Rhode Island': 'RI', 'South Carolina': 'SC', 'South Dakota': 'SD', Tennessee: 'TN', Texas: 'TX', Utah: 'UT',
  Vermont: 'VT', Virginia: 'VA', Washington: 'WA', 'West Virginia': 'WV', Wisconsin: 'WI', Wyoming: 'WY',
};

/** Best-effort US state code from a xeno-canto locality string like "Bastrop County, Texas". */
export function stateFromLocality(loc) {
  const text = String(loc || '');
  let best = null;
  let bestPos = -1;
  for (const [name, code] of Object.entries(STATES)) {
    const re = new RegExp(`\\b${name}\\b`, 'g');
    let m;
    while ((m = re.exec(text))) {
      // "West Virginia" also contains "Virginia"; prefer the longer, later match.
      if (m.index > bestPos || (m.index === bestPos && name.length > (best?.name.length || 0))) {
        best = { name, code };
        bestPos = m.index;
      }
    }
  }
  if (best) {
    if (best.name === 'Virginia' && /West Virginia/.test(text)) return 'WV';
    if (best.name === 'Washington' && /Washington,?\s*D\.?C/.test(text)) return 'DC';
    return best.code;
  }
  const abbr = text.match(/,\s*([A-Z]{2})(?:\s|,|$)/);
  if (abbr && Object.values(STATES).includes(abbr[1])) return abbr[1];
  return null;
}

export const DEFAULT_SETTINGS = {
  difficulty: 'medium', // easy | medium | hard
  soundType: 'calls', // calls | songs | both
  season: 'winter', // key of SEASONS
  region: 'south', // key of REGIONS
  groups: null, // null = all groups
  choices: 4,
  focusMisses: true,
  autoplay: true,
  showSpectrogram: true,
};

/** A deck's defaults: DEFAULT_SETTINGS overlaid with species.json `defaults`. */
export function deckDefaults(deck) {
  return { ...DEFAULT_SETTINGS, ...(deck?.defaults || {}) };
}

/** Merge saved settings over the deck's defaults, dropping values that no longer exist or don't apply to the deck. */
export function normaliseSettings(saved = {}, deck = null) {
  const defaults = deckDefaults(deck);
  const s = { ...defaults, ...saved };
  if (!SEASONS[s.season]) s.season = defaults.season;
  if (!deckRegions(deck).includes(s.region)) s.region = defaults.region;
  delete s.nearKm;
  return s;
}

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
  const months = SEASONS[settings.season]?.months;
  if (months && !months.includes(rec.month)) return false;
  return inRegion(rec, settings.region);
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

export const AAB_PHOTO = (id, size = 720) => `https://www.allaboutbirds.org/guide/assets/photo/${id}-${size}px.jpg`;

/**
 * Pick a photo for a species, preferring ones that match the season's plumage.
 * photos.json: { species: { [sci]: { slug, photos: [{ id, cap, credit, where, date, seasons, ml }] } } }
 */
export function photoFor(photos, sci, season, rand = Math.random) {
  const entry = photos?.species?.[sci];
  if (entry && !entry.photos) return legacyPhoto(entry, season, rand);
  const list = entry?.photos || [];
  if (!list.length) return null;
  const adults = list.filter((p) => !/immature|juvenile/i.test(p.cap));
  const pools =
    season && season !== 'any'
      ? [adults.filter((p) => p.seasons?.includes(season)), list.filter((p) => p.seasons?.includes(season)), adults, list]
      : [adults, list];
  const pool = pools.find((p) => p.length);
  const p = pool[Math.floor(rand() * pool.length)];
  return { ...p, src: p.src || AAB_PHOTO(p.id, 720) };
}

// Older photos.json (iNaturalist): { [season]: [{ src, credit, obs }] }
function legacyPhoto(entry, season, rand) {
  const keys = Object.keys(SEASONS).filter((k) => SEASONS[k].months);
  const order = season && entry[season]?.length ? [season, ...keys] : shuffle(keys, rand);
  for (const k of order) {
    const list = entry[k] || [];
    if (list.length) {
      const p = list[Math.floor(rand() * list.length)];
      return { ...p, cap: '', credit: p.credit, ml: p.obs };
    }
  }
  return null;
}
