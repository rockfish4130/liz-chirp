#!/usr/bin/env node
// Pulls candidate recordings from the xeno-canto API (v3) for every species in a
// deck's species.json and writes the best ones to that deck's recordings.json.
//
// Usage: XC_API_KEY=... node scripts/fetch-recordings.mjs [--deck <id>] [scientific names...]
//   no --deck: every deck in data/decks.json; names: only refetch those species.
// The key must never be committed; in CI it comes from the XC_API_KEY secret.

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { SEASONS, inRegion, stateFromLocality } from '../assets/quiz-core.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const API = 'https://xeno-canto.org/api/3/recordings';
const USER_AGENT = 'LizChirp/1.0 (+https://github.com/rockfish4130/liz-chirp)';

// Clips are picked per region x season bucket so every filter combination in the
// quiz has something to play. Decks can override both lists in species.json `fetch`.
// Defaults (US decks): search the US only; Texas gets its own bucket so local clips are favoured.
const DEFAULT_QUERIES = ['cnt:"united states"'];
const DEFAULT_BUCKETS = ['texas', 'southeast', 'southwest', 'midwest', 'northeast', 'west', 'us'];
const BUCKET_SEASONS = ['winter', 'spring', 'summer', 'fall'];
const QUALITY_SCORE = { A: 4, B: 3, C: 1 };

const key = process.env.XC_API_KEY;
if (!key) {
  console.error('XC_API_KEY is not set. Add it as a repository secret (or export it locally).');
  process.exit(1);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function query(q, page = 1) {
  const url = `${API}?query=${encodeURIComponent(q)}&key=${encodeURIComponent(key)}&per_page=500&page=${page}`;
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } });
    if (res.ok) return res.json();
    const body = await res.text();
    if (res.status >= 500 || res.status === 429) {
      await sleep(2000 * attempt);
      continue;
    }
    throw new Error(`xeno-canto ${res.status} for ${q}: ${body.slice(0, 300)}`);
  }
  throw new Error(`xeno-canto kept failing for ${q}`);
}

function lengthSec(len) {
  if (!len) return Infinity;
  const parts = String(len).split(':').map(Number);
  return parts.reduce((acc, n) => acc * 60 + n, 0);
}

function classify(type) {
  const t = String(type || '').toLowerCase();
  const call = /call|chip|alarm|contact|flight|scold|chatter|tsip|seet|chuck|rattle/.test(t);
  const song = /song/.test(t);
  if (call && song) return 'both';
  if (song) return 'song';
  if (call) return 'call';
  return null;
}

function distanceKm(lat1, lon1, lat2, lon2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(a));
}

function normalise(r, sp, region, maxLen, usOnly) {
  if (!r.file || r.file === 'restricted_species') return null;
  if (r.status && r.status !== 'identified') return null;
  if (!QUALITY_SCORE[r.q]) return null;
  const kind = classify(r.type);
  if (!kind) return null;
  const len = lengthSec(r.length);
  if (len > maxLen) return null;
  const lat = parseFloat(r.lat);
  const lon = parseFloat(r.lon ?? r.lng);
  const month = r.date ? Number(String(r.date).slice(5, 7)) || null : null;
  const dist = Number.isFinite(lat) && Number.isFinite(lon) ? distanceKm(region.lat, region.lon, lat, lon) : null;
  const cnt = String(r.cnt || '');
  if (usOnly && !/united states/i.test(cnt)) return null;
  return {
    id: r.id,
    sci: sp.sci,
    kind,
    type: r.type,
    q: r.q,
    len,
    month,
    date: r.date || '',
    loc: r.loc || '',
    cnt: r.cnt || '',
    distKm: dist === null ? null : Math.round(dist),
    st: stateFromLocality(r.loc),
    lat: Number.isFinite(lat) ? Math.round(lat * 100) / 100 : null,
    lon: Number.isFinite(lon) ? Math.round(lon * 100) / 100 : null,
    rec: r.rec || '',
    lic: r.lic || '',
    url: r.url || `https://xeno-canto.org/${r.id}`,
    file: r.file,
    sono: (r.sono && (r.sono.med || r.sono.small)) || '',
    bg: Array.isArray(r.also) ? r.also.filter(Boolean).length : 0,
  };
}

function score(rec) {
  let s = QUALITY_SCORE[rec.q] * 3;
  if (rec.distKm !== null) s += Math.max(0, 4 - rec.distKm / 400);
  if (rec.len <= 15) s += 2;
  else if (rec.len <= 30) s += 1;
  s -= Math.min(rec.bg, 3);
  return s + Math.random() * 2; // jitter so refreshes rotate in new clips
}

function inBucket(rec, regionKey, seasonKey) {
  const months = SEASONS[seasonKey].months;
  return inRegion(rec, regionKey) && (!months || months.includes(rec.month));
}

/** Top clips per region x season bucket, plus the best overall, max 3 per recordist per bucket. */
function pick(candidates, perBucket, overall, buckets) {
  const scored = candidates.map((c) => ({ c, s: score(c) })).sort((a, b) => b.s - a.s).map((x) => x.c);
  const chosen = new Map();
  const take = (list, n) => {
    const perRec = new Map();
    let got = 0;
    for (const c of list) {
      if (got >= n) break;
      const k = c.rec.toLowerCase();
      if ((perRec.get(k) || 0) >= 2) continue;
      perRec.set(k, (perRec.get(k) || 0) + 1);
      chosen.set(c.id, c);
      got++;
    }
  };
  for (const r of buckets) for (const se of BUCKET_SEASONS) take(scored.filter((c) => inBucket(c, r, se)), perBucket);
  take(scored, overall);
  return [...chosen.values()];
}

/**
 * Search each geographic query in order (e.g. Puerto Rico, then the Caribbean, then anywhere).
 * Later queries only run while there are fewer than 40 candidates, and fetch one page.
 */
async function gather(baseQuery, sp, ctx, maxPages) {
  const seen = new Map();
  for (const [i, geo] of ctx.queries.entries()) {
    if (i > 0 && seen.size >= 40) break;
    const limit = i === 0 ? maxPages : 1;
    let page = 1;
    let pages = 1;
    do {
      const data = await query(`${baseQuery}${geo ? ' ' + geo : ''}`, page);
      pages = data.numPages || 1;
      for (const r of data.recordings || []) {
        const n = normalise(r, sp, ctx.region, ctx.maxLen, ctx.usOnly);
        if (n && !seen.has(n.id)) seen.set(n.id, n);
      }
      page++;
      await sleep(600);
    } while (page <= Math.min(pages, limit));
  }
  return [...seen.values()];
}

async function fetchSpecies(sp, cfg, region) {
  const perBucket = cfg.clipsPerBucket ?? 2;
  const ctx = {
    region,
    maxLen: cfg.maxLengthSec || 45,
    queries: cfg.queries || DEFAULT_QUERIES,
    usOnly: !cfg.queries,
  };
  const buckets = cfg.buckets || DEFAULT_BUCKETS;
  let note = '';
  const collect = async (taxon) => {
    let calls = [];
    let songs = [];
    try {
      calls = await gather(`${taxon} type:call`, sp, ctx, 4);
      songs = await gather(`${taxon} type:song`, sp, ctx, 2);
    } catch (err) {
      // If the type tag is rejected, fall back to an untyped search and sort by the type field.
      const all = await gather(taxon, sp, ctx, 4);
      calls = all;
      songs = all;
      note = `type search failed (${err.message.slice(0, 60)})`;
    }
    return { calls, songs };
  };
  let { calls, songs } = await collect(`sp:"${sp.sci.toLowerCase()}" grp:birds`);
  // Older/other taxonomies (e.g. a split species still filed under its parent on xeno-canto).
  for (const alt of sp.altSci || []) {
    if (calls.length + songs.length) break;
    ({ calls, songs } = await collect(`sp:"${alt.toLowerCase()}" grp:birds`));
    // The parent name covers other islands' birds too, so keep only the deck's home region.
    const home = (cfg.buckets || [])[0];
    if (home) {
      calls = calls.filter((c) => inRegion(c, home));
      songs = songs.filter((c) => inRegion(c, home));
    }
    if (calls.length + songs.length) note = `matched as ${alt}`;
  }
  if (calls.length + songs.length === 0 && sp.en) {
    // Scientific names drift between taxonomies; retry on the exact English name.
    ({ calls, songs } = await collect(`en:"=${sp.en.toLowerCase()}" grp:birds`));
    if (calls.length + songs.length) note = 'matched by English name';
  }
  const callPool = calls.filter((c) => c.kind === 'call' || c.kind === 'both');
  const songPool = songs.filter((c) => c.kind === 'song');
  const pickedCalls = pick(callPool, perBucket, cfg.callsPerSpecies ?? 12, buckets);
  const pickedSongs = pick(songPool, Math.max(1, perBucket - 1), cfg.songsPerSpecies ?? 6, buckets);
  return { recordings: [...pickedCalls, ...pickedSongs], candidates: callPool.length + songPool.length, note };
}

function parseArgs(argv) {
  const args = { deck: null, only: [] };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--deck') args.deck = argv[++i];
    else args.only.push(argv[i]);
  }
  return args;
}

async function main() {
  const { deck, only } = parseArgs(process.argv.slice(2));
  const index = JSON.parse(await readFile(path.join(ROOT, 'data', 'decks.json'), 'utf8'));
  const ids = deck ? [deck] : index.decks.map((d) => d.id);
  let allFailed = true;
  for (const id of ids) {
    console.log(`\n=== Deck: ${id} ===`);
    if (await runDeck(id, only)) allFailed = false;
  }
  if (allFailed) process.exit(1);
}

/** Returns false only if every species in the deck failed. */
async function runDeck(deckId, only) {
  const dir = path.join(ROOT, 'data', 'decks', deckId);
  const SPECIES_FILE = path.join(dir, 'species.json');
  const OUT_FILE = path.join(dir, 'recordings.json');
  const config = JSON.parse(await readFile(SPECIES_FILE, 'utf8'));
  const region = config.region || { lat: 30.27, lon: -97.74 };
  const cfg = config.fetch || {};

  let previous = { species: {}, recordings: [] };
  try {
    previous = JSON.parse(await readFile(OUT_FILE, 'utf8'));
  } catch {}

  const out = { generated: new Date().toISOString(), species: {}, recordings: [] };
  const targets = config.species.filter((s) => s.active !== false);

  for (const sp of targets) {
    if (only.length && !only.includes(sp.sci)) {
      out.species[sp.sci] = previous.species?.[sp.sci] || { en: sp.en, calls: 0, songs: 0 };
      out.recordings.push(...(previous.recordings || []).filter((r) => r.sci === sp.sci));
      continue;
    }
    process.stdout.write(`${sp.en} (${sp.sci}) … `);
    try {
      const { recordings, candidates, note } = await fetchSpecies(sp, cfg, region);
      const calls = recordings.filter((r) => r.kind !== 'song').length;
      const songs = recordings.length - calls;
      out.species[sp.sci] = { en: sp.en, calls, songs, candidates, ...(note ? { note } : {}) };
      out.recordings.push(...recordings);
      console.log(`${calls} calls, ${songs} songs (from ${candidates})`);
    } catch (err) {
      console.log(`FAILED: ${err.message}`);
      // Keep last good data rather than wiping the species out.
      const old = (previous.recordings || []).filter((r) => r.sci === sp.sci);
      out.species[sp.sci] = { en: sp.en, calls: old.filter((r) => r.kind !== 'song').length, songs: old.filter((r) => r.kind === 'song').length, error: err.message.slice(0, 200) };
      out.recordings.push(...old);
    }
  }

  // One recording per line keeps the file diffable without bloating it.
  const body =
    `{\n"generated": ${JSON.stringify(out.generated)},\n"species": ${JSON.stringify(out.species)},\n"recordings": [\n` +
    out.recordings.map((r) => JSON.stringify(r)).join(',\n') +
    '\n]}\n';
  await writeFile(OUT_FILE, body);
  const failed = Object.values(out.species).filter((s) => s.error).length;
  console.log(`\nWrote ${out.recordings.length} recordings for ${targets.length} species${failed ? ` (${failed} failed)` : ''}.`);
  return !(failed === targets.length && targets.length);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
