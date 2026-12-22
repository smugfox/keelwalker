import { HEAT } from '../data/rules';
import { STEP_SECONDS } from '../data/sim';
import type { MechCommands, MechState, SimEventKind } from '../types';
import { damageHullFrame } from './damage';
import { copyVec, countDown } from './math';
import { type World, memoryOf } from './world';

const dt = STEP_SECONDS;

const report = (w: World, m: MechState, kind: SimEventKind, value: number): void => {
  const e = w.events.push(kind, w.state.tick, m.id);
  copyVec(m.pose.position, e.position);
  e.value = value;
};

export const addHeat = (w: World, m: MechState, amount: number): void => {
  const before = m.heat;
  m.heat = Math.min(HEAT.max, before + amount);
  if (before <= HEAT.warningAt && m.heat > HEAT.warningAt) report(w, m, 'heatWarning', m.heat);
};

/** Flush and override start on a press. Holding the button does nothing more. */
export const heatControls = (w: World, m: MechState, c: MechCommands): void => {
  const memory = memoryOf(w, m);
  if (c.flush && !memory.flushHeld && m.flushTime <= 0 && m.flushCharges > 0) {
    m.flushCharges--;
    m.flushTime = HEAT.flushSeconds;
    report(w, m, 'flush', m.flushCharges);
  }
  if (c.override && !memory.overrideHeld && m.shutdown) {
    m.shutdown = false;
    m.overrideTime = HEAT.overrideSeconds;
    report(w, m, 'overrideStart', m.heat);
  }
  memory.flushHeld = c.flush;
  memory.overrideHeld = c.override;
};

const shutDown = (w: World, m: MechState): void => {
  m.shutdown = true;
  for (let i = 0; i < m.weapons.length; i++) {
    const weapon = m.weapons[i];
    if (weapon) weapon.beam = 0;
  }
  report(w, m, 'shutdown', m.heat);
};

/** Runs after the weapons, so a shot that reaches the maximum shuts the mech down in the same step. */
export const updateHeat = (w: World, m: MechState): void => {
  if (m.overrideTime > 0) {
    const ticked = Math.min(dt, m.overrideTime);
    m.overrideTime = countDown(m.overrideTime, dt);
    damageHullFrame(w, m, HEAT.overrideDamagePerSecond * ticked);
    if (!m.alive) return;
  }
  if (m.heat >= HEAT.max && m.overrideTime <= 0 && !m.shutdown) shutDown(w, m);

  let cooled = HEAT.coolingPerSecond * (m.heat > HEAT.warningAt ? 1 - HEAT.warningCoolingLoss : 1) * dt;
  // The brine helps the cooling, not the coolant.
  if (m.inBrine) cooled *= HEAT.brineCoolingMultiplier;
  if (m.flushTime > 0) {
    cooled += (HEAT.flushHeat / HEAT.flushSeconds) * Math.min(dt, m.flushTime);
    m.flushTime = countDown(m.flushTime, dt);
  }
  m.heat = Math.max(0, m.heat - cooled);
  if (m.shutdown && m.heat < HEAT.restartBelow) {
    m.shutdown = false;
    report(w, m, 'restart', m.heat);
  }
};
