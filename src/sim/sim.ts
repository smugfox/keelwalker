import { LAYOUTS } from '../data/layout';
import { STEP_SECONDS } from '../data/sim';
import type { MechCommands, MechState, PhysicsPort, SimConfig, SimState } from '../types';
import { turnTorso, updateAimPoint } from './aim';
import { createCommands } from './commands';
import { resolveHits } from './damage';
import { EventQueue } from './events';
import { partCenter, partYaw } from './frames';
import { heatControls, updateHeat } from './heat';
import { HitQueue } from './hits';
import { vec } from './math';
import { type MechMemory, PARTS, copyPose, createMech, createMemory } from './mech';
import { moveMech } from './movement';
import { type Pilot, createPilot, flySlowGunner } from './pilots';
import { createProjectiles, updateProjectiles } from './projectiles';
import { Rng } from './rng';
import { updateBeamEnds, updateWeapons } from './weapons';
import type { World } from './world';

const NO_COMMANDS = createCommands();
/** Nobody at the controls. The throttle stays where it was left, so it has to be cut. */
const IDLE: MechCommands = { ...createCommands(), stop: true };
const center = vec();

/** Builds the world from its config and steps it. The rules are in the modules around it. */
export class Sim {
  readonly state: SimState;
  /** Fills up over any number of steps. Whoever reads the events clears them. */
  readonly events = new EventQueue();
  readonly rng: Rng;
  private readonly world: World;
  private readonly pilots: Pilot[];
  /** This step's commands, by mech. */
  private readonly orders: MechCommands[];

  constructor(
    private readonly physics: PhysicsPort,
    private readonly config: SimConfig,
  ) {
    const { seed, scene, units, chassis } = config;
    if (units.length === 0) throw new Error('The sim needs at least one unit');
    this.rng = new Rng(seed);
    const t = scene.terrain;
    physics.addHeightfield(t.cells, t.cells, t.heights, t.size, t.size);
    for (const box of scene.boxes) physics.addBox(box);

    const mechs = units.map((unit, id) => createMech(id, unit, chassis[unit.loadout.chassis]));
    this.state = {
      tick: 0,
      seed,
      mechs,
      drones: [],
      projectiles: createProjectiles(),
      mission: { phase: 'free', wave: 0, timer: 0, objectiveHealth: 0, objectiveMaxHealth: 0 },
    };
    const memory: MechMemory[] = mechs.map((m) => createMemory(m.weapons.length));
    this.world = { state: this.state, events: this.events, physics, config, memory, hits: new HitQueue() };
    this.pilots = mechs.map(() => createPilot(this.rng.fork()));
    this.orders = mechs.map(() => NO_COMMANDS);

    for (const m of mechs) {
      const spec = chassis[m.chassis];
      physics.addMover(m.id, spec.radius, spec.height, m.pose.position);
    }
    this.finish();
  }

  /**
   * Advances one fixed step. `commands[i]` drives mech i if its unit's pilot is 'commands'.
   *
   * Shots come first and use the poses from the end of the last step, because those are what the physics
   * world shows and what the player saw when pulling the trigger. Then everything moves.
   */
  step(commands: readonly MechCommands[]): void {
    const w = this.world;
    const { mechs } = this.state;
    this.state.tick++;

    // Everyone decides before anyone acts.
    for (let i = 0; i < mechs.length; i++) {
      const m = mechs[i];
      if (!m) continue;
      copyPose(m.pose, m.prevPose);
      if (m.alive) this.orders[i] = this.decide(m, commands);
    }
    for (let i = 0; i < mechs.length; i++) {
      const m = mechs[i];
      if (!m?.alive) continue;
      const c = this.orders[i] ?? NO_COMMANDS;
      heatControls(w, m, c);
      updateWeapons(w, m, c);
    }
    updateProjectiles(w);
    resolveHits(w);
    for (let i = 0; i < mechs.length; i++) {
      const m = mechs[i];
      if (m?.alive) updateHeat(w, m);
    }
    for (let i = 0; i < mechs.length; i++) {
      const m = mechs[i];
      if (!m?.alive) continue;
      const c = this.orders[i] ?? NO_COMMANDS;
      // The torso first, so that recentering knows where it is going.
      turnTorso(w, m, c);
      moveMech(w, m, c);
    }
    this.finish();
  }

  private decide(m: MechState, commands: readonly MechCommands[]): MechCommands {
    if (m.pilot === 'commands') return commands[m.id] ?? NO_COMMANDS;
    if (m.team === 'enemy' && !this.config.enemiesActive) return IDLE;
    const own = this.pilots[m.id];
    return m.pilot === 'slowGunner' && own ? flySlowGunner(this.world, m, own) : IDLE;
  }

  /** Brings the physics world up to date, then everything that is read off it. */
  private finish(): void {
    const { mechs } = this.state;
    for (let i = 0; i < mechs.length; i++) {
      const m = mechs[i];
      if (m) this.placeHitboxes(m);
    }
    this.physics.step(STEP_SECONDS);
    for (let i = 0; i < mechs.length; i++) {
      const m = mechs[i];
      if (!m?.alive) continue;
      updateAimPoint(this.world, m);
      updateBeamEnds(this.world, m);
    }
  }

  /** A broken leg keeps its box, since the stump still stands there. A lost arm is gone. */
  private placeHitboxes(m: MechState): void {
    const memory = this.world.memory[m.id];
    if (!memory?.solid) return;
    if (!m.alive) {
      this.physics.removeMover(m.id);
      memory.solid = false;
      return;
    }
    const { boxes } = LAYOUTS[m.chassis];
    for (let i = 0; i < PARTS.length; i++) {
      const part = PARTS[i];
      if (!part) continue;
      if ((part === 'leftArm' || part === 'rightArm') && m.parts[part].frame <= 0) {
        this.physics.removeHitbox(m.id, part);
        continue;
      }
      partCenter(m, part, center);
      this.physics.setHitbox(m.id, part, boxes[part].half, center, partYaw(m, part));
    }
  }
}
