# Spec

All numbers are starting points for tuning.

## Pitch

You pilot a keelwalker: a walking war machine, tens of tons of armor and guns. Fights are slow and deliberate. You win by managing heat, picking which limb to shoot, and turning your torso so the right armor takes the hit.

## Pillars

1. **Weight.** Every step, turn and stop has mass.
2. **Heat is the real enemy.** Firing everything is always possible and usually a mistake.
3. **Damage tells a story.** You can see and feel which part is failing.

## Prototype scope

In: one map, three player chassis, six weapons, three enemy mechs, two small enemies, one three-wave mission, a mech lab, HUD, sound, keyboard and mouse.

Out for now: multiplayer, campaign, saves beyond loadout, squadmates. Gamepad and touch come in phase 5 if there's time.

## Scale

1 unit is 1 meter. Mechs stand 8 to 13 m tall. The play area is about 800 m across, bounded by terrain, not invisible walls.

## Movement

- Throttle is persistent. W and S raise and lower it, X stops.
- A and D turn the legs. The mouse turns the torso, up to 110 degrees either side of the legs.
- The view follows the torso. C recenters the legs under it.
- Legs, torso and aim have separate speed limits. Heavier chassis are slower at all three.
- Slopes over 35 degrees slow you, over 50 degrees stop you.
- The walk cycle is procedural, with two-bone IK feet planted on the terrain. The body is a kinematic capsule. Don't simulate the legs with physics.
- Footfalls are sim events, so sound, dust and camera shake line up.

## Chassis

| | Skiff | Trawler | Icebreaker |
|---|---|---|---|
| Role | Scout | All-rounder | Brawler |
| Mass (t) | 30 | 55 | 85 |
| Top speed (m/s) | 24 | 17 | 11 |
| Leg turn (deg/s) | 75 | 52 | 34 |
| Torso twist (deg/s) | 130 | 95 | 65 |
| Payload (t) | 14 | 22 | 31 |
| Hull plating / frame | 52 / 40 | 84 / 62 | 130 / 98 |
| Arm plating / frame | 28 / 20 | 45 / 33 | 70 / 52 |
| Leg plating / frame | 40 / 28 | 62 / 46 | 100 / 72 |

Payload left over after weapons becomes extra plating: 2.5% per ton.

## Damage

Five parts: hull, left arm, right arm, left leg, right leg. Each has plating over a frame.

- Damage hits plating first, then frame.
- Arm frame at zero: the arm and its weapon are gone. Half of any further damage there passes to the hull.
- One leg gone: top speed drops to 40% and the mech limps. Both gone: destroyed.
- Hull frame at zero: destroyed.
- Hull hits from behind do 1.5 times damage.

## Heat

- Range 0 to 100. Base cooling is 7 per second.
- Over 70: warning, cooling drops by 15%.
- At 100: shutdown until heat falls under 50. The pilot can override for 4 seconds, taking 6 hull frame damage per second.
- Coolant flush: 3 charges, each removes 45 heat over 1.5 seconds.
- Standing in a brine pool doubles cooling, so cover and cooling compete.

## Weapons

Three mounts: left arm, right arm, shoulder. Each is its own fire group by default, and groups can be reassigned.

| Weapon | Mount | Tons | Damage | Heat | Cycle (s) | Range (m) | Ammo | Behavior |
|---|---|---|---|---|---|---|---|---|
| Arc cutter | Arm | 5 | 34 over 0.7 s | 24 | 4.5 | 450 | none | Beam. Must be held on target |
| Needle array | Arm | 3 | 12 | 7 | 1.1 | 250 | none | Fast short pulse |
| Rivet gun | Arm | 6 | 1.5 per round | 0.8 | 0.12 | 300 | 400 | Steady stream, slight spread |
| Deck gun | Arm | 10 | 50 | 14 | 5.0 | 650 | 16 | Heavy slug. Lead your target |
| Flare rack | Shoulder | 7 | 11 x 5 | 18 | 6.0 | 600 | 70 | Homes after a 1.2 s lock |
| Depth mortar | Shoulder | 8 | 45, 12 m splash | 16 | 6.0 | 500 | 14 | Arcs over cover |

Shots come from the weapon's muzzle and travel to the point under the crosshair.

## Enemies

| Type | Behavior | Fights at (m) | Opens fire at (m) |
|---|---|---|---|
| Runner | Skiff frame. Circles, goes for your back | 60 to 150 | 250 |
| Hunter | Trawler frame. Holds mid range, uses cover | 200 to 350 | 500 |
| Breaker | Icebreaker frame. Walks at the objective, turns on you when hit | 100 to 250 | 400 |

Enemies follow the same heat, ammo and damage rules as the player. Difficulty changes their aim error and reaction time, not their health.

They shoot in bursts with a rest in between, and carry only weapons whose shots can be seen coming. Crawlers back away from a target closer than 75 m.

| Difficulty | Largest aim error (deg) | Reaction (s) |
|---|---|---|
| Easy | 3.0 | 0.9 |
| Normal | 1.9 | 0.6 |
| Hard | 0.9 | 0.35 |

### Nerve

Each enemy mech has a nerve score from 0 to 10. It starts at 6 and slowly returns there.

- Plating gone on a part: -1. Shutdown: -1. Ally destroyed: -2.
- Lost an arm: -2, second arm -3. Lost a leg: -3.
- Landed a hit on you: +0.5.

At 7 or more it rushes and fires hotter. From 4 to 7 it circles at its own distance. From 2 to 4 it backs into cover and fires less. Under 2 it retreats to cool down, then returns. Breakers keep walking at the pumphouse until nerve falls under 2.

### Small enemies

| Type | Behavior | Speed (m/s) | Health | Weapon |
|---|---|---|---|---|
| Skimmer | Hover sled, attacks in packs | 25 | 15 | Light rivet gun, 200 m |
| Crawler | Tracked gun, stops to fire | 8 | 40 | Light deck gun, 400 m |

One health pool, no heat, no limbs, no nerve. They share simple models to protect the draw call budget.

## Mission: Pumphouse

Defend a pumping station through three waves.

1. One runner and four skimmers
2. Two hunters and three crawlers
3. One breaker, two runners and two crawlers

The pumphouse has 400 health. Its pad slowly repairs plating and reloads ammo, but not frames or lost arms. Win by clearing wave three. Lose if you or the pumphouse go down. Between waves there are 15 seconds to repair.

The mission is the default scene. `?scene=range` opens the test range: two standing targets, one slow enemy, no waves. The shared contracts for all of this are in `src/types.ts`, and the numbers in `src/data/mission.ts`, `enemies.ts` and `drones.ts`.

## HUD

Must show: throttle and speed, torso angle against leg direction, heat, coolant charges, weapon status and ammo, part damage for you and your target, radar, target range and lock, objective and pumphouse health.

Test: a new player can tell which way their legs point without thinking about it.

Never rely on color alone. HUD text is at least 13 px.

## Mech lab

Pick a chassis, fit three mounts, assign fire groups, choose paint. Show how payload trades against plating, and how long the loadout can fire before it overheats. Invalid loadouts explain why.

## Performance budget

Measured at 1080p with six mechs fighting.

- 60 fps on a 2020 M1 laptop. 45 fps on a GTX 1060 class desktop.
- Sim step under 3 ms. Under 200 draw calls. Under 400k triangles.
- First load under 10 MB. Memory under 500 MB and flat after ten minutes.

A headless test machine may have no GPU, so its frame rate means nothing. There, check draw calls, triangles, sim time and memory. Frame rate is checked by the human on real hardware with the F3 overlay.

## Autopilot

`?autopilot=1` plays the mission with simple rules. `?seed=N` fixes the random seed. The sim can also run a mission headless, with no rendering, as fast as it can. Used for smoke tests and balance runs.
