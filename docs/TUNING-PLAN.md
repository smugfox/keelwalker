# Tuning plan: closer to the MechWarrior 4 feel

**Status: approved.** Step 1 is in the game, waiting for a playtest. `docs/SPEC.md` has the numbers to build from; this file keeps the reasons. The tables show the values from before the change.

Based on stats and enemy scripts read from the reference game. It guides ranges, rhythm and enemy behavior. Names, mechs, maps and story stay our own, and no reference files go in this repo.

## Not changing

- Movement, turning and walking. The human approved them.
- A and D swinging the aim with the legs.
- Heat rules: cooling, warning, shutdown, override, coolant.
- Mech strength, until step 1 has been played.

## 1. Weapons: longer range, bigger and slower shots

The reference game's main guns reach 300 to 1,000 m, and its enemies most often open fire at 500 m. Ours stop at 180 to 420 m.

Our reload times are already close: four of six weapons take 3.3 to 4.5 s, against 3 to 8 s. This is a nudge.

| Weapon | Range (m) | Damage | Heat | Cycle (s) | Ammo | Shot speed (m/s) |
|---|---|---|---|---|---|---|
| Arc cutter | 300 → 450 | 26 → 34 | 17 → 24 | 3.3 → 4.5 | none | beam |
| Needle array | 180 → 250 | 12 | 7 | 1.1 | none | instant |
| Rivet gun | 220 → 300 | 1.5 | 0.8 | 0.12 | 400 | 260 → 350 |
| Deck gun | 420 → 650 | 34 → 50 | 8 → 14 | 3.4 → 5.0 | 24 → 16 | 140 → 300 |
| Flare rack | 350 → 600 | 8 x 5 → 11 x 5 | 12 → 18 | 4.5 → 6.0 | 96 → 70 | 70 → 120 |
| Depth mortar | 380 → 500 | 30 → 45 | 10 → 16 | 4.0 → 6.0 | 20 → 14 | 65 → 75 |

- Damage over time stays within about 4% for every weapon, and total damage carried within about 5%. Shots just land harder and less often.
- Shots must be faster to suit the range. A deck gun slug takes 3 s to reach 420 m today, and would take 2.2 s to reach 650 m.
- The mortar needs the extra speed: at 65 m/s it can't reach past about 430 m on flat ground.
- Fog has to move from 200-700 m to about 350-1,100 m, or targets at full range are hidden. That may cost frame rate, so check the budget.
- A mech at 600 m is only about 20 pixels tall. If that's too small to aim at, add a zoom key.

### What it does to heat

Rough model: standing still, firing everything nonstop, no coolant.

| Loadout | Warning now | Shutdown now | Warning after | Shutdown after |
|---|---|---|---|---|
| Arc cutter + deck gun (today's build) | never | never | 37 s | 55 s |
| Two arc cutters | 14 s | 23 s | 10 s | 18 s |
| Arc cutter + deck gun + flare rack | 14 s | 23 s | 6 s | 15 s |
| Two arc cutters + flare rack | 7 s | 11 s | 5 s | 9 s |
| Two deck guns | never | never | never | never |

Heat feels absent today mainly because the build has only two weapons. Two deck guns stay cool on purpose: they pay in weight and run dry after 16 shots each.

### Watch for

If every shot hits the hull, three weapons kill a Trawler in about 4 to 5 s, now and after. Misses and turning armor stretch that a lot. If fights still end too fast, raise plating and frame by about 40% as a separate change.

## 2. Enemies: distance, aim and nerve

**Distance.** Each type fights where its weapons suit it. Today's test enemy holds 90 to 160 m.

| Type | Fights at (m) | Opens fire at (m) |
|---|---|---|
| Runner | 60 to 150 | 250 |
| Hunter | 200 to 350 | 500 |
| Breaker | 100 to 250 | 400 |

**Aim.** The same error misses by more at long range, so it has to shrink. Today it is up to 3.5 degrees, about 8 m off at 125 m.

| Difficulty | Largest aim error (deg) | Miss at 300 m | Reaction (s) |
|---|---|---|---|
| Easy | 3.0 | up to 16 m | 0.9 |
| Normal | 1.9 | up to 8 m | 0.6 |
| Hard | 0.9 | up to 5 m | 0.35 |

**Nerve.** Each enemy has a nerve score from 0 to 10, starting at 6 and slowly returning there.

| Event | Nerve |
|---|---|
| Plating gone on a part | -1 |
| Shuts down from heat | -1 |
| Ally destroyed | -2 |
| Loses an arm | -2, second arm -3 |
| Loses a leg | -3 |
| Lands a hit on you | +0.5 |

| Nerve | What it does |
|---|---|
| 7 to 10 | Rushes and fires hotter |
| 4 to 7 | Circles at its own distance |
| 2 to 4 | Backs into cover, takes fewer shots |
| 0 to 2 | Retreats to cool down, then returns |

Difficulty still changes only aim and reaction, as the spec says. Breakers keep walking at the pumphouse unless nerve falls under 2.

## 3. Small targets

Reference missions mix a few mechs with many tanks, turrets and aircraft. That makes your mech feel big. **This adds to the spec's scope**, which has three enemy types.

| New enemy | Behavior | Health | Weapon |
|---|---|---|---|
| Skimmer | Fast hover sled, 25 m/s, attacks in packs | 15 | Light rivet gun, 200 m |
| Crawler | Slow tracked gun, 8 m/s, stops to fire | 40 | Light deck gun, 400 m |

One health pool, no heat, no limbs, and simple shared models to protect the draw call budget. No aircraft for now.

| Wave | Now | Proposed |
|---|---|---|
| 1 | 2 runners | 1 runner, 4 skimmers |
| 2 | 2 hunters, 1 runner | 2 hunters, 3 crawlers |
| 3 | 1 breaker, 2 runners | 1 breaker, 2 runners, 2 crawlers |

## Order

1. **Weapons, fog and test enemy.** Only the arc cutter and deck gun exist, so this is small. The human plays it and sends F4 numbers.
2. **Finish phase 2 art.** The map's cover should suit fights at 150 to 400 m.
3. **Phase 3 content.** The other four weapons, the three enemy types with nerve, then small targets.
4. **Phase 5 balance.** Many automated missions to check win rate, fight length and heat.

Each step needs `npm run check`, `npm run smoke` and a playtest before the next. Every number is a starting point.
