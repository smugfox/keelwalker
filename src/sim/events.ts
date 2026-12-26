import type { EventReader, SimEvent, SimEventKind } from '../types';

const blank = (): SimEvent => ({
  kind: 'footfall',
  tick: 0,
  mech: -1,
  other: -1,
  part: null,
  weapon: null,
  position: { x: 0, y: 0, z: 0 },
  value: 0,
  mount: null,
  shot: -1,
});

/** Reuses its records. It grows only when a frame has more events than any before it. */
export class EventQueue implements EventReader {
  length = 0;
  private readonly pool: SimEvent[] = Array.from({ length: 128 }, blank);

  /** Returns a record with every optional field reset, for the caller to fill in. */
  push(kind: SimEventKind, tick: number, mech: number): SimEvent {
    let e = this.pool[this.length];
    if (!e) {
      e = blank();
      this.pool.push(e);
    }
    this.length++;
    e.kind = kind;
    e.tick = tick;
    e.mech = mech;
    e.other = -1;
    e.part = null;
    e.weapon = null;
    e.position.x = e.position.y = e.position.z = 0;
    e.value = 0;
    e.mount = null;
    e.shot = -1;
    return e;
  }

  at(index: number): SimEvent {
    const e = index < this.length ? this.pool[index] : undefined;
    if (!e) throw new RangeError(`No event at ${index}`);
    return e;
  }

  clear(): void {
    this.length = 0;
  }
}
