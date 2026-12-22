# Phase 0: Foundation

You're the lead on this project. Read `CLAUDE.md`, `docs/SPEC.md`, `docs/ART.md` and the agent files in `.claude/agents`.

Do this phase yourself. Don't delegate, because everything else depends on these decisions.

First, tell me in ten lines or fewer: anything in the spec that's contradictory, risky or missing, and what you'd do about it. Ask me only what you can't sensibly decide yourself, then carry on.

Then build:

1. The Vite project with strict TypeScript, pinned dependencies and the folder structure from `CLAUDE.md`.
2. Scripts: `dev`, `build`, `check` (types, lint, unit tests) and `smoke` (Playwright opens the game, waits for it to start, saves a screenshot, fails on console errors).
3. `src/types.ts` with contracts for commands, sim state, events, the physics interface, chassis, weapons and loadouts.
4. The fixed-step loop with render interpolation, pause, and correct handling of a tab going to the background.
5. A seeded random generator.
6. An F3 overlay with fps, sim step time, draw calls, triangles and memory where the browser reports it.
7. A lint rule or test that fails if `sim/` imports rendering, UI or audio code.
8. A flat test scene with a box that moves by commands, to prove the whole path works.

Done when `npm run check` and `npm run smoke` pass, you've opened the screenshot, and everything is committed. Update `docs/PROGRESS.md`, then stop and tell me how to run it.
