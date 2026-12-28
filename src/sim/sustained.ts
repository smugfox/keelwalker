import { CHASSIS } from '../data/chassis';
import { WEAPONS } from '../data/weapons';
import { HEAT, SUSTAINED_FIRE } from '../data/rules';
import { STEP_HZ } from '../data/sim';
import type {
  Loadout,
  MechCommands,
  MountFit,
  MountId,
  MoveResult,
  PhysicsPort,
  SceneSpec,
  SimConfig,
  SustainedFire,
  WeaponId,
} from '../types';
import { createCommands } from './commands';
import { Sim } from './sim';

/**
 * The mech lab's fire test: the real `Sim`, one mech, every trigger held from heat 0. Nothing is out there to
 * hit, so the physics is a stand-in that has nothing in it: rays find nothing and the mech stands still. Heat,
 * ammo, cycles, beams and salvos all run through the game's own code.
 */
const EMPTY_WORLD: PhysicsPort = {
  addBox: () => undefined,
  addHeightfield: () => undefined,
  addMover: () => undefined,
  moveMover: (_owner: number, _dx: number, _dy: number, _dz: number, out: MoveResult) => {
    out.x = out.y = out.z = 0;
    out.grounded = true;
    out.normal.x = out.normal.z = 0;
    out.normal.y = 1;
  },
  teleportMover: () => undefined,
  removeMover: () => undefined,
  setHitbox: () => undefined,
  removeHitbox: () => undefined,
  castRay: () => false,
  step: () => undefined,
  dispose: () => undefined,
};

const FLAT: SceneSpec = { terrain: { size: 100, cells: 1, heights: new Float32Array(4) }, boxes: [], pools: [] };
const MOUNTS: readonly MountId[] = ['leftArm', 'rightArm', 'shoulder'];

/** Same weapons, same result: the key is the weapons sorted, so mount order and chassis don't matter. */
export const weaponSetKey = (loadout: Loadout): string => fittedWeapons(loadout).sort().join('+');

const fittedWeapons = (loadout: Loadout): WeaponId[] => {
  const weapons: WeaponId[] = [];
  for (const mount of MOUNTS) {
    const fit = loadout.mounts[mount];
    if (fit) weapons.push(fit.weapon);
  }
  return weapons;
};

/** The loadout the test runs: the sorted weapons on the mounts in order, each in its own group, on a Trawler. */
export const testLoadout = (weapons: readonly WeaponId[]): Loadout => {
  const fit = (i: number): MountFit | null => {
    const weapon = weapons[i];
    return weapon ? { weapon, group: i as MountFit['group'] } : null;
  };
  return { chassis: 'trawler', mounts: { leftArm: fit(0), rightArm: fit(1), shoulder: fit(2) }, paint: 'grey' };
};

/** The config of the test, for any physics. Exported so a test can run it on the real one. */
export const sustainedConfig = (weapons: readonly WeaponId[]): SimConfig => ({
  seed: 1,
  scene: FLAT,
  units: [{ team: 'player', loadout: testLoadout(weapons), spawn: { x: 0, y: 0, z: 0 }, yaw: 0, pilot: 'commands' }],
  chassis: CHASSIS,
  mission: null,
  difficulty: 'normal',
  enemiesActive: false,
});

const ALL_TRIGGERS: MechCommands = { ...createCommands(), fire: [true, true, true] };

/** Runs the test on a sim built from `sustainedConfig`. Steps are counted from 0 s: step n ends at n / 60 s. */
export const runSustainedFire = (sim: Sim): SustainedFire => {
  const commands = [ALL_TRIGGERS];
  const mech = sim.state.mechs[0];
  if (!mech) throw new Error('The fire test needs a mech');
  const maxSteps = Math.round(SUSTAINED_FIRE.maxSeconds * STEP_HZ);
  const traceSteps = Math.round(SUSTAINED_FIRE.traceSeconds * STEP_HZ);
  const sampleSteps = Math.round(SUSTAINED_FIRE.sampleSeconds * STEP_HZ);
  const heatTrace: number[] = [mech.heat];
  let peakHeat = mech.heat;
  let secondsToShutdown: number | null = null;
  let firstDry: SustainedFire['firstDry'] = null;
  for (let n = 1; n <= maxSteps && secondsToShutdown === null; n++) {
    sim.events.clear();
    sim.step(commands);
    peakHeat = Math.max(peakHeat, mech.heat);
    for (let i = 0; i < sim.events.length; i++) {
      const e = sim.events.at(i);
      if (e.kind === 'shutdown' && e.mech === 0) {
        secondsToShutdown = n / STEP_HZ;
        // It reached the maximum inside the step, before that step's cooling.
        peakHeat = HEAT.max;
      }
    }
    if (!firstDry) {
      for (const weapon of mech.weapons) {
        // The trigger is pulled at the start of the step that empties it.
        if (weapon.ammo === 0) firstDry = { weapon: weapon.id, seconds: (n - 1) / STEP_HZ };
        if (firstDry) break;
      }
    }
    if (n <= traceSteps && n % sampleSteps === 0) heatTrace.push(mech.heat);
  }
  sim.events.clear();
  return { secondsToShutdown, peakHeat, heatTrace, firstDry };
};

const known = new Map<string, SustainedFire>();

const freeze = (r: SustainedFire): SustainedFire =>
  Object.freeze({
    ...r,
    heatTrace: Object.freeze(r.heatTrace.slice()),
    firstDry: r.firstDry && Object.freeze({ ...r.firstDry }),
  });

/**
 * Every fire group held from heat 0, no coolant, no brine, until the first shutdown or
 * `SUSTAINED_FIRE.maxSeconds`. The trace ends at the shutdown. Worked out once for each set of weapons and kept;
 * the result is frozen and shared.
 */
export const sustainedFire = (loadout: Loadout): SustainedFire => {
  const key = weaponSetKey(loadout);
  let result = known.get(key);
  if (!result) {
    result = freeze(runSustainedFire(new Sim(EMPTY_WORLD, sustainedConfig(fittedWeapons(loadout).sort()))));
    known.set(key, result);
  }
  return result;
};

const ARM = (Object.keys(WEAPONS) as WeaponId[]).filter((id) => WEAPONS[id].mount === 'arm');
const SHOULDER = (Object.keys(WEAPONS) as WeaponId[]).filter((id) => WEAPONS[id].mount === 'shoulder');

/** Every set of weapons a valid loadout can carry, empty mounts included: 45 with today's six weapons. */
export const weaponSets = (): WeaponId[][] => {
  const arms: (WeaponId | null)[] = [null, ...ARM];
  const sets: WeaponId[][] = [];
  for (let a = 0; a < arms.length; a++) {
    for (let b = a; b < arms.length; b++) {
      for (const shoulder of [null, ...SHOULDER]) {
        sets.push([arms[a], arms[b], shoulder].filter((id): id is WeaponId => id !== null));
      }
    }
  }
  return sets;
};

/**
 * Works out the sets a valid loadout can have, so later calls are look-ups. For the lab to call when it opens.
 * With `from` and `count`, does only that slice, so the work can be spread over several tasks. Returns where the
 * next slice starts, or -1 when every set is done.
 */
export const precomputeSustainedFire = (from = 0, count = Infinity): number => {
  const sets = weaponSets();
  const end = Math.min(sets.length, from + count);
  for (const weapons of sets.slice(from, end)) sustainedFire(testLoadout(weapons));
  return end < sets.length ? end : -1;
};
