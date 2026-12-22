# Progress

Newest first. Keep each entry short.

## Template

- **Phase:**
- **Done:**
- **Broken or unfinished:**
- **Decisions, and why:**
- **Next step:**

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
