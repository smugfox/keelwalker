import { describe, expect, it } from 'vitest';
import { DRONE_ID, type SimState } from '../src/types';
import { Alarm, brief, enemiesLeft, lockText, underFlares, notice, targetInfo } from '../src/ui/mission';

const mech = (team: 'player' | 'enemy', alive = true) => ({
  team, alive, target: -1, pilot: 'commands', weapons: [], parts: {},
  pose: { position: { x: 0, y: 0, z: 0 } },
});

const state = (over: Partial<SimState['mission']> = {}) => {
  const s = {
    tick: 0,
    seed: 1,
    mechs: [mech('player')],
    drones: [] as object[],
    projectiles: [],
    mission: { phase: 'wave', wave: 2, timer: 0, objectiveHealth: 300, objectiveMaxHealth: 400, ...over },
  };
  return s as unknown as SimState;
};

const drone = (alive: boolean, z = -30) => ({
  id: DRONE_ID, kind: 'crawler', alive, position: { x: 0, y: 0, z }, health: 24.2, maxHealth: 40,
});

describe('mission brief', () => {
  it('tells the wave, the pumphouse and how many are left, counting only the living', () => {
    const s = state();
    s.mechs.push(mech('enemy') as never, mech('enemy', false) as never);
    s.drones.push(drone(true) as never, drone(false) as never);
    expect(enemiesLeft(s)).toBe(2);
    expect(brief(s, 3)).toMatchObject({ health: '300 / 400', share: 0.75, wave: 'WAVE 2 OF 3', status: '2 ENEMIES LEFT' });
  });

  it('counts down to the next wave', () => {
    expect(brief(state({ phase: 'intermission', wave: 0, timer: 7.2 }), 3)).toMatchObject({ wave: 'WAVE 1 OF 3', status: 'FIRST WAVE IN 8 S' });
    expect(brief(state({ phase: 'intermission', wave: 2, timer: 15 }), 3)).toMatchObject({ wave: 'WAVE 3 OF 3', status: 'NEXT WAVE IN 15 S' });
  });

  it('says how it ended and how to start again', () => {
    expect(notice(state({ phase: 'won' }), 3, 'hint')).toContain('Mission won');
    expect(notice(state({ phase: 'lost', objectiveHealth: 0 }), 3, '')).toContain('pumphouse is down');
    expect(notice(state({ phase: 'lost' }), 3, '')).toContain('mech was destroyed');
    for (const phase of ['won', 'lost'] as const) expect(notice(state({ phase }), 3, '')).toContain('Press R');
    // Between waves, with nothing alive, the fight is not over.
    expect(notice(state({ phase: 'intermission' }), 3, 'hint')).toBe('hint');
  });
});

describe('Alarm', () => {
  it('sounds for a few seconds after the pumphouse loses health, and forgets on a restart', () => {
    const alarm = new Alarm();
    const s = state();
    expect(alarm.update(s)).toBe(false);
    s.tick = 10;
    s.mission.objectiveHealth = 290;
    expect(alarm.update(s)).toBe(true);
    s.tick = 10 + 5 * 60;
    expect(alarm.update(s)).toBe(false);
    s.tick = 400;
    s.mission.objectiveHealth = 280;
    expect(alarm.update(s)).toBe(true);
    s.tick = 1;
    s.mission.objectiveHealth = 400;
    expect(alarm.update(s)).toBe(false);
  });
});

describe('target and lock', () => {
  it('gives a drone one health value and a mech none', () => {
    const s = state();
    s.drones.push(drone(true) as never);
    const me = s.mechs[0];
    if (!me) throw new Error('no player');
    me.target = DRONE_ID;
    expect(targetInfo(s)).toEqual({ name: 'Crawler', distance: 30, health: { now: 25, max: 40 } });
    s.mechs.push({ ...mech('enemy'), pilot: 'hunter' } as never);
    me.target = 1;
    expect(targetInfo(s)).toMatchObject({ name: 'Hunter', health: null });
    me.target = -1;
    expect(targetInfo(s)).toBeNull();
  });

  it('warns of flares on their way to the player until the mission is over', () => {
    const s = state();
    const flare = { active: true, weapon: 'flareRack', owner: 1, target: 1 };
    s.projectiles.push(flare as never);
    expect(underFlares(s)).toBe(false);
    flare.target = 0;
    expect(underFlares(s)).toBe(true);
    flare.active = false;
    expect(underFlares(s)).toBe(false);
    flare.active = true;
    s.mission.phase = 'lost';
    expect(underFlares(s)).toBe(false);
  });

  it('says the lock in words, not only in color', () => {
    expect(lockText(-1)).toBe('');
    expect(lockText(0)).toBe('NO LOCK');
    expect(lockText(0.6)).toBe('LOCKING 60%');
    expect(lockText(1)).toBe('[ LOCKED ]');
  });
});
