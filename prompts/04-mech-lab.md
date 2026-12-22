# Phase 4: Mech lab and menus

Read `CLAUDE.md`, `docs/SPEC.md`, `docs/ART.md` and `docs/PROGRESS.md`.

1. `art-director` designs the mech lab, title, pause and results screens in `docs/ART.md`. Include empty, invalid, hover, focus and disabled states. The mech is the centerpiece and updates live as parts change.
2. Show me the design before building. I'm a product designer and I'll have notes.
3. `builder` builds it in React. `grunt` writes tests for loadout rules: weight limits, mount types, plating from spare payload, saving and restoring.

The lab has to make one trade-off obvious: more firepower means less plating and more heat. Show how many seconds a loadout can fire before it overheats, worked out by the sim, not an estimate.

Loadouts save in the browser. A missing or broken save falls back to a default without an error.

Everything works by keyboard. Run `reviewer`, update `docs/PROGRESS.md` and stop.
