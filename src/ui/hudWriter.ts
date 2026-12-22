import { HEAT } from '../data/rules';
import { WEAPONS } from '../data/weapons';
import type { Game } from '../game';
import type { ScreenPoint } from '../render/view';
import type { PartId, ReadonlyDeep, MechState, WeaponState } from '../types';

export const PART_ROWS: readonly (readonly [PartId, string])[] = [
  ['hull', 'Hull'],
  ['leftArm', 'Left arm'],
  ['rightArm', 'Right arm'],
  ['leftLeg', 'Left leg'],
  ['rightLeg', 'Right leg'],
];

export const WEAPON_ROWS = 3;
const TRIGGERS = ['LMB 1', 'RMB 2', 'no key'] as const;
/** Milliseconds between text updates. The crosshair moves every frame. */
const TEXT_EVERY = 100;

/** Writes the state into the HUD's elements, found by their `data-id`. */
export const createHudWriter = (root: HTMLElement, game: Game): (() => void) => {
  const found = new Map<string, HTMLElement | SVGElement>();
  for (const el of root.querySelectorAll<HTMLElement>('[data-id]')) found.set(el.dataset['id'] ?? '', el);

  const set = (id: string, text: string): void => {
    const el = found.get(id);
    if (el && el.textContent !== text) el.textContent = text;
  };
  const attr = (id: string, name: string, value: string): void => {
    const el = found.get(id);
    if (el && el.getAttribute(name) !== value) el.setAttribute(name, value);
  };

  const mark = (id: string, at: Readonly<ScreenPoint>): void => {
    const el = found.get(id);
    if (!el) return;
    el.style.visibility = at.visible ? 'visible' : 'hidden';
    if (at.visible) el.style.transform = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px)`;
  };

  const parts = (side: string, mech: ReadonlyDeep<MechState>): void => {
    for (const [part] of PART_ROWS) {
      const p = mech.parts[part];
      const gone = p.frame <= 0;
      set(`${side}-${part}-plating`, gone ? '-' : String(Math.ceil(p.plating)));
      set(`${side}-${part}-frame`, gone ? 'GONE' : String(Math.ceil(p.frame)));
    }
  };

  const weapon = (row: number, mech: ReadonlyDeep<MechState>, w: ReadonlyDeep<WeaponState> | undefined): void => {
    const el = found.get(`weapon-${row}`);
    if (el) el.style.display = w ? '' : 'none';
    if (!w) return;
    const lost = mech.parts[w.mount === 'shoulder' ? 'hull' : w.mount].frame <= 0;
    const state = lost
      ? 'LOST'
      : w.beam > 0
        ? 'FIRING'
        : w.ammo === 0
          ? 'EMPTY'
          : w.cooldown > 0
            ? `${w.cooldown.toFixed(1)} s`
            : 'READY';
    set(`weapon-${row}-key`, TRIGGERS[w.group]);
    set(`weapon-${row}-name`, WEAPONS[w.id].name);
    set(`weapon-${row}-state`, state);
    set(`weapon-${row}-ammo`, w.ammo === null ? '' : `${w.ammo} rds`);
  };

  const write = (): void => {
    const { state, hud } = game;
    const mech = state.mechs[0];
    if (!mech) return;

    const percent = Math.round(mech.throttle * 100);
    set('throttle', `${percent}%${percent < 0 ? ' reverse' : ''}`);
    attr('throttle-fill', 'style', `width: ${Math.abs(percent)}%`);
    set('speed', `${Math.abs(mech.speed).toFixed(1)} m/s`);

    // Up on the dial is the way the view faces. The legs sit off it by the torso's twist.
    const twist = Math.round((mech.pose.torsoYaw * 180) / Math.PI);
    attr('legs', 'transform', `rotate(${twist})`);
    const off = Math.abs(twist) < 3 ? 'ahead' : `${Math.abs(twist)}° ${twist > 0 ? 'right' : 'left'}`;
    set('legs-text', mech.recentering ? `${off}, centering` : off);

    set('heat', `${Math.round(mech.heat)} / ${HEAT.max}`);
    attr('heat-fill', 'style', `width: ${(mech.heat / HEAT.max) * 100}%`);
    const word = !mech.alive
      ? ''
      : mech.shutdown
        ? 'SHUTDOWN: O overrides'
        : mech.overrideTime > 0
          ? `OVERRIDE ${mech.overrideTime.toFixed(1)} s`
          : mech.heat > HEAT.warningAt
            ? 'WARNING'
            : '';
    set('heat-word', word);
    set('coolant', `${mech.flushCharges} of ${HEAT.flushCharges}${mech.flushTime > 0 ? ', FLUSHING' : ''}`);
    for (let i = 0; i < WEAPON_ROWS; i++) weapon(i, mech, mech.weapons[i]);
    parts('self', mech);

    const target = state.mechs[mech.target];
    const table = found.get('target-table');
    if (table) table.style.display = target ? '' : 'none';
    if (target) {
      const a = mech.pose.position;
      const b = target.pose.position;
      set('range', `${Math.round(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z))} m`);
      parts('target', target);
    } else set('range', 'none');

    let foes = 0;
    for (const m of state.mechs) if (m.team !== mech.team && m.alive) foes++;
    const notice = !mech.alive
      ? 'Destroyed. Press R to restart.'
      : foes === 0
        ? 'All enemies destroyed. Press R to restart.'
        : !hud.locked && !game.paused
          ? 'Click to aim with the mouse. Esc frees it.'
          : '';
    set('notice', notice);
    set('mute', hud.muted ? 'Sound off (M)' : '');
    set('view', hud.camera === 'chase' ? 'Chase view' : 'Cockpit view');
  };

  let written = -Infinity;
  return () => {
    const { marks } = game.hud;
    mark('dot', marks.dot);
    mark('ring', marks.ring);
    const now = performance.now();
    if (now - written < TEXT_EVERY) return;
    written = now;
    write();
  };
};
