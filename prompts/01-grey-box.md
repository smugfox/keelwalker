# Phase 1: Grey box

Goal: one mech, made of plain grey boxes, that already feels heavy and good to drive. No art, menus or sound design yet.

Read `CLAUDE.md`, `docs/SPEC.md` and `docs/PROGRESS.md`.

Step 1, in parallel:

- `grunt`: put every chassis, weapon, heat and mission number from the spec into typed files in `src/data`, with a test that checks the ranges are sane.
- `gameplay`: movement, torso twist, heat, part damage, the arc cutter and the deck gun, against one static target and one slow enemy that shoots back. Unit tests for each rule.

Step 2, after you've merged those:

- `builder`: keyboard and mouse input, chase camera and cockpit camera, crosshair, plain text readouts for speed, heat and part health, simple thud and shot sounds.
- You: the procedural walk with two-bone IK, feet planted on uneven ground. This decides how the game feels, so do it yourself.

Step 3: have `reviewer` check it, then fix what it finds.

Also build a tuning panel, toggled with F4, with live sliders for acceleration, turn speed, twist speed, step length, body bob, camera shake and camera lag, plus a button that copies the current values as JSON.

Then stop. Tell me what to try and which sliders matter most. I'll play it and send back numbers and notes. Don't start phase 2 until I say the movement feels right.
