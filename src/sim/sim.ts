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
import { fireDrone, moveDrone, placeDrone } from './drones';
import { updateLocks } from './locks';
import { copyVec, vec } from './math';
import { PARTS, copyPose } from './mech';
import { buildObjective, createMission, updateMission } from './mission';
import { moveMech } from './movement';
import { updateNerve } from './nerve';
import { fly } from './pilots';
import { flyDrone } from './pilots/drones';
import { createProjectiles, updateProjectiles } from './projectiles';
import { Rng } from './rng';
import { addMech } from './spawn';
import { inBrine } from './brine';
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
  /** This step's commands, by mech. */
  private readonly orders: MechCommands[] = [];

  constructor(
    private readonly physics: PhysicsPort,
    private readonly config: SimConfig,
  ) {
    const { seed, scene, units, mission } = config;
    if (units.length === 0) throw new Error('The sim needs at least one unit');
    this.rng = new Rng(seed);
    const t = scene.terrain;
    physics.addHeightfield(t.cells, t.cells, t.heights, t.size, t.size);
    for (const box of scene.boxes) physics.addBox(box);

    if (mission) buildObjective(physics, mission);

    this.state = {
      tick: 0,
      seed,
      mechs: [],
      drones: [],
      projectiles: createProjectiles(),
      mission: createMission(mission),
    };
    this.world = {
      state: this.state, events: this.events, physics, config, memory: [], pilots: [], minds: [],
      rng: this.rng, shotRng: new Rng(seed ^ 0x5bd1e995), hits: new HitQueue(),
      flying: this.state.projectiles.map(() => ({ mount: null, shot: -1 })), nextShot: 0,
    };
    for (const unit of units) addMech(this.world, unit);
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
    const { mechs, drones } = this.state;
    this.state.tick++;
    const firstEvent = this.events.length;

    // Everyone decides before anyone acts.
    for (let i = 0; i < mechs.length; i++) {
      const m = mechs[i];
      if (!m) continue;
      copyPose(m.pose, m.prevPose);
      if (m.alive) this.orders[i] = this.decide(m, commands);
    }
    for (let i = 0; i < drones.length; i++) {
      const d = drones[i];
      const mind = w.minds[i];
      if (!d || !mind) continue;
      copyVec(d.position, d.prevPosition);
      d.prevYaw = d.yaw;
      if (d.alive && this.config.enemiesActive) flyDrone(w, d, mind);
      else {
        mind.pace = 0;
        mind.trigger = false;
      }
    }
    for (let i = 0; i < mechs.length; i++) {
      const m = mechs[i];
      if (!m?.alive) continue;
      const c = this.orders[i] ?? NO_COMMANDS;
      heatControls(w, m, c);
      updateWeapons(w, m, c);
    }
    for (let i = 0; i < drones.length; i++) {
      const d = drones[i];
      const mind = w.minds[i];
      if (d?.alive && mind) fireDrone(w, d, mind);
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
      m.inBrine = inBrine(this.config.scene, m.pose.position);
    }
    for (let i = 0; i < drones.length; i++) {
      const d = drones[i];
      const mind = w.minds[i];
      if (d?.alive && mind) moveDrone(w, d, mind);
    }
    if (this.config.enemiesActive) updateNerve(w, firstEvent);
    updateMission(w);
    this.finish();
  }

  private decide(m: MechState, commands: readonly MechCommands[]): MechCommands {
    if (m.pilot === 'commands') return commands[m.id] ?? NO_COMMANDS;
    if (m.team === 'enemy' && !this.config.enemiesActive) return IDLE;
    const own = this.world.pilots[m.id];
    return (own && fly(this.world, m, own)) ?? IDLE;
  }

  /** Brings the physics world up to date, then everything that is read off it. */
  private finish(): void {
    const { mechs, drones } = this.state;
    for (let i = 0; i < mechs.length; i++) {
      const m = mechs[i];
      if (m) this.placeHitboxes(m);
    }
    for (let i = 0; i < drones.length; i++) {
      const d = drones[i];
      const mind = this.world.minds[i];
      if (d && mind) placeDrone(this.world, d, mind);
    }
    this.physics.step(STEP_SECONDS);
    for (let i = 0; i < mechs.length; i++) {
      const m = mechs[i];
      if (!m?.alive) continue;
      updateAimPoint(this.world, m);
      updateLocks(this.world, m);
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
