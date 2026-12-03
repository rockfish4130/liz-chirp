#!/usr/bin/env node
// Pulls candidate recordings from the xeno-canto API (v3) for every species in
// data/species.json and writes the best ones to data/recordings.json.
//
// Usage: XC_API_KEY=... node scripts/fetch-recordings.mjs
// The key must never be committed; in CI it comes from the XC_API_KEY secret.

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SPECIES_FILE = path.join(ROOT, 'data', 'species.json');
const OUT_FILE = path.join(ROOT, 'data', 'recordings.json');
const API = 'https://xeno-canto.org/api/3/recordings';
const USER_AGENT = 'LizChirp/1.0 (+https://github.com/rockfish4130/liz-chirp)';

// Rough box around the southern-central US + northern Mexico, searched first so
// regional recordings win; falls back to the whole US when that's too thin.
const NEAR_BOX = '24,-112,40,-84';
const WINTER_MONTHS = new Set([11, 12, 1, 2]);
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

function normalise(r, sp, region, maxLen) {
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
    rec: r.rec || '',
    lic: r.lic || '',
    url: r.url || `https://xeno-canto.org/${r.id}`,
    file: r.file,
    sono: (r.sono && (r.sono.med || r.sono.small)) || '',
    bg: Array.isArray(r.also) ? r.also.filter(Boolean).length : 0,
  };
}

function score(rec, wantWinter) {
  let s = QUALITY_SCORE[rec.q] * 3;
  if (wantWinter && rec.month && WINTER_MONTHS.has(rec.month)) s += 5;
  if (rec.distKm !== null) s += Math.max(0, 6 - rec.distKm / 300);
  if (rec.len <= 15) s += 2;
  else if (rec.len <= 30) s += 1;
  s -= Math.min(rec.bg, 3);
  return s + Math.random(); // small jitter so refreshes rotate in new clips
}

function pick(candidates, n, wantWinter) {
  // Keep variety: at most 3 clips from the same recordist.
  const sorted = candidates.map((c) => ({ c, s: score(c, wantWinter) })).sort((a, b) => b.s - a.s);
  const perRecordist = new Map();
  const out = [];
  for (const { c } of sorted) {
    const k = c.rec.toLowerCase();
    if ((perRecordist.get(k) || 0) >= 3) continue;
    perRecordist.set(k, (perRecordist.get(k) || 0) + 1);
    out.push(c);
    if (out.length >= n) break;
  }
  return out;
}

async function gather(baseQuery, sp, region, maxLen) {
  const seen = new Map();
  const add = (data) => {
    for (const r of data.recordings || []) {
      const n = normalise(r, sp, region, maxLen);
      if (n && !seen.has(n.id)) seen.set(n.id, n);
    }
  };
  add(await query(`${baseQuery} box:${NEAR_BOX}`));
  await sleep(700);
  if (seen.size < 40) {
    const first = await query(`${baseQuery} cnt:"united states"`);
    add(first);
    await sleep(700);
    if (seen.size < 40 && first.numPages > 1) {
      add(await query(`${baseQuery} cnt:"united states"`, 2));
      await sleep(700);
    }
  }
  return [...seen.values()];
}

async function fetchSpecies(sp, cfg, region) {
  const maxLen = cfg.maxLengthSec || 45;
  let base = `sp:"${sp.sci.toLowerCase()}" grp:birds`;
  let candidates = await gather(base, sp, region, maxLen);
  let note = '';
  if (candidates.length === 0 && sp.en) {
    // Scientific names drift between taxonomies; retry on the exact English name.
    base = `en:"=${sp.en.toLowerCase()}" grp:birds`;
    candidates = await gather(base, sp, region, maxLen);
    if (candidates.length) note = 'matched by English name';
  }
  const callish = candidates.filter((c) => c.kind === 'call' || c.kind === 'both');
  const songish = candidates.filter((c) => c.kind === 'song');
  const calls = pick(callish, cfg.callsPerSpecies ?? 12, true);
  const songs = pick(songish, cfg.songsPerSpecies ?? 6, false);
  return { recordings: [...calls, ...songs], candidates: candidates.length, note };
}

async function main() {
  const config = JSON.parse(await readFile(SPECIES_FILE, 'utf8'));
  const region = config.region || { lat: 30.27, lon: -97.74 };
  const cfg = config.fetch || {};
  const only = process.argv.slice(2); // optional: limit to given scientific names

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

  await writeFile(OUT_FILE, JSON.stringify(out, null, 1) + '\n');
  const failed = Object.values(out.species).filter((s) => s.error).length;
  console.log(`\nWrote ${out.recordings.length} recordings for ${targets.length} species${failed ? ` (${failed} failed)` : ''}.`);
  if (failed === targets.length && targets.length) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
