# Contributing

Collaborators are expected to work with an AI coding assistant. Point it at `CLAUDE.md` (also available as `AGENTS.md`) first; it links to everything else.

## Workflow

1. Ask the owner (Matt, `rockfish4130`) for collaborator access.
2. Create a branch: `git switch -c short-description`.
3. Make the change. Keep it small and focused. No new dependencies or build tooling without agreement.
4. `npm test` must pass. Add tests for new logic in `assets/quiz-core.js` or `scripts/`.
5. Check it in a browser: `python3 -m http.server 8000` → http://localhost:8000 (quiz flow, plus `admin.html` if touched), desktop and phone width.
6. **Update the docs in the same PR** whenever behaviour, settings, data formats, scripts, workflows or procedures change: `CLAUDE.md`, `docs/ARCHITECTURE.md`, `docs/DATA.md`, `docs/OPERATIONS.md`, `README.md`. A PR that changes behaviour without docs is incomplete.
   Also add a build-log entry (prompts verbatim with secrets redacted, a short summary, commit links): see `docs/build-log/README.md`.
7. Open a pull request describing what changed, why, and how you tested. Merging to `main` deploys to the live site.

Small data-only edits (fixing a description, adding a bird) can go straight to `main` or through the admin page.

## Commit messages
First line: imperative summary (≤ 72 chars). Body: why, and anything a future reader needs. If an AI assistant wrote it, keep its co-author trailer.

## Don'ts
- Don't commit API keys or tokens.
- Don't add copied audio or image files to the repo; link to the source and keep credits.
- Don't hand-edit a deck's `recordings.json` or `photos.json`; regenerate them.
- Don't rename saved-setting values without a migration in `normaliseSettings()`.
