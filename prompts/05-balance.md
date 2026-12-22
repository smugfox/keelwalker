# Phase 5: Autopilot, balance and speed

Read `CLAUDE.md`, `docs/SPEC.md` and `docs/PROGRESS.md`.

1. `gameplay` writes the autopilot. It uses the same commands as a player and has no extra information.
2. Run the mission headless at least 100 times per chassis with different seeds. Report win rate, mission length, cause of death, overheats, and damage by weapon.
3. Flag weapons that are never worth taking and any chassis that wins or loses nearly every time. Suggest changes with the numbers behind them. Change data files only after I agree.
4. Profile a six-mech fight. Fix the biggest cost first, measure again, and report before and after.
5. Run ten missions back to back in one tab and check that memory doesn't keep growing.
6. If there's time, `builder` adds gamepad support, then touch controls.

The autopilot shows what's broken, not what's fun. Don't tune the game to make the bot win.

Update `docs/PROGRESS.md`, then stop so I can play a full mission.
