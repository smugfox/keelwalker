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
6. ~~Mech lab layout~~ Designed and approved, below. The mech view and the paints are built; the screens are not.

## Mech lab and menus

Status: approved by the human as it is, 2026-12-26. Built so far: the four paints and the lab's mech view (see "The live mech, as built"). The screens are still to build. Mockups are in `docs/art/lab/` (open the `.html` files in a browser, no build step), screenshots in `docs/art/lab/shots/`.

| Screen | Mockup | Shots (1920x1080, and `-1280` for 1280x720) |
|---|---|---|
| Mech lab, recommended | `lab.html` | `lab-1` main, `lab-2` part previewed, `lab-3` over payload, `lab-4` empty mount and no overheat, `lab-5` Skiff stand-in, `lab-states` every control state |
| Mech lab, alternative | `lab-alt.html` | `lab-alt` |
| Title | `title.html` | `title-1`, `title-2` with Controls open |
| Pause | `pause.html` | `pause-1`, `pause-2` asking before it restarts |
| Results | `results.html` | `results-1` won, `results-2` lost |

All copy is placeholder: short, plain, to be rewritten. Results numbers are samples. Lab numbers are real: spec tables, and fire times from the sim (see "Numbers").

### What the lab is for

A tool used between every mission, read at rest. The mech and three figures come first: firepower, plating, fire time. Changing a part moves all three at once, and that is the whole lesson: more guns, less plating, more heat.

It continues look D so the lab and the cockpit read as one machine: pale green line on near black, one monospace family, small uppercase labels, key caps, corner brackets (the HUD's lock box) to mark what is selected on the mech. It differs from the HUD where a screen read at rest should: solid background not glass, no text shadow, bigger body size, sentences in sentence case.

Not allowed: glows, gradients as decoration, rounded corners, drop shadows, cards round every group, a label above every heading, more than the four sizes below, any color not in the table.

### Color

| Token | Hex | Use | Contrast on `bg` |
|---|---|---|---|
| `bg` | `#0a0f0c` | Screen background, panels over the game picture | |
| `hover` | `#161f19` | Row under the mouse | |
| `fill` | `#1f2b23` | Selected or fitted row, focused menu item | |
| `rule` | `#33423a` | Hairlines between groups, idle borders | |
| `off` | `#5f705f` | Disabled names and controls only | 3.7 |
| `dim` | `#8aa089` | Labels, units, secondary text, reasons | 6.9 |
| `line` | `#cdeccb` | Text, strokes, solid fills (the HUD's `--line`) | 15.1 |
| `warn` | `#ffc55e` | Worse, caution, the warning heat level (HUD `--warn`) | 12.3 |
| `bad` | `#ff6447` | Invalid, shutdown level, lost, mission lost (HUD `--bad`) | 6.6 |
| `ink` | `#0a0f0c` | Text on a solid `line` fill | 15.1 on `line` |

Color never carries meaning alone. Each use of `warn` or `bad` comes with a mark and words: an arrow and "shorter", a bang and a sentence, a cross and "Mission lost". A preview is dashed `line`, not a new color.

Over the game picture (pause, results, title with Controls open) the picture is dimmed with `rgb(10 15 12 / 78%)`, 86% on results. Panels on top are solid `bg` with a 1 px `rule` border.

### Type

One family: `Consolas, Menlo, 'DejaVu Sans Mono', 'Lucida Console', monospace`. System fonts only. This is the HUD's stack with Menlo added, because macOS has none of the others. The HUD should take the same stack (request below).

| Size | Weight | Use |
|---|---|---|
| 13 px | 400 | Labels, units, key caps, captions, footers. The floor: nothing smaller |
| 15 px | 400, 700 for selected or fitted | Everything else: rows, values, sentences |
| 20 px | 700 | Screen name, chassis name on the stage. 400 for menu items |
| 34 px (28 px compact) | 700 | The three figures in the lab; the heading of a menu screen |

Uppercase with `letter-spacing: 0.04em` for labels, names and values. Sentences (reasons, descriptions, confirmations) are sentence case with `0.01em`. Numbers use `font-variant-numeric: tabular-nums`. Line height 1.35. No radius anywhere.

### Spacing

Steps: 4, 8, 12, 16, 20, 24, 32. Screen padding 32 (20 compact). Column gap 32 (20). A section label is 28 high (24) with a 1 px `rule` under it and 8 (4) below. Rows are 40 high (28), mount rows 52 (34). Row padding: 26 left (room for the mark), 10 right.

### Lab layout

Reference size 1920x1080. Four rows, three columns. The same three columns run through the main row and the band, so each figure sits under the thing that drives it.

```
+----------------------------------------------------------------------------------------+
| MECH LAB   saved                                  [Esc Back] [R Reset] [L Launch: ...] |  header 64
+-----------------+----------------------------------------+-----------------------------+
| CHASSIS         | TRAWLER                                | MOUNTS      fire group keys |
|  table, the     |   height rule   the mech, live         |  3 rows, each with 1 2 3    |
|  column heads   |   tags with leader lines to mounts     | FIT <mount>                 |  main
|  are the choice |   brackets on the selected mount       |  weapon list, 7 rows        |  (fills)
| PAINT           |                                        |  one line about the weapon  |
|  2 x 2          |                       Q E turn, Home   |                             |
+-----------------+----------------------------------------+-----------------------------+
| FIREPOWER       | PAYLOAD AND PLATING                    | SUSTAINED FIRE              |
|  26.7           |  +0%     payload bar, a block a weapon |  15.0 s   heat trace        |  band 236
|  per mount      |  plating per part                      |  heat in, cooling           |
+-----------------+----------------------------------------+-----------------------------+
| keys                                                                                   |  footer 44
+----------------------------------------------------------------------------------------+
     392                       fills (872)                           528
```

| | 1920x1080 | Compact: under 1600 wide or under 900 high, down to 1280x720 |
|---|---|---|
| Rows: header, main, band, footer | 64, fill (736), 236, 44 | 48, fill (460), 176, 36 |
| Columns: left, stage, right | 392, fill (872), 528 | 340, fill (460), 400 |
| Padding, column gap | 32, 32 | 20, 20 |
| Main top padding, band padding | 20, 14 | 12, 8 |
| Row, mount row | 40, 52 | 28, 34 |
| Chassis table rows, head | 30, 56 | 24, 44; cells drop to 13 px |
| Big figure | 34 | 28 |

Type does not shrink in compact, rows and gutters do. Three things are dropped in compact: the long halves of two section labels and the footer hint (class `x` in the mockup). Stage tags move in closer (see the mockup's `.c-trawler .t-*` rules for both sets of positions). Below 1280x720 the page scrolls; that size is not designed.

Between the two sizes the columns stay fixed and the stage takes the slack. Above 1920 the stage keeps growing and the mech with it, up to the height of the main row.

### Lab content, by region

**Header.** "Mech lab", 20 px bold. Save status beside it, 13 px: "Saved" in `dim`, or "Not saved: over payload by 1 t" in `bad`. Right: Back, Reset, Launch buttons, each with its key cap. Launch is the one solid button. When the loadout is invalid, the reason is written to the left of Launch in `bad` sentence case and Launch is dashed and inert.

**Chassis (left).** A table, 84 px label column and three equal columns. The column heads are a radio group: name (15 px bold) over mass (13 px `dim`). Rows: role, speed m/s, turn deg/s, twist deg/s, payload t (bold), height m, then hull, arms, legs as `plating / frame`. All from `src/data/chassis.ts`. The chosen column is filled `fill` with 1 px `line` sides, a 4 px `line` top and a dot before the name. A table because the chassis choice is itself a three-way trade, and all nine numbers of each are needed to make it.

**Paint (left).** Radio group, 2 x 2, each 52 high: a 44x30 chip (base coat and camo dark split on the diagonal, unit stripe at the right edge), the name, the pattern under it in `dim`. Chosen: `fill`, `line` border, dot at the right. Four paints, proposed:

| Id | Name | Base, alt | Camo mid, dark, kind | Stripe, marks |
|---|---|---|---|---|
| `olive` | Olive, blotch | `#58573f`, `#4b4e39` | `#97a283`, `#66594b`, blotch (seed 3) | `#7c3423`, `#b5af92` |
| `sand` | Sand, blotch | `#8f7f5e`, `#7b6d52` | `#b3a88f`, `#7d6c58`, blotch (5) | `#2f3b33`, `#2a2b26` |
| `primer` | Primer, splinter | `#624236`, `#543a30` | `#a59a8e`, `#6e625a`, splinter (11) | `#b5af92`, `#b5af92` |
| `soot` | Soot, splinter | `#4b5049`, `#41463f` | `#9aa093`, `#5c6058`, splinter (2) | `#a8842c`, `#8f8b76` |

Olive is today's player paint, unchanged. The others are `PaintD` and `Camo` overrides of it; the rest of `PLAYER_D` stays. They were rendered on the model to check them: `docs/art/lab/img/trawler-sand.png`, `-primer.png`, `-soot.png`. No grey: grey splinter is the enemy's.

Built: the table is `PAINTS` in `src/render/mechs/paints.ts`, with the enemy's paint as a fifth row. A mech's paint is its loadout's `paint`. Its hull shape still follows its side. The paint id `grey` is not a paint: a drawn mech that carries it (the test range, test loadouts) gets its side's own, olive or enemy.

**Stage (center).** Chassis name 20 px bold top left, role and mass under it in 13 px `dim`. The mech (see "The live mech"). On it:

- A height rule down the left edge of the mech's box: a tick each meter from 0 to 13, longer at 0, 5 and 10 with labels, and a brighter tick with a dotted line at this chassis's height, labeled ("11.0 m"). The camera never moves, so the rule shows how much bigger an Icebreaker is than a Skiff.
- One tag for each mount, joined to its hardpoint by a 1 px line: mount and fire group in 13 px `dim` ("R arm · grp 2"), weapon in 15 px. The selected mount's tag has a `line` border and bold name, and its hardpoint is marked with four corner brackets, the HUD lock box. Tags are clickable for the mouse (same as choosing the mount row) and are not tab stops.
- Bottom right, 13 px: key caps Q, E "turn", Home "front".
- For Skiff and Icebreaker only, a dashed 13 px tag under the name: "Stand-in model: Trawler shape, scaled". It goes when they have their own models.

The mech's left arm is on the right of the screen, as it is when you face someone. The tags and lines carry that, so the lists can stay in pilot order: left, right, shoulder.

**Mounts (right, top).** Three rows in a list: mount name (13 px), weapon name, tons, then a 1-2-3 fire group control (three 30 px squares; the chosen one is solid `line` with `ink` text). The label row explains the groups with key caps: 1 LMB, 2 RMB, 3 MMB. The selected mount is `fill` with a 4 px `line` left bar and a dot. Any number of mounts may share a group.

**Fit list (right, under mounts).** Label "Fit left arm" and the mount's type. A column head row, then: Empty, the weapons of this mount type, then the weapons of the other type, disabled. Columns: weapon, t, dmg, heat, cycle, range, ammo, from `src/data/weapons.ts`. Flare rack damage reads "11×5". Unlimited ammo reads "∞" with the accessible name "no ammo needed". The fitted row is `fill` with a dot and bold. A weapon that would take the loadout over payload has its tons in `warn` with a bang ("10!") and can still be fitted. Disabled rows show the name in `off`, a dash for the mark, and the reason in `dim` in place of the numbers: "Shoulder mount only" or "Arm mount only".

Under the list, one or two sentence-case lines about the row under focus or hover, else the fitted weapon: what it does, its damage and heat a second, and, in `warn`, "Fitting it here puts you 1 t over payload" when true.

**Band.** Three instruments. Each: section label, one 34 px figure with a 13 px caption beside it, then detail.

1. *Firepower.* Figure: damage a second with every weapon firing and every shot hitting, the sum of `damage × count ÷ cycle`, one decimal. Under it one line a mount: mount, weapon, its share. This is arithmetic on the weapon table, not a new stat. It is here so "more firepower" has a number.
2. *Payload and plating.* Label right: "22 of 22 t used · each spare ton adds 2.5% plating". Figure: the plating bonus, "+17.5%". Then the payload bar, 44 high (32): its full width is the chassis payload; each fitted weapon is a solid `line` block as wide as its tons, labeled with its tons, in mount order, with the mount named under it; what is left is a hatched block labeled with its tons and "Spare" under it; a 2 px line marks the payload limit. Under the bar: "Plating: hull 99 · arms 53 · legs 73 · frame does not change".
3. *Sustained fire.* Figure: seconds of fire before shutdown, "15.0 s", caption "to shutdown". Then the heat trace: heat (0 to 100) against time (0 to 60 s, fixed so loadouts compare), a 2 px `line` polyline of the sim's own run, a dashed `warn` line at 70 labeled "Warning", a dotted `bad` line at 100 labeled "Shutdown", and a 1 px drop line at the moment of shutdown labeled with the time. Under it: "Heat in 11.1 a second · cooling 7.0 a second" (heat in is the sum of `heat ÷ cycle`).

**Footer.** Keys, 13 px: Tab next section, arrows move, Enter fit, 1 2 3 fire group, Del empty the mount, Q E turn mech.

### Lab states

Shown in `lab-2` to `lab-5` and `lab-states`.

**A part is previewed** (`lab-2`). Hovering a row, or moving keyboard focus onto it, previews it without fitting. After 150 ms: the mech shows the part; the mount's tag and brackets turn dashed and the tag says "preview"; each instrument shows the would-be value with a change beside it. Changes read as an arrow, the amount and a word: "▲ 17.5 more", "▼ 5.6 s shorter". Better is `line`, worse is `warn`. Old plating values stay in `dim` before an arrow: "hull 84 → 99". The bar draws the candidate block dashed. The trace keeps the current run as a thin `dim` line and draws the candidate dashed. Leaving the row puts everything back. The same preview applies to chassis columns and paints.

**Invalid: over payload** (`lab-3`). Allowed to exist, so it can be fixed from any mount. The plating figure is replaced by "1 t over" in `bad`; the bar extends past the limit line with a dashed, hatched `bad` block; under it, a boxed bang and: "Over payload by 1 t. Swap or empty a mount, or pick a chassis that carries more. You can't launch like this." The header says "Not saved" and "Can't launch", and Launch is dashed. Nothing is written to the save while invalid; the last valid loadout stays saved.

**Invalid: nothing fitted.** Same pattern, in `warn`: "No weapons fitted. Fit at least one to launch." Firepower reads 0.0, fire time reads a dash.

**Wrong mount type.** Cannot be reached by hand: those rows are disabled, with the reason. From a broken save it is dropped silently (see "Saving").

**Empty mount** (`lab-4`, `lab-5`). Mount row: "Empty" in `dim` inside a 1 px dashed `off` box, 0 t, fire groups dashed and inert. The model shows the blanking plate (arms) or nothing (shoulder). Its tag reads "Empty". In the fit list, Empty is the fitted row.

**Never overheats** (`lab-4`). When the sim's run reaches 120 s with no shutdown, the figure reads "No limit" and the caption "Heat peaks at 32 of 100", with a second line when a weapon runs out first: "Deck gun runs dry at 75 s". The trace runs the full width.

**Stand-in model** (`lab-5`). As described under Stage.

**Control states.** One row in `lab-states` for each.

| Control | Default | Hover | Focus | Selected or fitted | Disabled | Invalid or warning | Empty |
|---|---|---|---|---|---|---|---|
| List row (weapon, mount) | 15 px `line` on `bg`, 4 px clear left edge | `hover` fill, left edge `dim` | 2 px `line` outline inset 2 px, caret ▶ in the mark column | `fill`, left edge `line`, dot ●, bold | name `off`, dash in the mark column, reason in `dim` | tons in `warn` with "!" (would go over) | "Empty" in `dim`; in a mount row, inside a dashed box |
| Fire group square | 1 px `dim` border, `dim` digit | `line` border and digit, `fill` | 2 px `line` outline, 2 px off | solid `line`, `ink` bold digit | dashed `off` (mount is empty) | none | none |
| Chassis column head | name bold, mass `dim`, `rule` under | `hover`, 4 px `dim` top | 2 px `line` outline inset 4 px | `fill` column, `line` sides, 4 px `line` top, dot | none | none: a chassis is never invalid, a loadout is | none |
| Paint | 1 px `rule` border | `hover`, `dim` border | 2 px `line` outline, 3 px off | `fill`, `line` border, dot, bold | none | none | none |
| Button | 1 px `line` border, bold, key cap | `fill` | 2 px `line` outline, 3 px off | primary (Launch): solid `line`, `ink` text | dashed `off` border and text | reason in `bad` beside it | none |
| Menu item | 20 px | `hover`, left edge `dim` | `fill`, left edge `line`, caret, bold, outline | same as focus | `off` | asking: `warn` left edge and a question | none |

Focus is always the 2 px outline plus a second sign (caret, or the gap of the offset), never a color change alone. Focus rings show for keyboard focus only (`:focus-visible`).

### Keyboard, lab

Everything is reachable without a mouse. Tab order: Chassis, Paint, Mounts, Fit list, Launch, Reset, Back, then round again. Each of the first four is one tab stop with arrow keys inside it. On opening, focus is on the selected mount row (left arm).

| Where | Key | Does |
|---|---|---|
| Anywhere | Tab, Shift+Tab | Next, previous section |
| Anywhere | L | Launch, if valid. If not, moves focus to Launch, which reads out the reason |
| Anywhere | R | Reset to the default loadout. Asks first: the button reads "Reset? Enter again", Esc cancels |
| Anywhere | Esc | In the fit list: back to its mount row. Elsewhere: leave the lab for where it was opened from |
| Anywhere | Q, E | Turn the mech 30 degrees left, right. Held: keeps turning |
| Anywhere | Home | Mech back to the front view |
| Chassis | ←, → | Move along the heads. Focus previews. Wraps |
| Chassis | Enter, Space | Choose the chassis |
| Paint | arrows | Move in the 2 x 2. Focus previews |
| Paint | Enter, Space | Choose the paint |
| Mounts | ↑, ↓ | Move between mounts. The mount under focus is the selected one: the fit list follows |
| Mounts | Enter, → | Into the fit list, on the fitted row |
| Mounts, fit list | 1, 2, 3 | Set the selected mount's fire group |
| Mounts, fit list | Del, Backspace | Empty the selected mount |
| Fit list | ↑, ↓ | Move. Focus previews. Disabled rows take focus and read their reason; they are not skipped |
| Fit list | Enter, Space | Fit the row. Focus stays, so the next arrow previews again. On a disabled row: nothing |
| Fit list | ← | Back to the mount row |
| Buttons | Enter, Space | Press |

Launch stays focusable when it is blocked (`aria-disabled`, not `disabled`). Roles: chassis and paint are `radiogroup`, mounts and the fit list are `listbox` with `option`, fire groups are a `radiogroup` inside the row, reached by 1 2 3 from the keyboard and by click from the mouse. The three figures sit in one `aria-live="polite"` region, so a fit is spoken as its result.

Mouse: click a mount row or its tag to select, click a row to fit, click a fire group square, drag on the stage to turn the mech, double-click the stage for the front view.

### The live mech

One model, one fixed camera, lit to be read.

- **Model.** `trawlerD(LAYOUTS[chassis], loadout, false)` through `shipDesign`, on the `GreyMech` rig, standing still (the walk at rest, a few steps of settling). The player's own materials: `armorMaps` for the paint, bump 1.6, roughness 1, metalness 0.2.
- **Camera.** Perspective, 17 degree vertical field of view, 60 m from the mech's feet, 9.5 m up, 28 degrees round toward the mech's left from dead ahead, looking at (0, 7.9, 0). Canvas 4:5, as tall as the main row. A long lens on purpose: little distortion, like a recognition drawing. The camera is the same for all three chassis and never moves.
- **Turning.** Q and E turn the mech, not the camera, 30 degrees a press, eased over 150 ms; dragging turns it freely; Home returns to the front. Nothing spins by itself.
- **Light.** Hemisphere `#b9c4cc` over `#6a5a45` at 1.7. Key `#fff1d8` at 2.4 from (-16, 30, -30), casting the only shadow (2048 map). Fill `#9fb2c6` at 1.1 from (26, 12, -20), no shadow. ACES tone mapping at exposure 1.25, against 0.92 in the field, so plate edges and dark undersides read on a dark screen. Clear to transparent: the page's `bg` shows through. A floor that only takes the shadow (`ShadowMaterial`, opacity 0.55).
- **What changes when.** A fit or a preview rebuilds the geometry for that loadout (cache by chassis and the three weapons, as `lookD` does) and swaps it with no animation. Chassis: the same model at that chassis's layout, so it grows or shrinks against the rule. Paint: the materials' maps and the vertex colors. Selected mount: brackets and tag only.
- **Tags and brackets.** Each frame that is drawn, project `layout.muzzles[mount]` (in the torso's frame) to the screen. The leader line ends there. Brackets are a box round the weapon: the arm's hit box for arms, 2.4 x 1.8 m round the muzzle for the shoulder.
- **Cost.** Draw only when something changed or while turning, not every frame. One mech and one shadow pass: inside the mech budget.

In the mockups the mech is the real model, rendered to PNG with exactly these settings (`docs/art/lab/img/`), and the tag positions are placed by eye.

### The live mech, as built

`src/render/world/labView.ts`, class `LabView`. Its use is written at the top of the file. It matches the section above, with these additions and differences:

- `projectMounts()` gives, for each mount, the muzzle, the bracket box and `hidden`: true when the hull or the other arm is in front of the muzzle. With the mech turned away, draw that mount's line and brackets dashed or leave them out; the tag stays.
- `projectHeight(meters)` gives the canvas point for a height above the floor, for the ticks of the height rule.
- Chassis and paint previews go through `setLoadout`; `setPreview` is for a part on a mount.
- The stance is the walk at rest after 90 steps of settling. It is the same for every fit of a chassis, so a part swaps in without the mech shifting.
- Geometry is kept for the last 16 fits. The four paints' textures are baked in the background after the first draw.

Shots of it, 589x736, in `docs/art/lab/build/`:

| Shot | Shows |
|---|---|
| `trawler-olive`, `-sand`, `-primer`, `-soot` | The four paints |
| `skiff-olive`, `icebreaker-olive` | The stand-ins, same camera |
| `trawler-empty-left`, `trawler-empty-all` | Blanking plates on the arms, a bare hardpoint on the deck |
| `trawler-preview-needle`, `trawler-preview-mortar` | `setPreview` on an arm and on the shoulder |
| `marks-trawler`, `-skiff`, `-icebreaker` | The projected muzzles, bracket boxes and height rule, drawn over it by a test page |
| `marks-turn-1`, `-turn-3`, `-back`, `-side` | Turned by E once, E three times, and dragged to the back and side. Hidden mounts are dashed |
| `game-mission-chase`, `game-mission-player`, `game-range-enemy` | The field after the change. The last two match `main` pixel for pixel |

Measured, software renderer: 23 draw calls and 16.6k triangles a draw, shadow pass and floor included (12 and 8.4k for the mech, as in the field). No draws while nothing changes. First loadout 220 ms, of which most is baking one paint; a new fit or chassis 5 to 11 ms; a paint already baked 10 ms; a fit seen before under 1 ms.

### Numbers

- **Plating bonus.** `max(0, payload - tons) × 2.5%`, applied to every part's plating, as `createMech` does. Show whole numbers, rounded the way the HUD rounds them.
- **Fire time.** From the sim, not a formula: the heat and weapon code stepped at 60 Hz from heat 0, every fire group held, no coolant, not in brine, no target needed, until shutdown or 120 s. The numbers in the mockups came from exactly that run on the real `Sim` (a throwaway test): default loadout 15.0 s, with the needle array 9.4 s, with the mortar 18.1 s, deck gun and flare rack never. Shown to one decimal, rounded down. It does not depend on the chassis.
- **Trace.** The same run, heat sampled every 0.25 s for the first 60 s.
- **Runs dry.** From the same run: the first weapon with ammo to reach zero, and when.
- Fire times move in steps (many loadouts say 15.0), because shutdown lands on a salvo. That is true to the game, so it is shown as it is.

### Saving

One loadout, in `localStorage`, written after every change that leaves it valid. On load: if the key is missing, is not JSON, names an unknown chassis, weapon or paint, puts a weapon on the wrong mount type, has a fire group that is not one of the three, or is over payload, use `PLAYER_LOADOUT` and say nothing. No error, no notice.

### Title

`title.html`. The left 560 px (420 compact) is a solid `bg` column, full height, with a `rule` edge. The rest is the game: the Pumphouse scene, paused at its first step, from a fixed photo camera on the player's mech (`kwPhoto` with `focus 0, az 35, dist 34, height 2.5, lookAt 7, fov 38`), so it shows the mech and paint you will launch with. Launching is a cut to the cockpit, not a load.

Column, top to bottom, padding 64 top and 48 sides (32, 28):

1. "Keelwalker", 34 px bold, letter-spacing 0.22em. One 15 px `dim` line under it (placeholder: "Mech combat sim. Prototype.").
2. Menu, 48 below. Items 48 high (38), 20 px: Launch: Pumphouse · Mech lab · Difficulty (value at the right with arrows: Easy, Normal, Hard) · Controls · Sound (volume: ◀, ten cells, a percent, ▶; Off when muted).
3. "Your mech", a section label with "Change it in the lab" at the right, then a three-column list: chassis and mass; each mount, its weapon and group; plating bonus; fire time.
4. Footer pinned to the bottom: ↑ ↓ move · Enter select · ← → change.

Controls opens a sheet over the dimmed picture: solid `bg`, 1 px `rule` border, from 64 px right of the column to 64 px from the right edge, at most 1040 wide. Two columns of key and action, rows 32 high with a `rule` under each. The same sheet is always open in pause.

Keys: ↑ ↓ move (wraps), Enter or Space select, ← → change a value on Difficulty and Sound, and a click on ◀ or ▶ steps it that way. Enter steps Difficulty; on Sound, Enter or a click mutes, Esc closes Controls. Focus starts on Launch. No hover-only content.

### Pause

`pause.html`. The frozen frame, dimmed 78%, HUD still visible under it. The same left column: "Paused" 34 px; under it mission, wave and clock in 15 px `dim`. Menu: Resume (Esc) · Restart mission · Mech lab ("ends the mission") · Sound (M) · Quit to title ("ends the mission"). Then the pumphouse's health as a label, numbers and an 8 px meter. One 13 px line: "The mouse is free while paused. Resume takes it back." The Controls sheet is open at the right.

Restart, Mech lab and Quit ask first, in place: the row becomes a sentence with a `warn` left edge, "Restart? Enter again to confirm." Enter confirms; Esc, an arrow key or a click elsewhere cancels. No dialog.

Keys: ↑ ↓ move, Enter select, Esc or P resume (Esc cancels a question first), M sound. Focus starts on Resume, and returns to the game canvas on resume.

### Results

`results.html`. The last frame, dimmed 86%. Left column: a mark and the outcome in 34 px, "■ Mission won" in `line` or "✕ Mission lost" in `bad`; one sentence saying how ("The pumphouse held." / "The pumphouse is down." / "Your mech was destroyed in wave 2."). Menu: Retry ("same mech", R) · Mech lab (L) · Title (Esc). Then "Mission": time, waves cleared of 3, pumphouse health with its meter (dashed `bad` outline and "Destroyed" when it is down).

Right, one sheet with four blocks in two columns. Only things the game already knows or can count from its events:

1. **Your weapons.** A row a weapon: fired, hit, hit %, damage dealt; a total for damage.
2. **Enemies destroyed.** A row a type: destroyed, sent. Total in the label.
3. **Heat.** Shutdowns, overrides, coolant used of 3. Then one sentence tying it back to the lab, when there was a shutdown: "Shut down twice. This loadout overheats after 15.0 s of sustained fire: see the lab."
4. **Your mech at the end.** The HUD's own damage figure (same five polygons, same fill and dash rules), with plating and frame left on each part; "Lost" for an arm or leg that is gone, "Destroyed" for the hull.

After two to four minutes that is what is worth a look: did I win and how close was it, which gun earned its tons, did heat stop me, and what was left of me. The last three are each a reason to go back to the lab.

Keys: ↑ ↓ move, Enter select, R retry, L lab, Esc title. Focus starts on Retry. The screen appears 2 s after `missionEnd`, so the last moment is seen first.

### Alternative lab: the fit sheet

`lab-alt.html`. A different idea of what the lab is: a ledger, weapons first. All six weapons are rows with every number, including damage and heat a second; the three mounts are columns; you fit by marking a cell, one a column; a dash where a weapon does not fit a mount; a fire group row and a "Fitted" totals row close the grid. Chassis are three buttons over a smaller mech; the same three instruments run along the bottom.

Recommendation: **the first layout, mech first** (`lab.html`).

- The brief is that the mech is the centerpiece and changes live. In the sheet it is a third of the size and competes with a 13-column table.
- The preview is where the trade-off is learned: one weapon, three numbers moving. The mech-first layout makes that its main gesture. The sheet shows every number at once and leaves the comparing to the reader.
- The sheet stops working at about ten weapons or a fourth mount. The list does not.
- What the sheet does better: no mode (no "selected mount"), fewer key presses for someone who knows the weapons, and nothing to hover. If the lab should favor speed over the mech, choose it. Its per-second columns could be added to the first layout's list at 1920 wide if wanted; they are left out to keep the list to seven columns.

### Needed from others before building

- ~~**Lead, `types.ts`:** a `PaintId`.~~ Done.
- **Gameplay:** a function that runs the sustained fire test on the real heat and weapon code and returns seconds to shutdown or null, peak heat, the 0.25 s trace, and the first weapon to run dry. Fast enough to preview on hover: there are 45 distinct weapon sets, so either under about 5 ms each or all of them worked out once when the lab opens.
- **Gameplay or builder:** a tally for results: shots fired, hits and damage for each of the player's weapons; enemies destroyed by type; shutdowns, overrides, coolant used. Check whether today's events carry enough (who fired, what was hit, for how much) before adding any.
- ~~**Art director, at build time:** the three new paints, and the lab's own small scene.~~ Done, see "The live mech, as built".
- **Builder:** the HUD's font stack to match this one.
