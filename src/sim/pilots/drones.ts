import { DRONES } from '../../data/drones';
import { DIFFICULTY } from '../../data/enemies';
import { DRONE_PILOTS as TUNING, GUN_HABITS, STEERING } from '../../data/pilots';
import { STEP_SECONDS } from '../../data/sim';
import { DRONE_GUNS } from '../../data/weapons';
import { DRONE_ID, OBJECTIVE_ID, type DroneState } from '../../types';
import type { DroneMind } from '../drones';
import { headingTo, pitchTo, turned } from '../frames';
import { DEG, clamp, distance, flatDistance, vec, wrapAngle } from '../math';
import { isAlive, nextFoe, unitCenter } from '../units';
import type { World } from '../world';
import { fired, mayFire } from './rhythm';
import { look, watch } from './senses';
import { findWay, orbit } from './steering';

const eye = vec();
const muzzle = vec();
const spot = vec();
const point = vec();

/** Fills in what the drone wants this step. The limits are in the sim's drones.ts. */
export const flyDrone = (w: World, d: DroneState, mind: DroneMind): void => {
  mind.trigger = false;
  mind.pace = 0;
  d.target = pickTarget(w, d);
  watch(mind.senses, d.target);
  if (d.target < 0) return;
  // From over its middle, or a gun poking into a wall would see through it.
  eye.x = d.position.x;
  eye.y = d.position.y + DRONES[d.kind].muzzle.y;
  eye.z = d.position.z;
  const looked = look(w, mind.senses, d.id, eye, DIFFICULTY[w.config.difficulty], GUN_HABITS.reactionJitter);
  if (d.kind === 'skimmer') driveSkimmer(w, d, mind);
  else driveCrawler(d, mind);
  if (looked) {
    eye.y = d.position.y + TUNING.eyeHeight;
    findWay(w, d.id, eye, mind.heading, DRONES[d.kind].radius, STEERING.lookAhead, mind);
  }
  mind.heading += mind.detour;
  aim(w, d, mind);
};

/** Skimmers hunt mechs. Crawlers go for whatever is nearer, a mech or the pumphouse. */
const pickTarget = (w: World, d: DroneState): number => {
  let best = -1;
  let bestDistance = Infinity;
  for (let id = nextFoe(w, 'enemy', -1); id >= 0; id = nextFoe(w, 'enemy', id)) {
    unitCenter(w, id, spot);
    const away = flatDistance(spot, d.position);
    if (away >= bestDistance) continue;
    best = id;
    bestDistance = away;
  }
  if (d.kind !== 'crawler' || !isAlive(w, OBJECTIVE_ID) || !unitCenter(w, OBJECTIVE_ID, spot)) return best;
  // It sticks with the one it has when they're about as far.
  const margin = d.target < 0 ? 0 : TUNING.crawler.switchMargin * (d.target === OBJECTIVE_ID ? 1 : -1);
  return flatDistance(spot, d.position) < bestDistance + margin ? OBJECTIVE_ID : best;
};

/** The first skimmer still flying leads, and the rest trail it around the target, coming in and out together. */
const driveSkimmer = (w: World, d: DroneState, mind: DroneMind): void => {
  const t = TUNING.skimmer;
  const { drones } = w.state;
  let leader = d;
  let place = 0;
  for (let i = 0; i < drones.length; i++) {
    const other = drones[i];
    if (!other?.alive || other.kind !== 'skimmer') continue;
    if (other === d) break;
    if (place === 0) leader = other;
    place++;
  }
  const { seenAt } = mind.senses;
  const side = w.minds[leader.id - DRONE_ID]?.side ?? mind.side;
  const radius = t.radius + t.swing * Math.sin((w.state.tick * STEP_SECONDS * 2 * Math.PI) / t.swingSeconds);
  mind.heading = orbit(headingTo(d.position, seenAt), flatDistance(d.position, seenAt), radius, t.width, side, t.orbitOutDeg);
  // Going round, the bearing from the target falls on side 1 and grows on the other.
  const slot = headingTo(seenAt, leader.position) + side * place * t.spacingDeg * DEG;
  const behind = wrapAngle(headingTo(seenAt, d.position) - slot) * side;
  mind.pace = clamp(t.pace + t.catchUp * behind, t.minPace, 1);
};

/** Drives until it's near enough and sees its target. Then it stops, shoots a few times and moves on. */
const driveCrawler = (d: DroneState, mind: DroneMind): void => {
  const { seenAt, inSight } = mind.senses;
  const { bandNear, bandFar } = DRONES[d.kind];
  const away = flatDistance(seenAt, d.position);
  const toTarget = headingTo(d.position, seenAt);
  mind.moveTime = Math.max(0, mind.moveTime - STEP_SECONDS);
  if (mind.shots >= TUNING.crawler.shotsPerStop) {
    mind.shots = 0;
    mind.moveTime = TUNING.crawler.moveSeconds;
    mind.side = mind.side === 1 ? -1 : 1;
  }
  if (inSight && mind.moveTime === 0 && away < (d.speed === 0 ? bandFar : mind.stopRange) && away > TUNING.crawler.tooNear) return;
  mind.pace = 1;
  // Out of sight it comes closer, whatever the distance.
  mind.heading = inSight ? orbit(toTarget, away, Math.min(mind.stopRange, bandFar), (bandFar - bandNear) / 2, mind.side) : toTarget;
};

/** Leads the target like a mech does, and shoots when the gun has come round. */
const aim = (w: World, d: DroneState, mind: DroneMind): void => {
  const { senses: s } = mind;
  const spec = DRONES[d.kind];
  const gun = DRONE_GUNS[spec.gun];
  turned(d.position, d.aimYaw, spec.muzzle, muzzle);
  let time = s.seenAge;
  for (let i = 0; i < 3; i++) {
    point.x = s.seenAt.x + s.seenVelocity.x * time;
    point.y = s.seenAt.y;
    point.z = s.seenAt.z + s.seenVelocity.z * time;
    time = s.seenAge + distance(point, muzzle) / gun.speed;
  }
  mind.aimYaw = headingTo(d.position, point) + s.errorYaw;
  mind.aimPitch = pitchTo(muzzle, point) + s.errorPitch;
  const tolerance = TUNING.aimToleranceDeg * DEG;
  const rhythm = TUNING[d.kind];
  mind.trigger =
    mayFire(mind.rhythm, rhythm, 1) &&
    s.inSight &&
    s.sightTime >= DIFFICULTY[w.config.difficulty].reactionSeconds &&
    distance(point, muzzle) < Math.min(gun.range, spec.openFire) &&
    Math.abs(wrapAngle(mind.aimYaw - d.aimYaw)) < tolerance &&
    Math.abs(mind.aimPitch - d.aimPitch) < tolerance;
  if (mind.trigger) fired(mind.rhythm, rhythm);
};
