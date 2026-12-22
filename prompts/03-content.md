# Phase 3: Content

Read `CLAUDE.md`, `docs/SPEC.md`, `docs/ART.md` and `docs/PROGRESS.md`.

Before you delegate, settle any changes needed in `types.ts` and commit them.

Then run in parallel. Folders must not overlap:

- `gameplay`: the other four weapons, target locking, splash damage, brine pool cooling, the three enemy behaviors, waves, the repair pad, win and lose.
- `builder`: the HUD from `ART.md`, weapon and impact effects, dust and debris, and a full sound set tied to sim events.
- `grunt`: tests that fill gaps in the damage and heat rules, and data for the waves.

Merge one branch at a time and run `npm run check` after each. After the last merge, play the whole mission through yourself with Playwright and look at screenshots from each wave.

Run `reviewer`, fix what it finds, update `docs/PROGRESS.md` and stop.
