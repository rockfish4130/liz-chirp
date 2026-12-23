# Liz Chirp

Audio flashcards for bird calls. A clip plays, you pick the species from a short list, and the wrong answers get more confusable as the difficulty goes up.

**Decks:** *Central Texas* (default; wintering sparrows, warblers and friends) and *Puerto Rico* (53 birds incl. the endemics and a *Shorebirds* group for beaches and lagoons such as Culebra's; to drill them, tick only *Shorebirds* under Settings → Bird groups and set Region to *Anywhere*, since xeno-canto has few Puerto Rico shorebird recordings). Switch in Settings → Deck, or link straight to one with `?deck=puerto-rico`. Each deck keeps its own settings.

**Live site:** https://rockfish4130.github.io/liz-chirp/ · **Admin:** https://rockfish4130.github.io/liz-chirp/admin.html

## Documentation

- **Working on the code (people or AI agents): start with [CLAUDE.md](CLAUDE.md)** (also `AGENTS.md`).
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the app and quiz logic work
- [docs/DATA.md](docs/DATA.md): data file formats
- [docs/OPERATIONS.md](docs/OPERATIONS.md): adding birds, refreshing recordings and photos, deploys, troubleshooting
- [CONTRIBUTING.md](CONTRIBUTING.md): workflow for collaborators
- [docs/build-log/](docs/build-log/README.md): how it was built, prompt by prompt (also on the site at `history.html`)

## How it works

- `data/decks.json` lists the decks; each deck lives in `data/decks/<id>/`. Its `species.json` holds the target species, their groups/families, sound descriptions, sound-alike groups, the deck's default settings and regions, and download settings. The admin page (with a deck picker) edits it through the GitHub API.
- `scripts/fetch-recordings.mjs` asks the [xeno-canto API v3](https://xeno-canto.org/explore/api) for each species, keeps good-quality short clips, picking a couple per region × season so every filter combination has something to play and writes the deck's `recordings.json`. Audio streams from xeno-canto; nothing is mirrored here.
- `scripts/fetch-photos.mjs` builds a deck's `photos.json` from All About Birds photo galleries (must be run from a normal browser/home connection; see OPERATIONS.md).
- `.github/workflows/update-and-deploy.yml` re-runs the download whenever the species list changes, on demand from the admin page, and monthly, then publishes the site to GitHub Pages.

## Quiz settings

Defaults below are for Central Texas. Puerto Rico defaults to **Both** sound types, **Any time**, region **Puerto Rico** (options: Puerto Rico, Caribbean, Anywhere).

| Setting | Default | Options |
| --- | --- | --- |
| Difficulty | Medium | Easy (random wrong answers), Medium (same family/group), Hard (sound-alike groups, then genus, then family) |
| Sound type | Calls | Calls, Songs, Both |
| Season recorded | Winter (Nov–Feb) | Winter, Spring migration (Mar–May), Summer (Jun–Aug), Fall migration (Sep–Oct), Any time |
| Region recorded | Southern US | Texas only, Southern US (Census South + NM, AZ), Southeast, Southwest, Midwest, Northeast, West, Anywhere in US |
| Answer choices | 4 | 3–6 |
| Bird groups | All | Any subset |
| Ask about misses more often | On | |
| Autoplay | On | |
| Spectrogram after answering | On | |
| Theme | Dark | Dark, Light, System (device-wide, all decks) |

After each answer the app shows the mystery bird's call (or song) description, paraphrased from the Cornell Lab's All About Birds (or eBird's species page where AAB has no entry) with a link back, plus its sonogram and recording details. Descriptions are editable on the admin page.

Each answer is a large photo tile from the Cornell Lab's All About Birds gallery (Puerto Rico: top-rated Macaulay Library photos via eBird) (photographers credited; images are linked, not copied), chosen by plumage caption and month to match the selected season. All About Birds blocks GitHub's servers, so `scripts/fetch-photos.mjs` usually has to be run from a normal browser session; new species show no photo until that's done. After answering, tap any bird (or press its number) to hear its clip and see its description and sonogram; each bird keeps the same clip for the rest of that flashcard, and "Hear a different clip" plays another.

Progress is stored per browser. Keys: Space plays/replays, 1–6 answers (then shows that bird), Enter goes to the next bird.

## One-time setup

1. **xeno-canto key:** repo Settings → Secrets and variables → Actions → New repository secret named `XC_API_KEY` (the key from your xeno-canto account page). Never commit it.
2. **Pages:** Settings → Pages → Source: *GitHub Actions*.
3. **Admin token:** create a fine-grained GitHub token for this repo only with *Contents* and *Actions* read/write, and paste it into the admin page. It's stored only in that browser.

## Licensing

Recordings belong to their recordists and carry the Creative Commons licence shown on each answer (mostly non-commercial). Keep this a free, non-commercial project and keep the credits visible.

## Local development

```sh
python3 -m http.server 8000   # then open http://localhost:8000
XC_API_KEY=... node scripts/fetch-recordings.mjs                     # every deck
XC_API_KEY=... node scripts/fetch-recordings.mjs --deck puerto-rico  # one deck
npm test
```
