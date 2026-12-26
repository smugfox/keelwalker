import type { GunId, MountId, PartId, Vec3 } from '../types';
import { copyVec, vec } from './math';

export interface Hit {
  /** Unit id of what was hit. */
  unit: number;
  part: PartId;
  damage: number;
  shooter: number;
  weapon: GunId;
  point: Vec3;
  /** Direction the shot was travelling. */
  direction: Vec3;
  /** For a mech's weapon: its mount and the shot, as in SimEvent. Else null and -1. */
  mount: MountId | null;
  shot: number;
}

const blank = (): Hit => ({
  unit: -1,
  part: 'hull',
  damage: 0,
  shooter: -1,
  weapon: 'deckGun',
  point: vec(),
  direction: vec(),
  mount: null,
  shot: -1,
});

/** Reuses its records, like EventQueue. */
export class HitQueue {
  length = 0;
  private readonly pool: Hit[] = Array.from({ length: 32 }, blank);

  push(
    unit: number,
    part: PartId,
    damage: number,
    shooter: number,
    weapon: GunId,
    point: Readonly<Vec3>,
    direction: Readonly<Vec3>,
    mount: MountId | null = null,
    shot = -1,
  ): void {
    let h = this.pool[this.length];
    if (!h) {
      h = blank();
      this.pool.push(h);
    }
    this.length++;
    h.unit = unit;
    h.part = part;
    h.damage = damage;
    h.shooter = shooter;
    h.weapon = weapon;
    copyVec(point, h.point);
    copyVec(direction, h.direction);
    h.mount = mount;
    h.shot = shot;
  }

  at(index: number): Hit {
    const h = index < this.length ? this.pool[index] : undefined;
    if (!h) throw new RangeError(`No hit at ${index}`);
    return h;
  }

  clear(): void {
    this.length = 0;
  }
}
