import { HEAT } from '../../data/rules';
import { WEAPONS } from '../../data/weapons';
import type { Game } from '../../game';
import { DRONE_ID, type PartId } from '../../types';
import { createHudWriter } from '../hudWriter';

const PARTS: readonly PartId[] = ['hull', 'leftArm', 'rightArm', 'leftLeg', 'rightLeg'];
const SIDES = ['self', 'target'] as const;
/** Variable names, made once so the writer does not build strings as it runs. */
const names = (side: string): Record<PartId, { plating: string; frame: string }> => {
  const out = {} as Record<PartId, { plating: string; frame: string }>;
  for (const part of PARTS) out[part] = { plating: `--${side}-${part}-p`, frame: `--${side}-${part}-f` };
  return out;
};
const NAMES = { self: names('self'), target: names('target') };
/** Milliseconds between updates. */
const EVERY = 100;

/**
 * What the sketches need beyond the text the real HUD writer fills in: numbers as CSS variables on
 * the root, so needles, fills and markers can be driven from the style sheet, and radar marks.
 *
 * Variables: --heat 0..1, --throttle -0.4..1, --speed 0..1, --twist degrees, --self-hull-p and
 * --self-hull-f and so on for plating and frame, 0..1.
 * Attributes: data-heat ok|warn|shut and data-coolant charges on the root, data-state ready|busy|firing|empty|lost on each
 * [data-weapon], with --ready 0..1 on it. Each [data-blip] is placed inside its parent by left and top.
 */
export const createLive = (root: HTMLElement, game: Game): (() => void) => {
  const text = createHudWriter(root, game);
  const last = new Map<string, number>();
  const put = (el: HTMLElement, name: string, value: number): void => {
    const rounded = Math.round(value * 1000) / 1000;
    if (last.get(name) === rounded) return;
    last.set(name, rounded);
    el.style.setProperty(name, String(rounded));
  };
  const mark = (el: HTMLElement, name: string, value: string): void => {
    if (el.dataset[name] !== value) el.dataset[name] = value;
  };
  const weapons = [...root.querySelectorAll<HTMLElement>('[data-weapon]')];
  const blips = [...root.querySelectorAll<HTMLElement>('[data-blip]')];
  const droneBlips = [...root.querySelectorAll<HTMLElement>('[data-drone]')];
  const pools = [...root.querySelectorAll<HTMLElement>('[data-pool]')];
  const station = root.querySelector<HTMLElement>('[data-station]');
  const range = Number(root.querySelector<HTMLElement>('[data-radar]')?.dataset['radar'] ?? 300);

  const write = (): void => {
    const { state, tuning } = game;
    const mech = state.mechs[0];
    if (!mech) return;
    put(root, '--heat', mech.heat / HEAT.max);
    put(root, '--throttle', mech.throttle);
    put(root, '--speed', Math.min(1, Math.abs(mech.speed) / tuning.chassis.topSpeed));
    put(root, '--twist', (mech.pose.torsoYaw * 180) / Math.PI);
    mark(root, 'coolant', String(mech.flushCharges));
    mark(root, 'heat', mech.shutdown ? 'shut' : mech.heat > HEAT.warningAt ? 'warn' : 'ok');
    const target = state.mechs[mech.target];
    mark(root, 'target', target || mech.target >= DRONE_ID ? 'yes' : 'no');
    for (const side of SIDES) {
      const of = side === 'self' ? mech : target;
      if (!of) continue;
      for (const part of PARTS) {
        const p = of.parts[part];
        put(root, NAMES[side][part].plating, p.plating / p.maxPlating);
        put(root, NAMES[side][part].frame, p.frame / p.maxFrame);
      }
    }
    for (let i = 0; i < weapons.length; i++) {
      const el = weapons[i];
      const w = mech.weapons[i];
      if (!el || !w) continue;
      const lost = mech.parts[w.mount === 'shoulder' ? 'hull' : w.mount].frame <= 0;
      mark(el, 'state', lost ? 'lost' : w.beam > 0 ? 'firing' : w.ammo === 0 ? 'empty' : w.cooldown > 0 ? 'busy' : 'ready');
      const ready = Math.round((1 - Math.min(1, w.cooldown / WEAPONS[w.id].cycle)) * 100) / 100;
      if (last.get(`ready${i}`) !== ready) {
        last.set(`ready${i}`, ready);
        el.style.setProperty('--ready', String(ready));
      }
    }

    // Radar: up is the way the view faces.
    const yaw = mech.pose.legYaw + mech.pose.torsoYaw;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const own = mech.pose.position;
    /** Puts a mark where a point is, at the rim if it is out of range. `hide` drops it there instead. */
    const place = (el: HTMLElement, x: number, z: number, hide = false): void => {
      const dx = x - own.x;
      const dz = z - own.z;
      let ahead = (-dx * sin - dz * cos) / range;
      let right = (dx * cos - dz * sin) / range;
      const far = Math.hypot(ahead, right);
      if (far > 1) {
        ahead /= far;
        right /= far;
      }
      el.style.display = hide && far > 1 ? 'none' : '';
      el.style.left = `${(50 + right * 50).toFixed(1)}%`;
      el.style.top = `${(50 - ahead * 50).toFixed(1)}%`;
      mark(el, 'far', far > 1 ? 'yes' : 'no');
    };

    // Only the living take a mark, so wrecks from earlier waves don't use them up.
    let n = 0;
    for (let i = 1; i < state.mechs.length && n < blips.length; i++) {
      const other = state.mechs[i];
      const el = blips[n];
      if (!el || !other?.alive) continue;
      place(el, other.pose.position.x, other.pose.position.z);
      mark(el, 'picked', mech.target === i ? 'yes' : 'no');
      n++;
    }
    for (; n < blips.length; n++) hideMark(blips[n]);
    n = 0;
    for (let i = 0; i < state.drones.length && n < droneBlips.length; i++) {
      const drone = state.drones[i];
      const el = droneBlips[n];
      if (!el || !drone?.alive) continue;
      place(el, drone.position.x, drone.position.z);
      mark(el, 'picked', mech.target === drone.id ? 'yes' : 'no');
      n++;
    }
    for (; n < droneBlips.length; n++) hideMark(droneBlips[n]);
    const objective = game.mission?.objective.box;
    if (station && objective) {
      place(station, objective.center.x, objective.center.z);
      mark(station, 'down', state.mission.objectiveMaxHealth > 0 && state.mission.objectiveHealth <= 0 ? 'yes' : 'no');
    }
    for (let i = 0; i < pools.length; i++) {
      const el = pools[i];
      const pool = game.pools[i];
      if (!el || !pool) continue;
      const size = `${((pool.radius / range) * 100).toFixed(1)}%`;
      if (el.style.width !== size) el.style.width = el.style.height = size;
      place(el, pool.x, pool.z, true);
    }
  };

  const hideMark = (el: HTMLElement | undefined): void => {
    if (el && el.style.display !== 'none') el.style.display = 'none';
  };

  let written = -Infinity;
  return () => {
    text();
    const now = performance.now();
    if (now - written < EVERY) return;
    written = now;
    write();
  };
};
