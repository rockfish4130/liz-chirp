# Liz Chirp

Audio flashcards for bird calls. A clip plays, you pick the species from a short list, and the wrong answers get more confusable as the difficulty goes up.

**Live site:** https://rockfish4130.github.io/liz-chirp/ · **Admin:** https://rockfish4130.github.io/liz-chirp/admin.html

## Documentation

- **Working on the code (people or AI agents): start with [CLAUDE.md](CLAUDE.md)** (also `AGENTS.md`).
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the app and quiz logic work
- [docs/DATA.md](docs/DATA.md): data file formats
- [docs/OPERATIONS.md](docs/OPERATIONS.md): adding birds, refreshing recordings and photos, deploys, troubleshooting
- [CONTRIBUTING.md](CONTRIBUTING.md): workflow for collaborators

## How it works

- `data/species.json` holds the target species, their groups/families, the home region and the hand-made sound-alike groups. The admin page edits this file through the GitHub API.
- `scripts/fetch-recordings.mjs` asks the [xeno-canto API v3](https://xeno-canto.org/explore/api) for each species, keeps good-quality short clips, picking a couple per region × season so every filter combination has something to play and writes `data/recordings.json`. Audio streams from xeno-canto; nothing is mirrored here.
- `scripts/fetch-photos.mjs` builds `data/photos.json` from All About Birds photo galleries (must be run from a normal browser/home connection; see OPERATIONS.md).
- `.github/workflows/update-and-deploy.yml` re-runs the download whenever the species list changes, on demand from the admin page, and monthly, then publishes the site to GitHub Pages.

## Quiz settings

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

After each answer the app shows the mystery bird's call (or song) description, paraphrased from the Cornell Lab's All About Birds with a link back, plus its sonogram and recording details. Descriptions are editable on the admin page.

Each answer is a large photo tile from the Cornell Lab's All About Birds gallery (photographers credited; images are linked, not copied), chosen by plumage caption and month to match the selected season. All About Birds blocks GitHub's servers, so `scripts/fetch-photos.mjs` usually has to be run from a normal browser session; new species show no photo until that's done. After answering, tap any bird (or press its number) to hear its clip and see its description and sonogram; each bird keeps the same clip for the rest of that flashcard, and "Hear a different clip" plays another.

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
XC_API_KEY=... node scripts/fetch-recordings.mjs            # all species
XC_API_KEY=... node scripts/fetch-recordings.mjs "Melospiza melodia"   # just one
npm test
```
