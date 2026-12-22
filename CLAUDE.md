# Keelwalker

An original mech combat sim that runs in the browser. Slow, heavy walking machines, with heat, torso twist and limb damage.

Read `docs/SPEC.md` before writing code. Read `docs/PROGRESS.md` at the start of a session and update it at the end.

## Original work only

This is its own game in a familiar genre. Don't use names, factions, mech designs, maps, logos, story, UI layouts, sounds or music from any existing game or show. Don't trace or closely imitate one either. If a design starts to look like one specific mech, logo or screen from a known property, change it and say so.

The human has set MechWarrior 4 as the target for overall look and feel: its tone, scale, grit, lighting, cockpit view and combat. That covers style only. Mechs, names, factions, HUD layout and maps are still our own. This is a local portfolio project.

Third-party assets need a license that allows this use. Record each one in `docs/CREDITS.md` with its source and license. Prefer geometry and audio generated in code.

## Stack

- TypeScript in strict mode, Vite
- Three.js for rendering
- Rapier (`@dimforge/rapier3d-compat`) for collisions, ray casts and debris
- React for menus, HUD and mech lab only
- Vitest for the sim, Playwright for smoke tests and screenshots

Pin exact versions. Check the installed package's types before using an API you aren't sure about.

## Architecture

```
src/
  sim/      Game rules. Plain TypeScript
  data/     Tuning numbers and content
  render/   Three.js scene, mechs, effects, camera
  physics/  Rapier wrapper
  input/    Keyboard, mouse, gamepad, touch. Produces commands
  audio/    Web Audio
  ui/       React: HUD, menus, mech lab
  types.ts  Shared contracts
tests/
```

Hard rules:

1. `sim/` never imports from `render/`, `ui/`, `audio/`, `three` or `react`. It reaches physics only through an interface in `types.ts`.
2. The sim runs at a fixed 60 Hz step. Rendering interpolates between steps.
3. The sim takes commands in and returns state and events. Rendering, audio and UI read those and never change sim state.
4. Randomness in the sim comes from a seeded generator, never `Math.random`.
5. Tuning numbers live in `src/data/`, not inline.
6. React never re-renders per frame. Fast HUD values are written through refs or a canvas.
7. No allocations in per-frame loops. Pool projectiles, particles and temporary vectors.

## Who does what

The main session is the lead. It owns `types.ts`, `CLAUDE.md`, `docs/SPEC.md`, merges and final decisions.

| Agent | Give it | Owns |
|---|---|---|
| `art-director` | Look, silhouettes, world, HUD and mech lab design | `docs/ART.md`, `src/render/mechs`, `src/render/world` |
| `gameplay` | Movement, heat, damage, weapons, AI | `src/sim`, `src/physics` |
| `builder` | UI components, input, audio, effects, camera | `src/ui`, `src/input`, `src/audio`, rest of `src/render` |
| `grunt` | Work with a complete spec and no judgment calls | `src/data`, `tests` |
| `reviewer` | Checking finished work. Read-only | nothing |

Delegation rules:

- Agents start with no memory of this conversation. Each task states the goal, files to read, files it may edit, and how to tell it's done.
- Run agents in parallel only when their folders don't overlap.
- An agent that needs a change in `types.ts` stops and asks the lead.
- The lead reads the diff before merging. An agent saying it's done isn't proof.
- Movement and heat tuning stay with the lead and the human. Don't delegate feel.
- Small fixes are quicker done directly than delegated.

## Definition of done

- `npm run check` passes (types, lint, unit tests)
- `npm run smoke` passes, with a screenshot someone has looked at
- Frame budget in `docs/SPEC.md` still met
- `docs/PROGRESS.md` updated

Report failures plainly. Never weaken a test or a budget to get a pass.

Commit after each working step with a short message. Don't push unless asked.
