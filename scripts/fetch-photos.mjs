#!/usr/bin/env node
// Collects the captioned photo gallery for each species from the Cornell Lab's
// All About Birds (photos © the photographers / Macaulay Library) and writes
// data/photos.json. Images are not copied: the app links to them on All About
// Birds and credits each photographer.
// Species without an All About Birds page keep whatever photos they already have
// (e.g. ones collected from eBird by hand; see docs/OPERATIONS.md).
// Usage: node scripts/fetch-photos.mjs [--deck <id>]   (no --deck: every deck)

import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { STATES } from '../assets/quiz-core.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = 'https://www.allaboutbirds.org/guide';
const USER_AGENT = 'Mozilla/5.0 (compatible; LizChirp/1.0; +https://github.com/rockfish4130/liz-chirp)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PROVINCES = ['Alberta', 'British Columbia', 'Manitoba', 'New Brunswick', 'Newfoundland and Labrador', 'Nova Scotia', 'Ontario', 'Prince Edward Island', 'Quebec', 'Saskatchewan', 'Yukon', 'Northwest Territories', 'Nunavut'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SEASON_OF_MONTH = { 11: 'winter', 12: 'winter', 1: 'winter', 2: 'winter', 3: 'spring', 4: 'spring', 5: 'spring', 6: 'summer', 7: 'summer', 8: 'summer', 9: 'fall', 10: 'fall' };

export function slugFor(sp) {
  if (sp.soundsUrl) {
    const m = sp.soundsUrl.match(/\/guide\/([^/]+)\//);
    if (m) return m[1];
  }
  return sp.en.replace(/'/g, '').replace(/ /g, '_');
}

const decode = (s) =>
  s.replace(/&amp;/g, '&').replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/<[^>]+>/g, '').trim();

/** Which seasons a photo represents, from its caption and the month it was taken. */
export function seasonsFor(cap, month) {
  const c = cap.toLowerCase();
  if (/nonbreeding|winter/.test(c)) return ['winter', 'fall'];
  if (/\bbreeding\b/.test(c)) return ['spring', 'summer'];
  if (/immature/.test(c) && !/adult/.test(c)) return ['fall', 'winter'];
  if (month) {
    const s = SEASON_OF_MONTH[month];
    // Most adults look much the same either side of a season boundary.
    const near = { winter: ['winter', 'fall'], spring: ['spring', 'summer'], summer: ['summer', 'spring'], fall: ['fall', 'winter'] };
    return near[s];
  }
  return ['winter', 'spring', 'summer', 'fall'];
}

export function parseGallery(html) {
  const out = [];
  const blocks = html.split(/<div id="main_/).slice(1);
  for (const block of blocks) {
    const id = (block.match(/^(\d+)"/) || [])[1];
    if (!id || !/data-interchange=/.test(block.slice(0, 600))) continue; // videos etc.
    const body = block.slice(0, 4000);
    const cap = decode((body.match(/<h[35][^>]*>([\s\S]*?)<\/h[35]>/) || [])[1] || '');
    const credit = decode((body.match(/<span>\s*©\s*([\s\S]*?)<\/span>/) || [])[1] || '').replace(/\s*\/\s*Macaulay Library$/, '');
    const spans = [...body.matchAll(/<span>([\s\S]*?)<\/span>/g)].map((m) => decode(m[1]));
    const wd = spans.find((s) => /\d{4}$/.test(s) && !s.startsWith('©')) || '';
    const ml = (body.match(/href="(https:\/\/macaulaylibrary\.org\/(?:photo|asset)\/\d+)/) || [])[1] || '';
    const dm = wd.match(/^(.*),\s*([A-Z][a-z]+) (\d{1,2}), (\d{4})$/);
    const where = dm ? dm[1].trim() : wd;
    const month = dm ? MONTHS.indexOf(dm[2]) + 1 : null;
    out.push({ id, cap, credit, where, date: dm ? `${dm[2]} ${dm[3]}, ${dm[4]}` : '', month, ml });
  }
  return out;
}

function usable(p) {
  return !/habitat|flock|nest|egg|chick|range|map/i.test(p.cap) && !/juvenile/i.test(p.cap);
}
function northAmerican(p) {
  return Object.keys(STATES).some((s) => p.where.includes(s)) || PROVINCES.some((s) => p.where.includes(s)) || !p.where;
}

async function main() {
  const argv = process.argv.slice(2);
  const i = argv.indexOf('--deck');
  const index = JSON.parse(await readFile(path.join(ROOT, 'data', 'decks.json'), 'utf8'));
  const ids = i >= 0 ? [argv[i + 1]] : index.decks.map((d) => d.id);
  let anyOk = false;
  for (const id of ids) {
    console.log(`\n=== Deck: ${id} ===`);
    if (await runDeck(id)) anyOk = true;
  }
  if (!anyOk) process.exit(1);
}

async function runDeck(deckId) {
  const dir = path.join(ROOT, 'data', 'decks', deckId);
  const SPECIES_FILE = path.join(dir, 'species.json');
  const OUT_FILE = path.join(dir, 'photos.json');
  const config = JSON.parse(await readFile(SPECIES_FILE, 'utf8'));
  let previous = { species: {} };
  try {
    previous = JSON.parse(await readFile(OUT_FILE, 'utf8'));
  } catch {}
  const out = { generated: new Date().toISOString(), source: previous.source || 'All About Birds', species: {} };
  let failures = 0;
  const targets = config.species.filter((s) => s.active !== false);

  for (const sp of targets) {
    const slug = slugFor(sp);
    process.stdout.write(`${sp.en} … `);
    try {
      const res = await fetch(`${BASE}/${slug}/photo-gallery`, { headers: { 'User-Agent': USER_AGENT, Accept: 'text/html' } });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const all = parseGallery(await res.text());
      if (!all.length) throw new Error('no photos found on page');
      let keep = all.filter((p) => usable(p) && northAmerican(p));
      if (keep.length < 3) keep = all.filter(usable);
      if (!keep.length) keep = all;
      out.species[sp.sci] = {
        slug,
        photos: keep.map(({ month, ...p }) => ({ ...p, seasons: seasonsFor(p.cap, month) })),
      };
      console.log(`${keep.length} of ${all.length} photos`);
    } catch (err) {
      failures++;
      console.log(`FAILED: ${err.message}`);
      if (previous.species?.[sp.sci]?.photos) out.species[sp.sci] = previous.species[sp.sci];
    }
    await sleep(800);
  }
  if (failures === targets.length) {
    console.error('Every species failed; leaving photos.json unchanged.');
    return false;
  }
  await writeFile(OUT_FILE, JSON.stringify(out) + '\n');
  console.log(`Wrote photos for ${Object.keys(out.species).length} species.`);
  return true;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
