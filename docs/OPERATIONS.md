# Operations runbook

## Accounts and secrets

| What | Where it lives | Who needs it |
| --- | --- | --- |
| xeno-canto API key | Repo secret `XC_API_KEY` (Settings → Secrets and variables → Actions). Owner's key from xeno-canto account page. | The workflow. Collaborators running the fetcher locally use **their own** key in an env var. Never commit it; xeno-canto revokes leaked keys. |
| GitHub token for the admin page | Only in the browser (`localStorage`). Fine-grained, this repo only, Contents + Actions read/write. | Anyone editing via `admin.html`. |
| GitHub Pages | Settings → Pages → Source: GitHub Actions. | Already set. |

## Add or change birds

1. Edit `data/species.json` (or use the admin page → Species → Add / Paste a list → Save). Required per bird: `en`, `sci`, `group`; strongly recommended: `family`, `callDesc`, `songDesc`, `soundsUrl` (see DATA.md). Add the bird to any relevant `confusionGroups`.
2. Write `callDesc`/`songDesc` by paraphrasing the bird's All About Birds **Sounds** page (`https://www.allaboutbirds.org/guide/<Slug>/sounds`). Keep the community's standard transcriptions (e.g. *chip*, *po-ta-to-chip*); don't invent.
3. Commit/push (or Save in admin). The workflow downloads recordings automatically (~5–10 min for ~50 birds).
4. **Photos for new birds need a browser step** (below). Until then the new bird shows a blank tile.
5. Check the admin page's "Clips" column: `0 / 0` or ⚠ means no usable recordings — check the scientific name against xeno-canto.

## Refresh recordings
- Automatic monthly, and whenever `species.json` changes.
- Manual: admin page → Refresh recordings, or Actions → "Update recordings and deploy" → Run workflow (refetch ✔), or `gh workflow run update-and-deploy.yml -f refetch=true`.
- Locally: `XC_API_KEY=… node scripts/fetch-recordings.mjs ["Sci name" …]`, then commit `data/recordings.json`.

## Refresh photos (All About Birds) — needs a real browser
All About Birds answers **403** to GitHub Actions and most cloud servers, so `scripts/fetch-photos.mjs` usually can't run in CI. Options, best first:

1. **Run the script from a home connection:** `node scripts/fetch-photos.mjs` on a laptop, then commit `data/photos.json`. (Works if AAB doesn't block that IP.)
2. **From a browser tab on allaboutbirds.org** (what the maintainer's AI assistant does): open any `https://www.allaboutbirds.org/guide/...` page, run a script in the page that, for each species slug, fetches `/guide/<Slug>/photo-gallery`, parses each `div[id^="main_"]` (image id, `h5` caption, `©` credit span, "Place, Month D, YYYY" span, macaulaylibrary.org link) exactly like `parseGallery()`, applies the same filters and `seasonsFor()` tagging, and emits JSON in the `photos.json` shape. Save that output to `data/photos.json`, run `npm test`, commit.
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
| Photo tile blank | Bird missing from `photos.json` (new bird) or AAB removed the asset → refresh photos. |
| Old version showing after a deploy | Hard-refresh; check the `?v=` hash on `assets/app.js` matches the latest commit. |
