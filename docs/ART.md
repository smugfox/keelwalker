# Art direction

Status: brief only. The art-director agent replaces the sections below in phase 2.

## Brief

Target, set by the human: the look and feel of MechWarrior 4. Heavy, serious military mech combat around the year 2000, but with cleaner modern rendering. Our own designs throughout.

- Mechs are war machines: tens of tons of angular armor plate on exposed joints and actuators. Hunched, wide-shouldered torsos, a small armored cockpit, weapons you can point at and name.
- Paint is worn military: olive, sand, grey, disruptive camo, unit markings, chipped edges, soot, bare metal.
- Each chassis is recognizable from its silhouette alone at 300 m.
- The world is a believable battlefield with weather and distance: rock, scrub, haze, smoke, low sun. Things of known size (trucks, pylons, doors, trees) make the mechs feel huge.
- The cockpit is a real view to fight from. The HUD is a thin military targeting display, not decoration.
- Combat is loud to look at: bright beams, tracers, smoke, sparks, scorched ground.
- Not a toy, not a cartoon, not bright. No ships, boats or nautical shapes.

Tried and rejected by the human: a fishing boat on legs, a steam tug on legs, an upturned hull with ink outlines. All three were too bright, whimsical and literal. They are in the git history at 7a1f3c3.

## Constraints

- Geometry built in code. Flat or simple shaded materials.
- Mech budget: 12k triangles, 25 draw calls or fewer.
- Damage must be visible on the model: scorched plating, exposed frame, missing arms, limp.
- Enemies and friends differ by shape and light pattern as well as color.

## To be written

1. Palette with hex values
2. Silhouette rules per chassis
3. World and lighting
4. Damage states
5. HUD layout, type and components
6. Mech lab layout
