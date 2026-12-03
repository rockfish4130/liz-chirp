import test from 'node:test';
import assert from 'node:assert/strict';
import { parseGallery, seasonsFor } from '../scripts/fetch-photos.mjs';
import { photoFor } from '../assets/quiz-core.js';

// Trimmed copy of the All About Birds photo-gallery markup.
const html = `<div id="main_308764651"><img data-interchange="[https://www.allaboutbirds.org/guide/assets/photo/308764651-480px.jpg, extra-small]" alt="x"><div class="annotation-txt"><h5>Adult male (Myrtle)</h5><p>desc</p><a href="https://macaulaylibrary.org/photo/168328261?x=1"><span>© Ezra Staengl / Macaulay Library</span></a><span>Ohio, May 12, 2019</span></div></div><div id="main_613265514"><img data-interchange="[https://www.allaboutbirds.org/guide/assets/photo/613265514-480px.jpg, small]" alt="y"><div class="annotation-txt"><h5>Nonbreeding adult/immature</h5><p>d</p><a href="https://macaulaylibrary.org/photo/328887011"><span>© Liam Singh / Macaulay Library</span></a><span>British Columbia, October 20, 2021</span></div></div><div id="main_464861"><div class="video-responsive"><iframe src="x"></iframe></div></div>`;

test('parses the gallery', () => {
  const p = parseGallery(html);
  assert.equal(p.length, 2);
  assert.deepEqual(p[0], { id: '308764651', cap: 'Adult male (Myrtle)', credit: 'Ezra Staengl', where: 'Ohio', date: 'May 12, 2019', month: 5, ml: 'https://macaulaylibrary.org/photo/168328261' });
  assert.equal(p[1].where, 'British Columbia');
});

test('season tagging', () => {
  assert.deepEqual(seasonsFor('Nonbreeding adult', 5), ['winter', 'fall']);
  assert.deepEqual(seasonsFor('Breeding adult', 1), ['spring', 'summer']);
  assert.deepEqual(seasonsFor('Adult', 12), ['winter', 'fall']);
  assert.deepEqual(seasonsFor('Adult', 6), ['summer', 'spring']);
});

test('photoFor prefers seasonal adults', () => {
  const photos = { species: { X: { photos: [
    { id: '1', cap: 'Breeding adult', seasons: ['spring', 'summer'] },
    { id: '2', cap: 'Nonbreeding adult', seasons: ['winter', 'fall'] },
    { id: '3', cap: 'Immature', seasons: ['winter', 'fall'] },
  ] } } };
  for (let i = 0; i < 20; i++) assert.equal(photoFor(photos, 'X', 'winter').id, '2');
  assert.equal(photoFor(photos, 'X', 'summer').id, '1');
  assert.match(photoFor(photos, 'X', 'any').src, /allaboutbirds\.org\/guide\/assets\/photo\/[12]-720px\.jpg$/);
  assert.equal(photoFor(photos, 'Y', 'winter'), null);
});
