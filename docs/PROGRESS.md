# Progress

Newest first. Keep each entry short.

## Template

- **Phase:**
- **Done:**
- **Broken or unfinished:**
- **Decisions, and why:**
- **Next step:**

## 2026-12-28, after the restart: start here

- **Phase:** 4, mech lab. On main, not pushed.
- **Done:**
  - `npm run smoke` passed 12 of 12 with the new config, before any fixes. Lab, HUD and results shots looked at.
  - Reviewer pass on `b7e404c..main`. Fixed:
    - Restarting within 2 s of a mission's end showed the old mission's results over the new one and paused it. `Shell.tsx` now drops the pending results when the sim changes, and checks again when the timer fires. New smoke test in `smoke/menus.spec.ts`. It fails without the fix.
    - M toggled sound on the title and pause screens, but the Sound item didn't update. Shell now redraws on M. The same smoke test covers it.
    - The double P smoke test could no longer fail. It now checks that the first press pauses and the second resumes.
    - The lab opened with one ~160 ms task to precompute sustained fire. It now runs 4 sets per task (`SUSTAINED_FIRE.precomputePerTask`).
    - Rule numbers typed into the UI (the warning line on the heat trace, the 2.5% plating, `/ 60`) now come from `src/data/`.
  - After the fixes: `npm run check` 490 of 490, `npm run smoke` 13 of 13.
- **Back from the lab after an ended mission:** Robin decided it goes to the results. If you pause in the 2 s before results and open the lab, `Shell.tsx` now reads the results then, and Back shows them. Otherwise a lab opened from pause still goes back to the title. A smoke test covers this; `smoke/menus.spec.ts` passes 3 of 3 (full smoke not rerun while Robin plays).
- **Over payload at 1280×720 (Robin saw it):** the message wrapped to three lines into the footer, and the header wrapped too. Below 1600×900 the lab now drops the repeated "You can't launch like this." and shows just "Not saved" in the header (the `.x` rule), with the message at 13 px. At larger sizes the approved copy is unchanged. Both sizes looked at.
- **Frame rate on Apple Silicon (Robin: "running kind of rough" on an M4 with a 60 Hz Studio Display and a 120 Hz Odyssey G70D, both 5K):**
  - Measured in real windows (Playwright's emulated viewport and pixel ratio made the GPU look far slower than it is; don't trust those runs). The sim (0.5 ms) and draw calls (65) are fine; the cost is pixels.
  - Before: 60 Hz screen 59 fps. 120 Hz screen 57 fps, with 19% of frames held for 3 refreshes: judder.
  - `MIN_FRAME_MS` (`src/data/render.ts`): on screens over ~105 Hz the game draws every other refresh, an even 60. After: 120 Hz screen 93% of frames at 2 refreshes, 0.2% at 3.
  - `ResolutionGovernor` (`src/render/resolution.ts`, tuned in `RESOLUTION`): starts at 3.7 M pixels, steps down 15% after a second under 56 fps, tries a step up after 10 s calm, keeps it only if the next second is calm, and doubles the wait after a failed try. Each change costs one ~80 ms frame. The F3 overlay shows the resolution. On this M4 it climbs to the full 2x in about 30 s.
  - Robin decided: 60 fps on every screen, full sharpness over 120 fps. 120 would need about 1.3x resolution on this M4.
  - `npm run check` 500 of 500, `npm run smoke` 14 of 14.
- **Volume (Robin: "way too loud by default"):** the Sound item on the title and pause screens is now a volume control: ← → in 10% steps, shown as ten cells and a percent; Enter, M or a click on the item mutes. Clicking ◀ or ▶ steps that way, on Sound and Difficulty: before, any click on a value stepped it up (Robin found it). Saved in `localStorage` (`keelwalker.volume`). The default is 40% of the old level (`VOLUME` in `src/data/sound.ts`). ART.md still describes Sound as On/Off.
- **Pointer lock after a real Esc:** Robin checked: the mouse comes back fine.
- **Copy:** Robin read it and is fine with it as it stands. It stays marked placeholder in `copy.ts` and ART.md, since it may change later.
- **Next step:** Phase 4 is done: every check Robin listed is closed. Next phase is Robin's pick.

## 2026-12-28, paused for a restart

- **Phase:** 4, mech lab. Everything is merged to main. Not pushed.
- **Done:**
  - `npm run check` passes: 490 tests in 11.5 s. The 4 timing failures on 12-26 were machine load.
  - Smoke fixes, unverified in one full run:
    - `playwright.config.ts` now uses `channel: 'chromium'`. The headless shell refused pointer lock, and that failed 3 tests on the pre-phase-4 commit too.
    - The phase 3 harness now runs alone, after the rest (a Playwright project with `dependencies`). In a full run it timed out (over 2 min) while sharing the CPU. Alone it passes in 1.4 min: 162 calls, 325k triangles, no leaks over ten restarts. No limit or budget was changed.
    - `smoke/smoke.spec.ts`: the double P test now expects the mouse taken back after Resume, as approved in the design. It used to wait for the mouse to come free, and that window is now too short to catch.
  - In the last full run, 8 of 9 passed, and the phase 3 harness failed on time. The new ordering is untested: the run was stopped for the restart.
- **Next step:**
  1. Run `npm run smoke` once with the new config. All 12 should pass. Look at `test-results/lab.png`, `smoke.png` and the phase 3 shots.
  2. Reviewer pass (read-only) on phase 4: `git diff b7e404c..main`. Fix what it finds.
  3. Robin plays it and checks:
     - pointer lock after a real Esc
     - the over-payload layout at 1280×720, which runs into the footer
     - Back from the lab after the mission ends while paused, which goes to the title
     - the placeholder copy
  4. Finish this entry and commit.

## 2026-12-26, phase 4 menus built

- **Phase:** 4, mech lab. Step 2, builder: title, lab, pause and results screens, on branch `worktree-agent-ab40f0577cda50940`. Not merged.
- **Done:** React screens in `src/ui/menus/`, ported from `docs/art/lab/lab.css`. A plain address opens the title; `?autopilot`, `?scene`, `?seed` and `?look` go straight into the game. The lab saves valid loadouts to `localStorage` (`keelwalker.loadout`). Keyboard alone works everywhere. Shots in `docs/art/lab/built/`. Unit tests in `tests/ui/`, a title to lab to launch smoke test in `smoke/menus.spec.ts`.
- **Broken or unfinished:** In this sandbox, 6 smoke tests fail on main as well: headless Chromium has no sound device (AudioContext console error) and refuses pointer lock. `npm run check` passes, but its timing tests fail if a browser is running at the same time.
- **Decisions, and why:** The human's 8 answers, as given. Resume takes the pointer back from a key press; Chromium allows that.
- **Next step:** The lead reviews the diff and merges. Then the human plays it.

## 2026-12-26, phase 4 design

- **Phase:** 4, mech lab. Step 1, design, done. Waiting for the human's notes. Nothing built.
- **Done:** "Mech lab and menus" section in `docs/ART.md`. Mockups in `docs/art/lab/` (`lab.html`, `lab-alt.html`, `title.html`, `pause.html`, `results.html`), screenshots in `docs/art/lab/shots/`. Fire times in the mockups come from the real sim.
- **Setup:** Node is now 26.15.1 on this Mac, from Homebrew. Checks pass on it.
- **Open questions for the human:** mech-first (`lab.html`, recommended) or fit sheet (`lab-alt.html`); keep the derived "damage a second" figure; should an all-empty loadout block launch; difficulty on the title screen now; four paints (olive, sand, primer, soot); over payload allowed but blocks launch; results 2 s after the end with Retry as default; restart, lab and quit confirm with a second Enter.
- **Needed to build it:** a `PaintId` type; a fast sustained-fire function in the sim (the full `Sim` takes about 27 ms a loadout, too slow for hover, so precompute the 45 weapon sets); a results tally from sim events; Menlo in the HUD font stack.
- **Next step:** the human's notes, then builder, gameplay and grunt as in `prompts/04-mech-lab.md`.

## 2026-12-22, end of day: start here

The state of things for whoever picks this up next, on any computer.

- **Where it stands:** Phases 0, 1 and 3 are done. Phase 2, art, is good enough for now. The Pumphouse mission plays from start to win or loss, and all its sounds are recorded ones. Everything is on `main`. No other branch holds unmerged work.
- **From the human:** The sounds are fine for now. Movement, guns, zoom on Shift and the difficulty all feel good as they are.
- **Next step, the human picks:**
  - `prompts/04-mech-lab.md`. It starts with a design for the human to comment on. Don't build before that.
  - Or a computer voice in the cockpit, with short warnings in our own words ("heat critical", "pumphouse under attack"). Not started. It needs a voice whose license allows this use, noted in `docs/CREDITS.md`.
- **Later:** Visuals closer to MechWarrior 4, real Skiff and Icebreaker art, damage states, the full map, a difficulty choice in the game.
- **Not decided yet:** Shots pass through the place where a lost arm was. Broken legs pass half their damage to the hull.

**Setting up a new computer**

1. Install Node.js 26 (built with 26.15.1) and Git.
2. `git clone https://github.com/smugfox/keelwalker.git`, then in that folder `npm ci` and `npx playwright install chromium`.
3. `npm run dev`, then open http://localhost:5173. Click once to start the sound.
4. If PowerShell blocks `npm`, use `npm.cmd` in its place.
5. `npm run check` takes seconds, `npm run smoke` about 4 minutes. Both passed at the end of this day.

**Not in the repository, on the first computer only**

- The raw sound recordings. The game doesn't need them; only remixing does. To remix, download the files linked in `docs/CREDITS.md` into one folder, unzip the two packs there, and run `node scripts/sounds/bake.mjs <folder> [names]`. `recipes.mjs` expects Work With Sounds files without the `WWS_` at the start, and the gunshots file named `Black%20Powder.wav`. Wikimedia blocks fast downloads: one at a time, about 20 seconds apart.
- The MechWarrior 4 reference files. They stay out of this repo. What was learned from them is in `docs/TUNING-PLAN.md`.

**Worth knowing**

- `?autopilot=1` plays the mission by itself, `?seed=9003` repeats a fight, `?scene=range` is the test range. F4 opens the tuning panel.
- Movement, heat and difficulty numbers change only with the human. They judge feel and sound by playing. Claude can't hear, so it judges mixes by level and frequency.
- The build is 7.8 MB of the 10 MB first load budget: Rapier is most of it, sounds are 2.5 MB.

## 2026-12-22, recorded sounds

- **Phase:** Between 3 and 4. The human listened: fine for now.
- **Done:** Every sound plays a recording of a real machine, mixed by `scripts/sounds`, except the two soft tones for a held lock. In the cockpit, sounds from outside are muffled and the reactor is louder. Sources are in `docs/CREDITS.md`.
- **Measured:** 2.5 MB of sound, 7.8 MB for the whole build.
- **From the human:** The first footsteps were far too loud and sounded like a hammer, wrong for a heavy mech on soft ground. Remade as a deep soft thud with almost no metal, at about 40% of the level. Better now. The rest is fine for now.
- **Broken or unfinished:** The mixes are judged from frequency pictures and levels, not by ear. The human is the only listener.
- **Decisions, and why:** A recording that fails to load falls back to its generated sound. The beam is kept quieter than the cannon and has little above 3 kHz, since the human found the first laser sound too high and annoying.
- **Next step:** Tune by the human's ear. Then maybe a computer voice, and `prompts/04-mech-lab.md`.

## 2026-12-22, phase 3

- **Phase:** 3, content. Built, reviewed and fixed. Waiting for the human to play it.
- **Done:** Pumphouse is the default scene and can be won and lost. All six weapons, lock-on, splash, brine cooling, repair pad, three waves, three enemy pilots with nerve, two small enemies. HUD with the real mission state, effects for every weapon, a full generated sound set. `?scene=range` is the old test range, and `?autopilot=1` plays the mission by itself.
- **Measured:** The autopilot aims well but never dodges or uses cover. It wins 28 of 40 on normal, 17 of 20 on easy and 6 of 20 on hard. A mission takes about 2 to 4 minutes. Sim step 0.04 ms on average, 2.2 ms at worst. Wave 3 with earlier wrecks: 162 draw calls, 324k triangles.
- **Review fixes:** hunters that waited behind cover for ever, mechs that walked into each other and stuck, locks lost to one blocked step, lock box shaking on fast targets. The HUD warns of flares on their way, not of every enemy lock, since hunters hold one most of the time. `tests/standoff.test.ts` covers the first two.
- **Broken or unfinished:**
  - Runner and Breaker are the Trawler design scaled to size. The real Skiff and Icebreaker art is still to do.
  - The runner's rivets hit a player who doesn't dodge 62% of the time. If it feels like being hit every time, raise `RUNNER.restSeconds` in `src/data/pilots.ts` first.
  - Difficulty can't be chosen in the game yet. It's `normal` in `src/data/mission.ts`.
  - The breaker rarely gets to use its mortar, and the player's mech carries no mortar.
- **Decisions, and why:**
  - Enemies carry nothing that hits at once. The human found being hit by the cutter unfair.
  - The mortar leaves at 30 degrees with whatever speed reaches the spot. At full speed the low arc is too flat to clear cover and the high one takes 15 s.
  - Restarting keeps held keys, as decided in phase 1.
- **From the human:** Hard, but they like the challenge for now. Enemy fire feels fair. Runs fine. The sounds are the weak spot: "just beeps and boops", nothing like a real mech game.
- **Next step:** Better sound, or `prompts/04-mech-lab.md`. The human picks.

## 2026-12-22, look D fixes and zoom

- **Phase:** 2, art. On the art branch, with main's new weapon numbers merged in. Not merged back to main yet.
- **Done:** The hull hitbox is refitted to the drawn hulls. A hit now shows as a flash where it lands, with only a hint of tint on the part. Look D's radar reaches 600 m. Look D has soft smoke and dust, new beam, cannon, hit and explosion effects, and new side profiles for both hulls. Holding Shift magnifies 3x, in both cameras. The mouse and the camera shake slow down to match.
- **From the human:** the new weapon numbers feel good. Zoom goes on Shift for now. Look D is good enough for now, but they still want it closer to the feel of MechWarrior 4, later. 240 fps on their machine.
- **Broken or unfinished:**
  - One box can't match a wedge. From the side it still misses about 20% of the drawn hull and has about 15% empty corners. The player's shoulder guards have no hitbox.
  - Smoke cuts off sharply where it meets a mech or a building, and the muzzle smoke is a grey blob from the cockpit.
  - Effect numbers sit in `src/render/world/warEffects.ts`, against rule 5.
- **Decisions, and why:** The bigger hull made the enemy hit more often, so its aim error went from 1.6 to 1.9 degrees. In 20 fights per case it now hits a walking player 29% of the time (31% before) and a weaving one 32% (36% before).
- **Merged:** Look D is in main and is the default. `?look=grey` brings back the grey box. The human wants gameplay next and the visual work (`docs/ART.md`, the street, the other chassis, the full map) later.
- **Next step:** `prompts/03-content.md`, with stand-in models where there is no art.

## 2026-12-22, tuning step 1

- **Phase:** 2, art, still running on its own branch. This is step 1 of `docs/TUNING-PLAN.md`, on main.
- **Done:** All six weapons have their new range, damage, heat, reload and ammo. Only the arc cutter and deck gun are built. Haze moved to 350-1,100 m. The test enemy fights at 200 to 350 m and opens fire within 500 m. A second standing target is 340 m out. The spec has the new weapons, enemy distances, nerve, small enemies and waves.
- **Measured:** 8 fights of up to 90 s per case. The enemy hits a walking player 36% of the time (34% before) and a weaving one 31% (33% before), with about a third fewer shots.
- **Broken or unfinished:**
  - At about 340 m the crosshair covers the whole mech it's aimed at. Fixed by the zoom key.
  - `PUMPHOUSE.waves` still has the old waves. The spec's need the small enemies from phase 3.
  - F4 has no weapon sliders.
- **Decisions, and why:** The enemy's aim error went from 3.5 to 1.6 degrees, because it now shoots from twice as far. The test floor grew to 1,600 m, since targets at 450 m fell off the old one.
- **Next step:** Human plays it. Then the art branch: finish look D.

## 2026-12-22, phase 1

- **Phase:** 1, grey box. Built, reviewed and fixed. Waiting for the human to say the movement feels right.
- **Done:** Movement, torso twist, heat, part damage, arc cutter, deck gun, a standing target and a slow enemy. Procedural walk with planted feet. Mouse and keyboard, chase and cockpit cameras, crosshair, text HUD, generated sounds. F4 tuning panel with copy as JSON.
- **First playtest:** Movement feels good. Fixed since: the laser's sound was too high, the view moved too much to aim, and the enemy's laser couldn't be dodged. The enemy now fires slugs only, with a looser aim. A and D still swing the aim with the legs. Holding the aim still instead was offered and turned down for now.
- **Tuning from the human:** camera shake 0.5 to 0.1. They kept every other F4 value as it was.
- **Review fixes:** feet jumping on stops and reversals, walls stopping a mech that slides along them, guns firing from inside walls, a switched-off enemy walking on, wrecks and the cockpit view sinking into the ground, camera jump cuts on the hill, a foot hanging while pushing a wall, laser tip stepping on fast displays, keys dropped by F4 and restart, and a double P staying paused. `tests/regressions.test.ts` covers most of them.
- **Broken or unfinished:**
  - Sound levels in `audio.ts` and particle sizes in `effects.ts` are still inline, against rule 5. Move them when the real sound and effects are designed.
  - Dragging the step length slider while walking makes planted feet slide. It doesn't happen at a fixed default value.
  - With a target within 20 degrees of the crosshair, shots at something far behind it land about 1 degree off. That is the price of being able to lead a moving target.
  - Nothing has been checked by hand on real hardware except by the human: frame rate, sound, browsers other than Chromium.
- **Open questions for the human:**
  - Heat never gets past about 58 of 100 with these two weapons, so shutdown and coolant can't be judged yet. The numbers are the spec's.
  - The spec says a lost arm passes half of further damage to the hull. In the game shots pass through where the arm was. Change the game or the spec?
  - Broken legs also pass half to the hull, which the spec only says for arms.
- **Decisions, and why:**
  - The human approved the movement. The enemy waits for the first click or driving key.
  - Sliding along a wall costs the share of speed that points into it.
  - Wall directions come from Rapier's contact query. A sweep that starts at a surface can report one up to 40 degrees off.
- **Next step:** Human plays and sends F4 numbers. Then `prompts/02-art.md`, only after they say the movement feels right.

## 2026-12-22, phase 0

- **Phase:** 0, foundation. Done.
- **Done:** Vite and strict TypeScript project, contracts in `src/types.ts`, fixed 60 Hz loop with interpolation, pause and background-tab handling, seeded generator, Rapier behind `PhysicsPort`, F3 overlay, lint rule for the sim boundary (with a test that it fires), flat test scene with a box driven by commands. `npm run check` and `npm run smoke` pass.
- **Broken or unfinished:** Torso, heat, damage, weapons and mouse aim are contracts only. `?autopilot=1` does nothing yet. Frame rate hasn't been checked on real hardware. The production bundle is 5.1 MB of the 10 MB first-load budget, mostly Rapier.
- **Decisions, and why:**
  - Movement doesn't use Rapier's `KinematicCharacterController`. In 0.21.0 it returned zero movement on about 5% of steps on flat ground, and bobbed. `src/physics/rapier.ts` sweeps a capsule and casts a ray down instead. A test checks that every step on open ground moves the full distance.
  - The mover steps straight up onto anything lower than about 1.5 m. Phase 1 should smooth that in the walk.
  - TypeScript is 6.0.3, because `typescript-eslint` doesn't support 7 yet.
  - Yaw 0 faces -Z and positive yaw turns left. Yaw is never wrapped, so interpolation can use a plain lerp.
  - Draw calls include the shadow pass. Six mechs at 25 calls each would be 150 before shadows, so phase 2 needs merged geometry.
  - Readings of the spec: the shoulder mount belongs to the hull. Weapon cycle runs from trigger pull, beam time included. If heat is still 100 when an override ends, the mech shuts down. Six mechs stays the stress test, though the mission peaks at four.
  - Not in the spec, so placeholders: reverse at 40% of top speed, throttle rate, acceleration, braking, mech height and radius (`src/data/testScene.ts`). Projectile speeds and enemy loadouts still need values.
- **Next step:** `prompts/01-grey-box.md`, in a fresh session. `src/data/testScene.ts` gives way to the real chassis table.
