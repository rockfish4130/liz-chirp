# Build log

This is how Liz Chirp was built: the owner's prompts, what the AI assistant did in reply, the decisions made along the way, time and token usage, and links to the commits. It's meant to let a later user or developer follow the creative workflow and the prompt work. It's also shown on the site at `history.html` ("How this was built").

| Session | Dates (US Central) | What happened |
| --- | --- | --- |
| [Session 01](session-01.md) | 2–3 Dec 2026 | From the idea to a live app: xeno-canto downloads, region/season filters, Cornell sound descriptions, photo tiles, tap-to-compare, LLM-ready docs, the Puerto Rico deck, loading indicator, themes, this log |

## Keeping it up to date (standing rule)

Every change to the app adds to this log **in the same commit or PR**. This is ground rule 10 in [`CLAUDE.md`](../../CLAUDE.md).

1. **Same working session:** append a numbered entry to the current session file. If a new conversation or working session starts, or the current file passes about 40 entries, start `session-NN.md` and add a row to the table above.
2. **Each entry:**
   - a short heading with the time (US Central);
   - the prompt(s) **word for word** as block quotes, with secrets replaced by `[REDACTED]`; mark voice prompts *(by voice)*;
   - a **Claude:** paragraph with a condensed summary of the decisions and what was done (not raw tool output);
   - absolute links to the commits (`https://github.com/rockfish4130/liz-chirp/commit/<hash>`).

   Bot commits (`liz-chirp-bot`, data refreshes) only need a mention.
3. **Session header:** dates, active time, result, and a usage table if the tool you're working in reports it (requests and tokens). Say if a figure is an estimate.
4. **Scrub before committing.** Remove API keys and tokens, passwords, personal details beyond the owner's public GitHub handle, and anything copied from third-party pages. `npm test` includes a secret scan (`tests/secrets.test.mjs`) that fails on anything that looks like a key or token.
5. Changes made by a collaborator follow the same format, with their name in place of "Matt".
