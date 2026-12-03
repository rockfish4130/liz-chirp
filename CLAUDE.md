# CLAUDE.md — instructions for AI coding agents

This file is the entry point for any LLM working on this repo (`AGENTS.md` is a symlink to it). Read it fully before changing anything, then read the doc that matches your task:

| Task | Read |
| --- | --- |
| Changing quiz behaviour, UI, filters, distractors | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Touching `data/*.json` or the fetch scripts | [docs/DATA.md](docs/DATA.md) |
| Adding birds, refreshing recordings/photos, deploys, secrets, fixing a broken run | [docs/OPERATIONS.md](docs/OPERATIONS.md) |
| Opening a change for review | [CONTRIBUTING.md](CONTRIBUTING.md) |

## What this is

Liz Chirp is a small, private-ish web app of bird-call audio flashcards (inspired by Larkwire). A clip plays, the user picks the bird from photo tiles, and wrong answers are chosen to be confusable. It has **decks** (currently *Central Texas*, the default, and *Puerto Rico*), each with its own species list, defaults, regions and data files, chosen in Settings or with `?deck=<id>`. It is a static site on GitHub Pages: plain HTML/CSS/ES-module JavaScript, **no framework, no bundler, no build step, no runtime dependencies**. Keep it that way unless the owner asks otherwise.

- Live: https://rockfish4130.github.io/liz-chirp/ · Admin: https://rockfish4130.github.io/liz-chirp/admin.html
- Owner: Matt (`rockfish4130`). Audience: a few people. Non-commercial.

## Ground rules (do not break these)

1. **Keep the docs true.** Any change to behaviour, data formats, settings, scripts, workflows or operating procedures must update the matching doc (this file, `docs/*`, `README.md`, `CONTRIBUTING.md`) **in the same commit**. Stale docs are treated as bugs. If you find a doc that is wrong, fix it.
2. **Never commit secrets.** The xeno-canto API key lives only in the `XC_API_KEY` Actions secret. Admin GitHub tokens live only in the user's browser. Don't log them, echo them or put them in URLs that get committed.
3. **Media is linked, never copied into the repo.** Audio streams from xeno-canto, photos load from All About Birds (Macaulay Library photographers). Every clip and photo shown must keep its credit (recordist / photographer, licence or "Macaulay Library", link back). Don't remove credits to tidy the UI.
4. **Sound descriptions come from credible sources, not invention.** `callDesc` / `songDesc` are short paraphrases of the Cornell Lab's All About Birds "Sounds" page, or, for birds AAB doesn't cover, the eBird species page's voice notes, with `soundsUrl` pointing to the source used. If neither source describes the voice, leave the field out (the app shows "No description yet"). Don't make up how a bird sounds, and don't paste long verbatim passages.
5. **Determinism within a flashcard.** After answering, tapping a tile (or pressing its number) always replays the *same* clip for that bird during that flashcard; the mystery bird replays the exact quiz clip. Only the "Hear a different clip" button picks another.
6. **Pushing to `main` deploys to the live site within ~2 minutes.** Use a branch + PR for anything non-trivial (see CONTRIBUTING.md). Run `npm test` before pushing.
7. **Asset URLs carry `?v=dev`.** The deploy step rewrites `?v=dev` to the commit hash for cache-busting. When you add a new `<script>`, stylesheet or relative `import`, include `?v=dev` and add the file to the `sed` line in the workflow if it contains such URLs.
8. **Don't change saved-settings keys or values without a migration** in `normaliseSettings()` (`assets/quiz-core.js`); users' browsers hold old values in `localStorage` (per deck: `lc.settings.<deckId>`).
9. **Changing one deck must not change another.** Deck-specific behaviour belongs in that deck's `species.json` (`defaults`, `regions`, `fetch`), not in code branches on deck ids. The Central Texas deck relies on the code defaults (no `defaults`/`regions`/`fetch.queries`), so changing those defaults changes Central Texas.
10. **Keep the build log current.** Every change also adds an entry to `docs/build-log/` in the same commit or PR: the prompt(s) verbatim (secrets → `[REDACTED]`), the assistant's replies **in full** as sent in the chat (final answers and progress messages; no raw tool output), any multiple-choice questions and answers, and commit links. Format and scrubbing rules: [docs/build-log/README.md](docs/build-log/README.md). `tests/secrets.test.mjs` fails the build if anything key- or token-shaped is committed.

## Repo map

```
index.html            quiz page (markup only; logic in assets/app.js)
admin.html            admin page (markup only; logic in assets/admin.js)
history.html          "How this was built": renders docs/build-log/*.md (logic in assets/history.js)
assets/
  quiz-core.js        PURE logic, no DOM: seasons, regions, filters, distractors, question picking, photo picking. Imported by the browser AND by Node scripts/tests.
  app.js              quiz UI: loading data, settings drawer, playback, answer reveal, tap-to-compare, progress
  admin.js            admin UI: deck picker; edits data/decks/<id>/species.json via the GitHub Contents API, triggers the workflow
  config.js           repo owner/name/branch/workflow file used by admin.js
  style.css admin.css
data/
  decks.json          deck index: ids, display names, default deck
  decks/<id>/
    species.json      SOURCE OF TRUTH edited by humans/admin: birds, groups, sound descriptions, sound-alike groups, deck defaults/regions, download settings
    recordings.json   GENERATED by scripts/fetch-recordings.mjs (do not hand-edit)
    photos.json       GENERATED (see OPERATIONS.md: must be produced from a real browser)
scripts/
  fetch-recordings.mjs  xeno-canto API v3 → data/decks/<id>/recordings.json (needs XC_API_KEY; --deck <id>)
  fetch-photos.mjs      All About Birds photo galleries → data/decks/<id>/photos.json (blocked from GitHub Actions; see OPERATIONS.md)
tests/                node:test unit tests (npm test)
.github/workflows/update-and-deploy.yml   download data when needed, then deploy Pages
docs/                 ARCHITECTURE.md, DATA.md, OPERATIONS.md
docs/build-log/       prompt-and-decision log of every working session (see its README)
```

## Commands

```sh
npm test                                   # unit tests (Node 20+), must pass before pushing
python3 -m http.server 8000                # serve locally, open http://localhost:8000
XC_API_KEY=... node scripts/fetch-recordings.mjs                          # every deck
XC_API_KEY=... node scripts/fetch-recordings.mjs --deck puerto-rico       # one deck
XC_API_KEY=... node scripts/fetch-recordings.mjs --deck central-texas "Melospiza melodia"   # one species, keeps the rest
node scripts/fetch-photos.mjs [--deck <id>]   # only works where All About Birds doesn't block you
```

There is no linter or formatter config; match the existing style (2-space indent, single quotes, semicolons, small functions, comments only where intent isn't obvious).

## Gotchas you will otherwise rediscover

- **All About Birds returns HTTP 403 to GitHub Actions (and to most cloud IPs).** Photos for new birds must be collected from a normal browser session. The workflow's photo step is `continue-on-error` and keeps the previous `photos.json` when everything fails. Details in OPERATIONS.md.
- **xeno-canto requires a `User-Agent` header** (since Nov 2026) and an API key on every call. Queries must use search tags (`sp:"genus species"`, `cnt:`, `type:`), not free text.
- **`actions/deploy-pages` sometimes fails with "No artifacts named github-pages"** right after upload. The workflow retries once; if it still fails, re-run the failed job.
- **Commits made by the workflow's own `GITHUB_TOKEN` don't trigger new workflow runs.** That's why one workflow both updates data and deploys.
- **Scientific names drift between taxonomies** (e.g. Ruby-crowned Kinglet is `Corthylio calendula`). The recording fetcher falls back to an exact English-name search; keep names in `species.json` consistent with xeno-canto/IOC.
- **Taxonomy splits:** xeno-canto may still file a newly split bird under the old name (Puerto Rican Mango under *Anthracothorax dominicus*, Eastern Red-legged Thrush under *Turdus plumbeus*). List old names in `altSci`; matches through `altSci` are restricted to the deck's home region so other islands' birds don't leak in.
- **eBird/Macaulay pages need a real browser too** (bot check). The Puerto Rico photos come from the Macaulay Library search API (`search.macaulaylibrary.org/api/v2/search`) called from a browser tab on that site.
- **"Southern US" = US Census South + NM + AZ.** Region filtering relies on the state parsed from xeno-canto's locality string (`stateFromLocality`); recordings with no parsable state only appear under "Anywhere in US".
- **GitHub Pages caches for ~10 minutes;** asset URLs are versioned per deploy, but `data/*.json` is fetched with a `?v=<timestamp>` query each load.

## Definition of done

- `npm test` passes; new logic in `quiz-core.js` or the scripts has a test.
- Checked in a browser (quiz flow: play → answer → tap each tile → next; and the admin page if touched), desktop and ~390 px mobile width.
- Docs updated per ground rule 1; build log entry added per ground rule 10.
- Commit message says what changed and why.
