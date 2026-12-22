/**
 * What the phase 3 sim will do, seen and heard from a state written by hand (smoke/harness), plus
 * pictures of it under test-results/phase3.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, type Page, test } from '@playwright/test';
import react from '@vitejs/plugin-react';
import { build, preview, type PreviewServer } from 'vite';

// One server and one page at a time: software rendering is slow.
test.describe.configure({ mode: 'serial', timeout: 120_000 });

const SHOTS = 'test-results/phase3';
/** Software rendering can hold the page's clock for seconds after a burst of frames. */
const patient = expect.configure({ timeout: 45_000 });
let server: PreviewServer;
let base = '';
let out = '';
const problems = new WeakMap<Page, string[]>();

test.beforeAll(async () => {
  test.setTimeout(120_000);
  out = mkdtempSync(join(tmpdir(), 'kw-harness-'));
  const shared = { configFile: false as const, root: resolve('smoke/harness'), logLevel: 'error' as const };
  await build({ ...shared, plugins: [react()], build: { outDir: out, emptyOutDir: true, chunkSizeWarningLimit: 6000 } });
  server = await preview({ ...shared, build: { outDir: out }, preview: { host: '127.0.0.1', port: 4310, strictPort: false } });
  base = server.resolvedUrls?.local[0] ?? '';
});

test.afterAll(async () => {
  await server?.close();
  rmSync(out, { recursive: true, force: true });
});

test.beforeEach(async ({ page }) => {
  const seen: string[] = [];
  problems.set(page, seen);
  page.on('console', (m) => {
    if (m.type() === 'error') seen.push(m.text());
  });
  page.on('pageerror', (e) => seen.push(String(e)));
});

test.afterEach(({ page }) => {
  expect(problems.get(page)).toEqual([]);
});

const open = async (page: Page, query = ''): Promise<void> => {
  await page.goto(`${base}${query}`);
  await page.waitForFunction(() => (window.fake?.state.tick ?? 0) > 2);
  // A click starts the sound, so that every sound is exercised.
  await page.mouse.click(5, 5);
  await page.evaluate(() => window.fake?.hold());
};

/** Wave three, with what is left of the first two lying about. */
const waveThree = (page: Page, wrecks: boolean) =>
  page.evaluate((old) => {
    const f = window.fake;
    if (!f) throw new Error('no harness');
    if (old) {
      for (const [x, z] of [[-30, -90], [34, -112], [6, -150]] as const) {
        const id = f.addMech('hunter', x, z);
        const mech = f.state.mechs[id];
        if (mech) mech.alive = false;
      }
      for (let i = 0; i < 5; i++) {
        const id = f.addDrone(i < 3 ? 'skimmer' : 'crawler', -24 + i * 11, -74 - (i % 2) * 12, i);
        const drone = f.state.drones[id - 100];
        if (drone) drone.alive = false;
      }
    }
    const breaker = f.addMech('breaker', -6, -105);
    f.addMech('runner', -42, -84, Math.PI - 0.5);
    f.addMech('runner', 30, -80, Math.PI + 0.4);
    const crawler = f.addDrone('crawler', 12, -66, Math.PI + 0.25);
    f.addDrone('crawler', -22, -62, Math.PI - 0.3);
    f.addDrone('skimmer', -9, -56, -2.2);
    f.addDrone('skimmer', 8, -52, 2.6);
    const s = f.state;
    Object.assign(s.mission, { phase: 'wave', wave: 3, objectiveHealth: 265 });
    const me = s.mechs[0];
    if (me) {
      me.target = breaker;
      me.aimPoint = { x: -6, y: f.ground(-6, -105) + 8, z: -105 };
      const rack = me.weapons.find((w) => w.id === 'flareRack');
      if (rack) rack.lock = 0.6;
    }
    f.advance(30);
    return { breaker, crawler };
  }, wrecks);

const counts = (page: Page) =>
  page.evaluate(() => {
    const info = window.fake?.view.renderer.info;
    return {
      calls: info?.render.calls ?? 0,
      triangles: info?.render.triangles ?? 0,
      geometries: info?.memory.geometries ?? 0,
      textures: info?.memory.textures ?? 0,
      mechs: window.kwMechs ?? [],
    };
  });

/** A burst of everything that can be fired and everything that can happen. */
const fight = (page: Page) =>
  page.evaluate(() => {
    const f = window.fake;
    if (!f) throw new Error('no harness');
    const s = f.state;
    const me = s.mechs[0];
    const foe = s.mechs.find((m) => m.alive && m.team === 'enemy');
    if (!me || !foe) throw new Error('nobody to fight');
    const mine = { x: me.pose.position.x + 3, y: me.pose.position.y + 8, z: me.pose.position.z - 4 };
    const theirs = { x: foe.pose.position.x, y: foe.pose.position.y + 8, z: foe.pose.position.z };
    const side = { x: mine.x - 6, y: mine.y, z: mine.z };
    f.emit('fire', 0, mine, { weapon: 'needleArray', part: 'leftArm' });
    f.emit('impact', foe.id, theirs, { other: 0, weapon: 'needleArray', part: 'hull', value: 12 });
    for (let i = 0; i < 6; i++) f.shoot('rivetGun', 0, side, theirs, 0.03 + i * 0.035);
    f.emit('fire', 0, side, { weapon: 'rivetGun', part: 'rightArm' });
    for (let i = 0; i < 5; i++) f.shoot('flareRack', 0, { x: mine.x - 3, y: mine.y + 2 + i * 0.4, z: mine.z }, { x: theirs.x + (i - 2) * 6, y: theirs.y + 5, z: theirs.z }, 0.2 + i * 0.05);
    f.shoot('depthMortar', 0, side, { x: theirs.x + 25, y: theirs.y + 20, z: theirs.z }, 0.5);
    f.shoot('deckGun', foe.id, theirs, mine, 0.15);
    for (const drone of s.drones) {
      if (!drone.alive) continue;
      const from = { x: drone.position.x, y: drone.position.y + 3, z: drone.position.z };
      const gun = drone.kind === 'skimmer' ? 'lightRivetGun' : 'lightDeckGun';
      f.shoot(gun, drone.id, from, mine, 0.08);
      f.emit('fire', drone.id, from, { weapon: gun });
    }
    const blast = { x: foe.pose.position.x + 14, y: f.ground(foe.pose.position.x + 14, foe.pose.position.z + 10), z: foe.pose.position.z + 10 };
    f.emit('impact', -1, blast, { other: 0, weapon: 'depthMortar', value: 45 });
    f.emit('fire', 0, mine, { weapon: 'depthMortar', part: 'hull' });
    f.emit('fire', 0, mine, { weapon: 'flareRack', part: 'hull' });
    f.emit('fire', foe.id, theirs, { weapon: 'deckGun', part: 'leftArm' });
    f.emit('dryFire', 0, mine, { weapon: 'deckGun' });
    f.emit('objectiveDamaged', 200, { x: 0, y: f.ground(0, 0) + 8, z: -9 }, { value: 12 });
    s.mission.objectiveHealth -= 12;
    f.advance(14);
  });

test('grows mechs and drones mid-game, stays in budget and leaks nothing over ten restarts', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page);
  await waveThree(page, false);
  await fight(page);
  const clean = await counts(page);
  await page.evaluate(() => window.fake?.restart());
  await waveThree(page, true);
  await fight(page);
  const full = await counts(page);
  console.warn('budget, wave 3', JSON.stringify(clean), 'with wrecks', JSON.stringify(full));
  for (const c of [clean, full]) {
    expect(c.calls).toBeLessThan(200);
    expect(c.triangles).toBeLessThan(400_000);
  }
  for (const mech of full.mechs) {
    expect(mech.triangles).toBeLessThanOrEqual(12_000);
    expect(mech.drawCalls).toBeLessThanOrEqual(25);
  }

  // A small window from here: only the counts matter, and software rendering is slow.
  await page.setViewportSize({ width: 640, height: 360 });
  const cycle = async () => {
    await page.evaluate(() => window.fake?.restart());
    await waveThree(page, true);
    await fight(page);
    return counts(page);
  };
  const first = await cycle();
  let last = first;
  for (let i = 0; i < 9; i++) last = await cycle();
  console.warn('after ten restarts', JSON.stringify({ first: { ...first, mechs: 0 }, last: { ...last, mechs: 0 } }));
  expect(last.geometries).toBe(first.geometries);
  expect(last.textures).toBe(first.textures);
  expect(last.calls).toBeLessThanOrEqual(first.calls + 4);
});

test('tells the mission on the HUD and lays it out at three sizes', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await open(page);
  await page.evaluate(() => window.fake?.advance(20));
  await patient(page.getByTestId('objective')).toHaveText('DEFEND THE PUMPHOUSE');
  await patient(page.getByTestId('wave')).toHaveText('WAVE 1 OF 3');
  await patient(page.getByTestId('wave-status')).toContainText('FIRST WAVE IN 8 S');

  const { breaker } = await waveThree(page, false);
  await fight(page);
  await patient(page.getByTestId('wave')).toHaveText('WAVE 3 OF 3');
  await patient(page.getByTestId('wave-status')).toHaveText('7 ENEMIES LEFT');
  await patient(page.getByTestId('objective-health')).toHaveText('253 / 400');
  await patient(page.getByTestId('alarm')).toContainText('UNDER ATTACK');
  await patient(page.getByTestId('lock')).toHaveText('LOCKING 60%');
  await patient(page.getByTestId('target-name')).toHaveText('Breaker');
  await patient(page.getByTestId('weapon-2-state')).toHaveText('READY');
  await page.screenshot({ path: `${SHOTS}/fight-1920.png` });

  await page.evaluate(() => {
    const f = window.fake;
    const me = f?.state.mechs[0];
    if (!f || !me) return;
    const rack = me.weapons[2];
    if (rack) rack.lock = 1;
    me.repairing = true;
    me.inBrine = true;
    f.advance(8);
  });
  await patient(page.getByTestId('lock')).toHaveText('[ LOCKED ]');
  await patient(page.getByTestId('repairing')).toHaveText('REPAIRING');
  await patient(page.getByTestId('brine')).toContainText('BRINE');
  for (const [width, height] of [[1280, 720], [960, 600]] as const) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => window.fake?.advance(8));
    await page.screenshot({ path: `${SHOTS}/hud-${width}.png` });
  }

  // No block of the display may lie over another at the smallest size.
  const boxes = await page.evaluate(() =>
    ['.skd-brief', '.skd-twist', '.skd-target', '.skd-left', '.skd-right', '.skd-alarm'].map((selector) => {
      const r = document.querySelector(selector)?.getBoundingClientRect();
      return { selector, left: r?.left ?? 0, right: r?.right ?? 0, top: r?.top ?? 0, bottom: r?.bottom ?? 0 };
    }),
  );
  for (let i = 0; i < boxes.length; i++) {
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      if (!a || !b) continue;
      const apart = a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top;
      expect(apart, `${a.selector} and ${b.selector}`).toBe(true);
    }
  }

  // A drone for a target: one health value in place of the figure.
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.evaluate((mechId) => {
    const f = window.fake;
    const me = f?.state.mechs[0];
    const drone = f?.state.drones[0];
    if (!f || !me || !drone || mechId < 0) return;
    me.target = drone.id;
    drone.health = 25;
    f.advance(8);
  }, breaker);
  await patient(page.getByTestId('target-name')).toHaveText('Crawler');
  await patient(page.getByTestId('target-health')).toHaveText('25 / 40');
  await patient(page.locator('[data-id="target-table"]')).toBeHidden();
  await page.screenshot({ path: `${SHOTS}/drone-target.png` });

  const finish = async (phase: 'won' | 'lost', health: number): Promise<void> => {
    await page.evaluate(
      ([to, left]) => {
        const f = window.fake;
        if (!f) return;
        Object.assign(f.state.mission, { phase: to, objectiveHealth: left });
        f.emit('missionEnd', -1, { x: 0, y: 0, z: 0 }, { value: to === 'won' ? 1 : 0 });
        f.advance(4);
      },
      [phase, health] as const,
    );
  };
  await finish('won', 200);
  await patient(page.getByTestId('notice')).toHaveText('Mission won. The pumphouse held. Press R to restart.');
  await page.screenshot({ path: `${SHOTS}/won.png` });
  await finish('lost', 0);
  await patient(page.getByTestId('notice')).toHaveText('Mission lost. The pumphouse is down. Press R to restart.');
  await page.screenshot({ path: `${SHOTS}/lost.png` });
});

test('keeps the plain look working with the same facts in text', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page, '?look=grey');
  await waveThree(page, true);
  await fight(page);
  await patient(page.getByTestId('wave')).toHaveText('WAVE 3 OF 3');
  await patient(page.getByTestId('objective-health')).toHaveText('253 / 400');
  await patient(page.getByTestId('lock')).toHaveText('LOCKING 60%');
  await page.screenshot({ path: `${SHOTS}/grey.png` });
});

test('pictures of the models', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 });
  await open(page);
  await page.addStyleTag({ content: '#ui { display: none }' });
  const shoot = async (name: string, photo: Window['kwPhoto'], steps = 2): Promise<void> => {
    await page.evaluate(
      ([to, n]) => {
        window.kwPhoto = to ?? null;
        window.fake?.advance(n ?? 2);
      },
      [photo, steps] as const,
    );
    await page.screenshot({ path: `${SHOTS}/${name}.png` });
  };
  const y = await page.evaluate(() => {
    const f = window.fake;
    if (!f) return 0;
    f.addMech('runner', -16, -60);
    f.addMech('hunter', 0, -60);
    f.addMech('breaker', 18, -60);
    f.addDrone('skimmer', -40, -40, 2.3);
    f.addDrone('crawler', -30, -40, 2.3);
    Object.assign(f.state.mission, { phase: 'wave', wave: 1 });
    f.advance(120);
    return f.ground(0, 0);
  });
  await shoot('frames-front', { x: 0, y: y + 10, z: -12, yaw: 0, pitch: -3, fov: 45 });
  await shoot('frame-runner', { focus: 1, az: 30, dist: 20, height: 7, lookAt: 5, fov: 45 });
  await shoot('frame-breaker', { focus: 3, az: -35, dist: 30, height: 10, lookAt: 7, fov: 45 });
  await shoot('player-weapons', { focus: 0, az: 35, dist: 17, height: 11, lookAt: 7.5, fov: 45 });
  await shoot('drones', { x: -35, y: y + 6, z: -26, yaw: 0, pitch: -14, fov: 45 });
  await shoot('pumphouse-front', { x: -30, y: y + 17, z: 42, yaw: -35, pitch: -14, fov: 50 });
  await shoot('pumphouse-back', { x: 26, y: y + 12, z: -40, yaw: 147, pitch: -8, fov: 50 });
  await shoot('pad', { x: 58, y: y + 16, z: 30, yaw: 45, pitch: -27, fov: 50 });
  await shoot('pool', { x: -50, y: y + 18, z: 14, yaw: 38, pitch: -25, fov: 55 });

  for (const [name, fit] of [
    ['fit-needle-rivet-mortar', { leftArm: 'needleArray', rightArm: 'rivetGun', shoulder: 'depthMortar' }],
    ['fit-cutter-deck-flare', { leftArm: 'arcCutter', rightArm: 'deckGun', shoulder: 'flareRack' }],
  ] as const) {
    await page.evaluate((to) => {
      window.fake?.refit(to);
    }, fit);
    await shoot(name, { focus: 0, az: 20, dist: 15, height: 10, lookAt: 7.5, fov: 45 }, 30);
  }

  await page.evaluate(() => {
    window.fake?.restart();
  });
  await waveThree(page, false);
  await page.evaluate(() => {
    const f = window.fake;
    if (!f) return;
    const d = f.state.drones[2];
    if (d) {
      d.alive = false;
      f.emit('droneDestroyed', d.id, d.position);
    }
  });
  await fight(page);
  await shoot('battle', { x: 40, y: y + 24, z: -20, yaw: 33, pitch: -15, fov: 60 }, 6);
  await page.evaluate(() => {
    const f = window.fake;
    if (!f) return;
    f.state.mission.objectiveHealth = 0;
    f.state.mission.phase = 'lost';
  });
  await shoot('pumphouse-down', { x: -48, y: y + 22, z: 55, yaw: -40, pitch: -13, fov: 55 }, 70);
});
