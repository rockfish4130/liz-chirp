# Architecture

Static site, no build. The browser loads `index.html` → `assets/app.js` (ES module) → `assets/quiz-core.js`, then fetches `data/decks.json` and the chosen deck's three JSON files from `data/decks/<id>/`. Everything else (audio, photos, sonograms) is loaded straight from xeno-canto and All About Birds.

```
              ┌──────────── GitHub Actions (update-and-deploy.yml) ────────────┐
decks/<id>/   │
species.json ─┤ fetch-recordings.mjs ──► recordings.json   (xeno-canto API v3)  │
  (edited by  │ fetch-photos.mjs ──────► photos.json      (All About Birds; 403 │
  admin page) │                                            from Actions)        │
              └──────────────────────► deploy to GitHub Pages ─────────────────┘
browser: index.html + app.js + quiz-core.js + data/*.json
         audio ◄── xeno-canto · photos ◄── allaboutbirds.org · sonograms ◄── xeno-canto
```

## Decks

A deck is a folder `data/decks/<id>/` with `species.json`, `recordings.json`, `photos.json`, listed in `data/decks.json` (`{ default, decks: [{ id, name }] }`).

- **Choosing:** `?deck=<id>` → last deck used (`localStorage['lc.deck']`) → `decks.json` default. Switching in Settings reloads the page with `?deck=` (omitted for the default deck).
- **Per-deck behaviour comes from data, not code:** `species.json` may set `defaults` (overrides `DEFAULT_SETTINGS`), `regions` (region keys offered; default the US set) and `fetch.queries` / `fetch.buckets` (where and how recordings are searched/bucketed). Central Texas sets none of these, so it uses the code defaults.
- **Per-deck storage:** settings in `lc.settings.<deckId>` (Central Texas falls back to the pre-deck `lc.settings`); stats `lc.stats` are shared and keyed by scientific name.
- **Admin:** `admin.html?deck=<id>` edits that deck; "Refresh recordings" dispatches the workflow with `deck=<id>`.

## Modules

### `assets/quiz-core.js` (pure, testable)
No DOM access. Imported by the browser, `scripts/*.mjs` and `tests/*`. Exports:

| Export | Purpose |
| --- | --- |
| `SEASONS` | `winter` Nov–Feb, `spring` Mar–May, `summer` Jun–Aug, `fall` Sep–Oct, `any`. Each has `label` and `months` (null for `any`). |
| `REGIONS` | US: `texas`, `south` (Census South + NM + AZ, US default), `southeast`, `southwest`, `midwest`, `northeast`, `west`, `us` (match on `rec.st`; `states: null` = all). Elsewhere: `pr`, `caribbean` (match on `rec.cnt`, plus `st: 'PR'`), `anywhere` (no filter). |
| `US_REGION_KEYS`, `deckRegions(deck)`, `inRegion(rec, key)` | Region keys a deck offers (deck `regions` or the US set) and the single region test used by both the quiz and the fetcher. |
| `deckDefaults(deck)` | `DEFAULT_SETTINGS` overlaid with the deck's `defaults`. |
| `STATES`, `stateFromLocality(loc)` | Parse a US state code from a xeno-canto locality string. Used at fetch time to fill `recording.st`. |
| `DEFAULT_SETTINGS`, `normaliseSettings(saved, deck)` | Default quiz settings and migration of saved values: unknown seasons and regions not offered by the deck fall back to the deck defaults (e.g. old `region: 'near'`). **Add a migration here whenever you rename or remove a setting value.** |
| `speciesGroups`, `activeSpecies` | Group list and the species allowed by the group filter (inactive species are excluded everywhere). |
| `recordingMatches(rec, settings)` | Sound type (`calls` excludes `kind:'song'`, `songs` excludes `kind:'call'`; `both`-kind clips count as calls), season by `rec.month`, region by `rec.st`. |
| `eligibleRecordings` / `summary` | Map of species → matching clips; counts for the settings drawer. |
| `similarity`, `pickDistractors` | Wrong-answer choice (below). |
| `nextQuestion(config, recordings, settings, stats, history)` | Picks the answer species, its clip and shuffled options. |
| `AAB_PHOTO(id, size)`, `photoFor(photos, sci, season)` | Photo URL (a photo's own `src` wins, e.g. Macaulay CDN; else the AAB URL from `id`) and seasonal photo choice (below). Also reads the legacy iNaturalist `photos.json` shape. |

### `assets/app.js` (quiz UI)
- Loads `data/decks.json`, picks the deck, then loads that deck's `species.json`, `recordings.json`, `photos.json` (each with `?v=<timestamp>` to dodge caching).
- Settings drawer: Deck `<select>` (hidden if only one deck); segmented buttons generated from `SEASONS`; region `<select>` from `deckRegions(config)`; everything persists to `localStorage['lc.settings.<deckId>']`.
- Flashcard flow: `next()` → `nextQuestion()` → render photo tiles (`photoFor`) → play clip. `answer()` records stats (`localStorage['lc.stats']`: `{ [sci]: { seen, correct, confusedWith: { [sci]: n } } }`) and calls `showDetail()` for the mystery bird.
- After answering, `sampleOf(sp)` shows any option's detail. **Per-flashcard clip cache:** `current.clips[sci]` is set on first tap (mystery bird = `current.recording`) and reused on every later tap; `sampleOf(sp, true)` (the "Hear a different clip" button) plays another clip without changing the cache.
- `clipsFor(sp)` = clips matching current filters, falling back to any clip of the right sound type, then any clip. A bird with no clips at all gets a "no audio" tile badge; tapping it stops playback, sets the time label to "No recording available for …" and shows a notice with the species' `noAudio` reason (or a generic one).
- Photo `<img>` retries once at 480 px on error, then shows a blank tile.
- Play button states (`setPlayState`): idle ▶ → **loading** (spinner, sliding progress bar, "Loading audio…") from the `play` request until the `playing` event (and again on `waiting`/`stalled` mid-clip) → playing ❚❚. Never show ❚❚ before sound is actually coming out.
- Load failures: the `<audio>` element uses `preload="none"`, so a clip is only fetched when it's played. On an `error`, the app **never auto-skips** (that once caused a request loop while xeno-canto was blocking the user's network). It shows a notice with **Try again** / **Skip to another bird**. After two failures in a row the notice says xeno-canto may be down or blocking the connection, and suggests turning off a VPN (the usual cause). `failStreak` resets on `playing`.
- Theme: device-wide (`localStorage['lc.theme']`: `dark` default | `light` | `system`), applied to `<html data-theme>` by a tiny inline script in each page's `<head>` before first paint, and switched from Settings → Theme. Colours are CSS variables in `:root`; dark values live in two identical blocks (`[data-theme="dark"]` and `system` + `prefers-color-scheme: dark`) that must be kept in sync. Use variables (`--surface`, `--overlay`, `--row-line`, …), not hard-coded colours. Sonogram images keep a white background in both themes.
- Keyboard: Space play/replay, 1–6 answer (after answering: show that bird), Enter next, Esc closes drawers.

### `assets/admin.js` (admin UI)
- Read-only without a token (reads the deployed `data/decks/<id>/species.json`).
- With a fine-grained GitHub token (Contents + Actions read/write, stored in `localStorage['lc.adminToken']`) it reads/writes the selected deck's `species.json` via the GitHub Contents API (`PUT` with the file `sha`) and dispatches `update-and-deploy.yml` (`inputs.refetch=true`, `inputs.deck=<id>`) for "Refresh recordings". It polls the latest run for status.
- Edits: active flag, names, group, family, `callDesc`/`songDesc`, bulk paste, sound-alike groups, download settings. A save commits to `main`, which triggers a recording download because `species.json` changed.

## Quiz logic

**Question choice.** Species with ≥1 eligible clip are candidates. The last 3 asked species are skipped. With "Ask about my misses more often" on, weight = `0.5 + 3 × missRate` (unseen species 1.5). A clip not among the last 40 played is preferred.

**Distractors (`pickDistractors`).** Pool = active species in the selected groups (falls back to all active species if the pool is too small). Distractors don't need clips.
- Easy: random.
- Medium: score +3 same family **or** same group, +1 same genus.
- Hard: +6 shared sound-alike group (`confusionGroups`), +3 same genus, +2 same family, +1 same group.
- Small random jitter (×1.5) so lineups vary; top N win.

**Photos (`photoFor`).** Each photo has `seasons` (from caption + month, see DATA.md). For a specific season: adults tagged with that season → any photo tagged with it → any adult → anything. "Any time" picks a random adult. Tiles use the 720 px image.

**Sound descriptions.** `showDetail` shows `songDesc` for `kind:'song'` clips (falling back to `callDesc`), otherwise `callDesc` (falling back to `songDesc`), with source links: All About Birds sounds + ID pages, or the eBird species page, depending on `soundsUrl`.

## Build log page
`history.html` + `assets/history.js` fetch `docs/build-log/README.md` (to list sessions) and a `session-NN.md` (`?s=session-NN`, default latest) and render them with a deliberately tiny Markdown subset (headings, paragraphs, block quotes, lists, tables, bold/italic, code, links). Keep log files within that subset. The deploy step copies `docs/build-log/` into the site.

## Styling
`assets/style.css` uses CSS variables in `:root` (paper/moss/rust palette, serif headings). Choice tiles are square (`aspect-ratio: 1`) in an auto-fill grid capped by the 640 px card, two columns on phones. Admin-only styles live in `assets/admin.css`.

## Deployment
`.github/workflows/update-and-deploy.yml`, job `update` then job `deploy`:
- `update` decides **which decks** to download: all decks on schedule (1st of month 09:17 UTC); on manual dispatch with `refetch`, the `deck` input or all; on a push, only decks whose `species.json` was added or edited anywhere in the pushed commits (compared against `github.event.before`) (a pure move/rename doesn't count; editing the fetch scripts doesn't trigger downloads — dispatch manually). Requires `XC_API_KEY`. Photos run for the same decks (all decks if `scripts/fetch-photos.mjs` changed), `continue-on-error`. Commits changed `data/decks/` as `liz-chirp-bot`.
- `deploy` checks out the latest `main`, copies `index.html admin.html assets data` into `_site`, rewrites `?v=dev` → short commit hash, uploads and deploys to Pages (one automatic retry).
