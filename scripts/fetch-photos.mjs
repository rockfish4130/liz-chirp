#!/usr/bin/env node
// Picks seasonal photos for each species from iNaturalist (research-grade, adult,
// US, Creative Commons licensed) and writes data/photos.json.
// No API key needed. Usage: node scripts/fetch-photos.mjs

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { SEASONS } from '../assets/quiz-core.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SPECIES_FILE = path.join(ROOT, 'data', 'species.json');
const OUT_FILE = path.join(ROOT, 'data', 'photos.json');
const API = 'https://api.inaturalist.org/v1';
const USER_AGENT = 'LizChirp/1.0 (+https://github.com/rockfish4130/liz-chirp)';
const PER_SEASON = 4;
const US_PLACE_ID = 1;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' } });
    if (res.ok) return res.json();
    if (res.status === 429 || res.status >= 500) {
      await sleep(5000 * attempt);
      continue;
    }
    throw new Error(`iNaturalist ${res.status} for ${url}`);
  }
  throw new Error(`iNaturalist kept failing for ${url}`);
}

async function resolveTaxonId(sp) {
  const byName = await get(`${API}/taxa?q=${encodeURIComponent(sp.sci)}&rank=species&per_page=5`);
  const exact = byName.results.find((t) => t.name.toLowerCase() === sp.sci.toLowerCase());
  if (exact) return exact.id;
  await sleep(1100);
  // Scientific names drift; fall back to the English name.
  const byEn = await get(`${API}/taxa?q=${encodeURIComponent(sp.en)}&rank=species&per_page=5`);
  const hit = byEn.results.find((t) => (t.preferred_common_name || '').toLowerCase() === sp.en.toLowerCase());
  return hit ? hit.id : null;
}

async function seasonPhotos(taxonId, months, adultsOnly) {
  const params = new URLSearchParams({
    taxon_id: taxonId,
    quality_grade: 'research',
    photos: 'true',
    photo_license: 'cc-by,cc-by-nc,cc0',
    place_id: US_PLACE_ID,
    order_by: 'votes',
    per_page: '30',
  });
  if (months) params.set('month', months.join(','));
  if (adultsOnly) {
    params.set('term_id', '1'); // Life Stage
    params.set('term_value_id', '2'); // Adult
  }
  const data = await get(`${API}/observations?${params}`);
  const out = [];
  const seenUsers = new Set();
  for (const o of data.results || []) {
    const p = (o.photos || []).find((ph) => ['cc-by', 'cc-by-nc', 'cc0'].includes(ph.license_code));
    if (!p || !p.url) continue;
    const user = o.user?.login || '';
    if (seenUsers.has(user)) continue; // variety of photographers
    seenUsers.add(user);
    const sex = (o.annotations || []).find((a) => a.controlled_attribute_id === 9);
    out.push({
      src: p.url.replace('/square.', '/medium.'),
      thumb: p.url.replace('/square.', '/small.'),
      credit: p.attribution,
      obs: `https://www.inaturalist.org/observations/${o.id}`,
      date: o.observed_on || '',
      place: o.place_guess || '',
      sex: sex ? (sex.controlled_value_id === 11 ? 'male' : sex.controlled_value_id === 10 ? 'female' : '') : '',
    });
    if (out.length >= PER_SEASON) break;
  }
  return out;
}

async function main() {
  const config = JSON.parse(await readFile(SPECIES_FILE, 'utf8'));
  let previous = { species: {} };
  try {
    previous = JSON.parse(await readFile(OUT_FILE, 'utf8'));
  } catch {}
  const out = { generated: new Date().toISOString(), source: 'iNaturalist', species: {} };
  const seasonKeys = Object.keys(SEASONS).filter((k) => SEASONS[k].months);

  for (const sp of config.species.filter((s) => s.active !== false)) {
    process.stdout.write(`${sp.en} … `);
    try {
      const taxonId = await resolveTaxonId(sp);
      await sleep(1100);
      if (!taxonId) throw new Error('taxon not found');
      const entry = { taxonId };
      for (const season of seasonKeys) {
        let photos = await seasonPhotos(taxonId, SEASONS[season].months, true);
        await sleep(1100);
        if (photos.length < 2) {
          photos = photos.concat(await seasonPhotos(taxonId, SEASONS[season].months, false)).slice(0, PER_SEASON);
          await sleep(1100);
        }
        entry[season] = photos;
      }
      out.species[sp.sci] = entry;
      console.log(seasonKeys.map((k) => `${k} ${entry[k].length}`).join(', '));
    } catch (err) {
      console.log(`FAILED: ${err.message}`);
      if (previous.species?.[sp.sci]) out.species[sp.sci] = previous.species[sp.sci];
    }
  }
  await writeFile(OUT_FILE, JSON.stringify(out) + '\n');
  console.log(`Wrote photos for ${Object.keys(out.species).length} species.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
