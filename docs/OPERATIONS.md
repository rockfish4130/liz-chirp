# Operations runbook

## Accounts and secrets

| What | Where it lives | Who needs it |
| --- | --- | --- |
| xeno-canto API key | Repo secret `XC_API_KEY` (Settings → Secrets and variables → Actions). Owner's key from xeno-canto account page. | The workflow. Collaborators running the fetcher locally use **their own** key in an env var. Never commit it; xeno-canto revokes leaked keys. |
| GitHub token for the admin page | Only in the browser (`localStorage`). Fine-grained, this repo only, Contents + Actions read/write. | Anyone editing via `admin.html`. |
| GitHub Pages | Settings → Pages → Source: GitHub Actions. | Already set. |

## Add or change birds

1. Edit `data/decks/<id>/species.json` (or use the admin page → pick the Deck → Species → Add / Paste a list → Save). Required per bird: `en`, `sci`, `group`; strongly recommended: `family`, `callDesc`, `songDesc`, `soundsUrl` (see DATA.md). Add the bird to any relevant `confusionGroups`.
2. Write `callDesc`/`songDesc` by paraphrasing the bird's All About Birds **Sounds** page (`https://www.allaboutbirds.org/guide/<Slug>/sounds`), or, if AAB has no page (most non-US birds), the voice sentences on its eBird page (`https://ebird.org/species/<code>`). Set `soundsUrl` to the page used. Keep the standard transcriptions (e.g. *chip*, *po-ta-to-chip*); don't invent; omit if neither source describes the voice.
3. Commit/push (or Save in admin). The workflow downloads recordings for that deck automatically (~5–10 min for ~50 birds).
4. **Photos for new birds need a browser step** (below). Until then the new bird shows a blank tile.
5. Check the admin page's "Clips" column: `0 / 0` or ⚠ means no usable recordings — check the scientific name against xeno-canto.

## Refresh recordings
- Automatic monthly, and whenever `species.json` changes.
- Manual: admin page → Refresh recordings, or Actions → "Update recordings and deploy" → Run workflow (refetch ✔), or `gh workflow run update-and-deploy.yml -f refetch=true`.
- Locally: `XC_API_KEY=… node scripts/fetch-recordings.mjs [--deck <id>] ["Sci name" …]`, then commit the deck's `recordings.json`.
- Editing `scripts/fetch-recordings.mjs` does **not** trigger a download (to avoid reshuffling every deck); dispatch the workflow manually when you want new clips.

## Add a new deck

1. Create `data/decks/<id>/species.json` (copy the Puerto Rico one as a template for a non-US deck: set `region`, `defaults`, `regions`, `fetch.queries`, `fetch.buckets`). If you need a new region, add it to `REGIONS` in `assets/quiz-core.js` (by `states` for US, `countries` otherwise) with a test.
2. Add empty `recordings.json` (`{"generated":null,"species":{},"recordings":[]}`) and `photos.json` (`{"species":{}}`), and an entry in `data/decks.json`.
3. `npm test`, push. The new `species.json` triggers a recording download for that deck only.
4. Collect photos (below) and descriptions (above).

## Refresh photos — needs a real browser

### Macaulay Library via eBird (non-US decks, e.g. Puerto Rico)
eBird and Macaulay pages sit behind a bot check, so do this from a browser tab on `https://search.macaulaylibrary.org/` (pass the check once). In that tab, for each species' eBird code (from the eBird taxonomy, `https://api.ebird.org/v2/ref/taxonomy/ebird?fmt=json`), call `/api/v2/search?taxonCode=<code>&mediaType=photo&sort=rating_rank_desc&count=40&regionCode=<XX>` (fall back to no `regionCode` if <4), skip `restricted` and juvenile assets, keep one photo per photographer, up to 6, and write entries in the shape in DATA.md (`src` = `https://cdn.download.ams.birds.cornell.edu/api/v2/asset/<assetId>/640`, `credit` = `userDisplayName`, `date` from `obsDtDisplay`, seasons from `obsMonth`, `cap` from `ageSex`). Sensitive species (e.g. Puerto Rican Amazon) have no dates → all seasons.

### All About Birds (US decks)
All About Birds answers **403** to GitHub Actions and most cloud servers, so `scripts/fetch-photos.mjs` usually can't run in CI. Options, best first:

1. **Run the script from a home connection:** `node scripts/fetch-photos.mjs --deck <id>` on a laptop, then commit that deck's `photos.json`. Species without an AAB page keep their existing (e.g. Macaulay) photos. (Works if AAB doesn't block that IP.)
2. **From a browser tab on allaboutbirds.org** (what the maintainer's AI assistant does): open any `https://www.allaboutbirds.org/guide/...` page, run a script in the page that, for each species slug, fetches `/guide/<Slug>/photo-gallery`, parses each `div[id^="main_"]` (image id, `h5` caption, `©` credit span, "Place, Month D, YYYY" span, macaulaylibrary.org link) exactly like `parseGallery()`, applies the same filters and `seasonsFor()` tagging, and emits JSON in the `photos.json` shape. Save that output to `data/decks/<id>/photos.json`, run `npm test`, commit.
3. Verify: every `https://www.allaboutbirds.org/guide/assets/photo/<id>-720px.jpg` should load (the quiz retries at 480 px, then shows a blank tile).

Photos are linked from All About Birds, not stored here. Keep credits intact. This is a small non-commercial project; don't scale it up into heavy automated scraping.

## Deploys
- Every push to `main` deploys (job `deploy`), usually within 2 minutes. Asset URLs are versioned with the commit hash, so browsers get the new code on next load.
- "No artifacts named github-pages" / "Fetching artifact metadata failed": GitHub flakiness. The workflow retries once; otherwise re-run the failed job (`gh run rerun <id> --failed`).
- A download step that fails keeps the previous data (per species) rather than wiping it.

## Troubleshooting

| Symptom | Likely cause / fix |
| --- | --- |
| "No recordings match these settings" | Filters too narrow (e.g. Texas only + Fall). Widen region/season. |
| A bird never appears as the answer | No clip matches the filters; check admin "Clips" column and the settings summary line. |
| Workflow warns "XC_API_KEY secret is not set" | Add the secret. |
| xeno-canto 400 `missing_parameter` / blocked | Missing key or `User-Agent`; queries must use tags. See https://xeno-canto.org/explore/api. |
| Every clip says "Could not load"; xeno-canto.org itself shows "Access Denied: error code …" | xeno-canto is blocking that connection. **Most common cause: a VPN** (confirmed Dec 2026: works off VPN). Turn the VPN off, switch servers, or exclude xeno-canto from it. Otherwise wait, avoid rapid retries, and contact xeno-canto if it lasts. Nothing to fix in the app. |
| Photo tile blank | Bird missing from `photos.json` (new bird) or AAB removed the asset → refresh photos. |
| Old version showing after a deploy | Hard-refresh; check the `?v=` hash on `assets/app.js` matches the latest commit. |
