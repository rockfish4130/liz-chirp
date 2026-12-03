# Architecture

Static site, no build. The browser loads `index.html` → `assets/app.js` (ES module) → `assets/quiz-core.js`, then fetches three JSON files from `data/`. Everything else (audio, photos, sonograms) is loaded straight from xeno-canto and All About Birds.

```
              ┌──────────── GitHub Actions (update-and-deploy.yml) ────────────┐
species.json ─┤ fetch-recordings.mjs ──► recordings.json   (xeno-canto API v3)  │
  (edited by  │ fetch-photos.mjs ──────► photos.json      (All About Birds; 403 │
  admin page) │                                            from Actions)        │
              └──────────────────────► deploy to GitHub Pages ─────────────────┘
browser: index.html + app.js + quiz-core.js + data/*.json
         audio ◄── xeno-canto · photos ◄── allaboutbirds.org · sonograms ◄── xeno-canto
```

## Modules

### `assets/quiz-core.js` (pure, testable)
No DOM access. Imported by the browser, `scripts/*.mjs` and `tests/*`. Exports:

| Export | Purpose |
| --- | --- |
| `SEASONS` | `winter` Nov–Feb, `spring` Mar–May, `summer` Jun–Aug, `fall` Sep–Oct, `any`. Each has `label` and `months` (null for `any`). |
| `REGIONS` | `texas`, `south` (Census South + NM + AZ, default), `southeast`, `southwest`, `midwest`, `northeast`, `west`, `us`. Each has `label` and `states` (2-letter codes; null = all US). |
| `STATES`, `stateFromLocality(loc)` | Parse a US state code from a xeno-canto locality string. Used at fetch time to fill `recording.st`. |
| `DEFAULT_SETTINGS`, `normaliseSettings(saved)` | Default quiz settings and migration of old saved values (e.g. old `region: 'near'`). **Add a migration here whenever you rename or remove a setting value.** |
| `speciesGroups`, `activeSpecies` | Group list and the species allowed by the group filter (inactive species are excluded everywhere). |
| `recordingMatches(rec, settings)` | Sound type (`calls` excludes `kind:'song'`, `songs` excludes `kind:'call'`; `both`-kind clips count as calls), season by `rec.month`, region by `rec.st`. |
| `eligibleRecordings` / `summary` | Map of species → matching clips; counts for the settings drawer. |
| `similarity`, `pickDistractors` | Wrong-answer choice (below). |
| `nextQuestion(config, recordings, settings, stats, history)` | Picks the answer species, its clip and shuffled options. |
| `AAB_PHOTO(id, size)`, `photoFor(photos, sci, season)` | Photo URL and seasonal photo choice (below). Also reads the legacy iNaturalist `photos.json` shape. |

### `assets/app.js` (quiz UI)
- Loads `data/species.json`, `data/recordings.json`, `data/photos.json` (each with `?v=<timestamp>` to dodge caching).
- Settings drawer: segmented buttons are generated from `SEASONS`; region is a `<select>` from `REGIONS`; everything persists to `localStorage['lc.settings']`.
- Flashcard flow: `next()` → `nextQuestion()` → render photo tiles (`photoFor`) → play clip. `answer()` records stats (`localStorage['lc.stats']`: `{ [sci]: { seen, correct, confusedWith: { [sci]: n } } }`) and calls `showDetail()` for the mystery bird.
- After answering, `sampleOf(sp)` shows any option's detail. **Per-flashcard clip cache:** `current.clips[sci]` is set on first tap (mystery bird = `current.recording`) and reused on every later tap; `sampleOf(sp, true)` (the "Hear a different clip" button) plays another clip without changing the cache.
- `clipsFor(sp)` = clips matching current filters, falling back to any clip of the right sound type, then any clip.
- Photo `<img>` retries once at 480 px on error, then shows a blank tile.
- Keyboard: Space play/replay, 1–6 answer (after answering: show that bird), Enter next, Esc closes drawers.

### `assets/admin.js` (admin UI)
- Read-only without a token (reads the deployed `data/species.json`).
- With a fine-grained GitHub token (Contents + Actions read/write, stored in `localStorage['lc.adminToken']`) it reads/writes `data/species.json` via the GitHub Contents API (`PUT` with the file `sha`) and dispatches `update-and-deploy.yml` (`inputs.refetch=true`) for "Refresh recordings". It polls the latest run for status.
- Edits: active flag, names, group, family, `callDesc`/`songDesc`, bulk paste, sound-alike groups, download settings. A save commits to `main`, which triggers a recording download because `species.json` changed.

## Quiz logic

**Question choice.** Species with ≥1 eligible clip are candidates. The last 3 asked species are skipped. With "Ask about my misses more often" on, weight = `0.5 + 3 × missRate` (unseen species 1.5). A clip not among the last 40 played is preferred.

**Distractors (`pickDistractors`).** Pool = active species in the selected groups (falls back to all active species if the pool is too small). Distractors don't need clips.
- Easy: random.
- Medium: score +3 same family **or** same group, +1 same genus.
- Hard: +6 shared sound-alike group (`confusionGroups`), +3 same genus, +2 same family, +1 same group.
- Small random jitter (×1.5) so lineups vary; top N win.

**Photos (`photoFor`).** Each photo has `seasons` (from caption + month, see DATA.md). For a specific season: adults tagged with that season → any photo tagged with it → any adult → anything. "Any time" picks a random adult. Tiles use the 720 px image.

**Sound descriptions.** `showDetail` shows `songDesc` for `kind:'song'` clips (falling back to `callDesc`), otherwise `callDesc`, with links to the All About Birds sounds page and ID page.

## Styling
`assets/style.css` uses CSS variables in `:root` (paper/moss/rust palette, serif headings). Choice tiles are square (`aspect-ratio: 1`) in an auto-fill grid capped by the 640 px card, two columns on phones. Admin-only styles live in `assets/admin.css`.

## Deployment
`.github/workflows/update-and-deploy.yml`, job `update` then job `deploy`:
- `update` decides whether to download: recordings on schedule (1st of month 09:17 UTC), on manual dispatch with `refetch`, or on a push that changes `data/species.json` / `scripts/fetch-recordings.mjs` (and only if `XC_API_KEY` exists). Photos on the same triggers, or when `scripts/fetch-photos.mjs` changes, or when `photos.json` is missing (`continue-on-error`). Commits changed data as `liz-chirp-bot`.
- `deploy` checks out the latest `main`, copies `index.html admin.html assets data` into `_site`, rewrites `?v=dev` → short commit hash, uploads and deploys to Pages (one automatic retry).
