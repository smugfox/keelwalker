import { expect, type Page, test } from '@playwright/test';

// Budgets from docs/SPEC.md. Frame rate is left out: this browser renders in software.
const BUDGET = { drawCalls: 200, triangles: 400_000, simMs: 3, memoryMb: 500 };

const problems = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
  const seen: string[] = [];
  problems.set(page, seen);
  page.on('console', (m) => {
    if (m.type() === 'error') seen.push(m.text());
  });
  page.on('pageerror', (e) => seen.push(String(e)));
  await page.goto('/?seed=1&scene=range');
  await page.waitForFunction(() => (window.keelwalker?.state.tick ?? 0) > 5);
});

test.afterEach(({ page }) => {
  expect(problems.get(page)).toEqual([]);
});

const read = (page: Page) =>
  page.evaluate(() => {
    const game = window.keelwalker;
    const mech = game?.state.mechs[0];
    if (!game || !mech) throw new Error('game not running');
    return { tick: game.state.tick, seed: game.state.seed, ...mech.pose.position, stats: { ...game.stats } };
  });

test('starts, drives by key press and stays in budget', async ({ page }) => {
  await page.keyboard.press('F3');
  const before = await read(page);
  expect(before.seed).toBe(1);
  await page.keyboard.down('KeyW');
  await page.keyboard.down('KeyD');
  await page.waitForFunction((t) => (window.keelwalker?.state.tick ?? 0) > t + 90, before.tick);
  await page.keyboard.up('KeyD');
  await page.keyboard.up('KeyW');
  await page.waitForFunction(() => (window.keelwalker?.stats.fps ?? 0) > 0);

  const after = await read(page);
  expect(after.z).toBeLessThan(before.z - 2);
  expect(after.x).toBeGreaterThan(before.x + 0.5);
  await expect(page.getByTestId('debug')).toContainText('draw calls');
  await page.screenshot({ path: 'test-results/smoke.png' });

  expect(after.stats.drawCalls).toBeGreaterThan(0);
  expect(after.stats.drawCalls).toBeLessThan(BUDGET.drawCalls);
  expect(after.stats.triangles).toBeLessThan(BUDGET.triangles);
  expect(after.stats.simMs).toBeLessThan(BUDGET.simMs);
  if (after.stats.memoryMb !== null) expect(after.stats.memoryMb).toBeLessThan(BUDGET.memoryMb);
  console.warn('stats', JSON.stringify(after.stats));
});

test('pauses, and freezes in a background tab without catching up', async ({ page }) => {
  await page.keyboard.press('KeyP');
  await expect(page.getByRole('status')).toBeVisible();
  const paused = await read(page);
  await page.waitForTimeout(500);
  expect((await read(page)).tick).toBe(paused.tick);
  await page.keyboard.press('KeyP');
  await page.waitForFunction((t) => (window.keelwalker?.state.tick ?? 0) > t, paused.tick);

  const setHidden = (hidden: boolean) =>
    page.evaluate((value) => {
      Object.defineProperty(document, 'hidden', { value, configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
      return window.keelwalker?.state.tick ?? 0;
    }, hidden);
  const left = await setHidden(true);
  await page.waitForTimeout(1500);
  const back = await setHidden(false);
  expect(back).toBe(left);
  await page.waitForFunction((t) => (window.keelwalker?.state.tick ?? 0) > t, back);
});

/** Everything left on the standing target, and what the player's guns are doing. */
const fight = (page: Page) =>
  page.evaluate(() => {
    const game = window.keelwalker;
    const [me, target] = game?.state.mechs ?? [];
    if (!game || !me || !target) throw new Error('game not running');
    return {
      health: Object.values(target.parts).reduce((sum, p) => sum + p.plating + p.frame, 0),
      target: me.target,
      aimYaw: me.aimTargetYaw,
      lag: Math.abs(me.aimTargetYaw - me.pose.torsoYaw),
      locked: game.hud.locked,
      camera: game.hud.camera,
    };
  });

test('takes the mouse, shoots the standing target and switches cameras', async ({ page }) => {
  await expect(page.getByTestId('notice')).toHaveText('Click to aim with the mouse. Esc frees it.');
  await page.mouse.click(640, 360);
  await page.waitForFunction(() => window.keelwalker?.hud.locked);
  await expect(page.getByTestId('notice')).toHaveText('');

  // The target stands 90 m out and 8 m right: about 40 pixels of mouse to the right, a few down.
  await page.mouse.move(680, 367);
  await page.waitForFunction(() => {
    const mech = window.keelwalker?.state.mechs[0];
    return !!mech && mech.aimTargetYaw < -0.05 && Math.abs(mech.aimTargetYaw - mech.pose.torsoYaw) < 1e-3;
  });
  const before = await fight(page);
  expect(before.aimYaw).toBeCloseTo(-40 * 0.0022, 3);
  expect(before.target).toBe(1);
  await expect(page.getByTestId('range')).toContainText(' m');

  // The deck gun first, so its slug is still on the way while the cutter burns.
  await page.mouse.down({ button: 'right' });
  await page.mouse.up({ button: 'right' });
  await page.waitForFunction(() => window.keelwalker?.state.projectiles.some((p) => p.active && p.position.z < -35));
  await page.mouse.down();
  // The slug lands while the cutter is still burning.
  await page.waitForFunction(() => window.keelwalker?.state.projectiles.every((p) => !p.active));
  // Long enough for the debris to spread and the HUD to catch up, well inside the burn.
  await page.waitForTimeout(100);
  await page.screenshot({ path: 'test-results/combat.png' });
  await page.mouse.up();
  await page.waitForFunction(
    () => window.keelwalker?.state.projectiles.every((p) => !p.active) && window.keelwalker.state.mechs[0]?.weapons[0]?.beam === 0,
  );
  const after = await fight(page);
  // The beam alone is 34 and the slug 50, so this needs both to land.
  expect(before.health - after.health).toBeGreaterThan(60);

  // Shift magnifies, and the mouse slows down to match.
  await page.keyboard.down('Shift');
  await page.waitForFunction(() => window.keelwalker?.hud.zoom === 3);
  const wide = (await fight(page)).aimYaw;
  await page.mouse.move(710, 367);
  await page.waitForTimeout(500);
  expect((await fight(page)).aimYaw - wide).toBeCloseTo((-30 * 0.0022) / 3, 3);
  await page.screenshot({ path: 'test-results/zoom.png' });
  await page.keyboard.up('Shift');
  await page.waitForFunction(() => window.keelwalker?.hud.zoom === 1);

  await page.keyboard.press('KeyV');
  await expect(page.getByTestId('view')).toHaveText('Cockpit view');
  expect((await fight(page)).camera).toBe('cockpit');
  await page.screenshot({ path: 'test-results/cockpit.png' });
  await page.keyboard.press('F3');
  await page.waitForFunction(() => (window.keelwalker?.stats.fps ?? 0) > 0);
  expect((await read(page)).stats.drawCalls).toBeLessThan(BUDGET.drawCalls);

  // Losing the pointer pauses, and a click on the view brings both back.
  await page.evaluate(() => document.exitPointerLock());
  await expect(page.getByRole('status')).toBeVisible();
  await page.mouse.click(640, 360);
  await page.waitForFunction(() => window.keelwalker?.hud.locked && !window.keelwalker.paused);

  await page.keyboard.press('KeyR');
  await page.waitForFunction(() => (window.keelwalker?.state.tick ?? 1e9) < 60);
  expect((await fight(page)).health).toBe(before.health);
});

test('opens the tuning panel mid-drive without pausing, and changes how the mech moves', async ({ page }) => {
  await page.mouse.click(640, 360);
  await page.waitForFunction(() => window.keelwalker?.hud.locked);
  await page.keyboard.press('F4');
  await page.waitForFunction(() => !window.keelwalker?.hud.locked && !window.keelwalker?.paused);
  const start = await read(page);
  await page.waitForFunction((t) => (window.keelwalker?.state.tick ?? 0) > t + 5, start.tick);

  await page.getByRole('slider', { name: /^Acceleration/ }).fill('1');
  await page.getByLabel('Enemy moves and shoots').uncheck();
  expect(await page.evaluate(() => window.keelwalker?.tuning.enemyActive)).toBe(false);
  await page.keyboard.down('KeyW');
  await page.waitForFunction((t) => (window.keelwalker?.state.tick ?? 0) > t + 65, start.tick);
  await page.screenshot({ path: 'test-results/tuning.png' });
  const speed = await page.evaluate(() => {
    const game = window.keelwalker;
    return { speed: game?.state.mechs[0]?.speed ?? 0, seconds: (game?.state.tick ?? 0) / 60 };
  });
  await page.keyboard.up('KeyW');
  expect(speed.speed).toBeGreaterThan(0.2);
  // At 1 m/s² it can't be faster than the seconds that have passed.
  expect(speed.speed).toBeLessThan(speed.seconds);
});

test('keeps held keys through F4 and a restart, and a quick double P resumes', async ({ page }) => {
  await page.mouse.click(640, 360);
  await page.waitForFunction(() => window.keelwalker?.hud.locked);
  await page.keyboard.down('KeyW');
  await page.keyboard.press('F4');
  await page.waitForFunction(() => !window.keelwalker?.hud.locked);
  await page.waitForFunction(() => window.keelwalker?.state.mechs[0]?.throttle === 1);
  await page.keyboard.press('KeyR');
  await page.waitForFunction(() => (window.keelwalker?.state.tick ?? 1e9) < 60);
  await page.waitForFunction(() => window.keelwalker?.state.mechs[0]?.throttle === 1);
  await page.keyboard.up('KeyW');

  await page.mouse.click(640, 360);
  await page.waitForFunction(() => window.keelwalker?.hud.locked);
  // What `paused` was after each press: the first must pause and the second resume.
  const seen = await page.evaluate(() => {
    const game = window.keelwalker;
    if (!game) return [];
    const after: boolean[] = [];
    for (let i = 0; i < 2; i++) {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyP', key: 'p', bubbles: true }));
      after.push(game.paused);
    }
    return after;
  });
  expect(seen).toEqual([true, false]);
  // Resume takes the mouse back, so the lock drops and returns too fast to catch in between.
  await page.waitForFunction(() => window.keelwalker?.hud.locked);
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => window.keelwalker?.paused)).toBe(false);
  expect(await page.evaluate(() => window.keelwalker?.hud.locked)).toBe(true);
});

test('the enemy waits until someone takes the controls', async ({ page }) => {
  const throttle = () => page.evaluate(() => window.keelwalker?.state.mechs[2]?.throttle);
  await page.waitForFunction(() => (window.keelwalker?.state.tick ?? 0) > 90);
  expect(await throttle()).toBe(0);
  await page.mouse.click(640, 360);
  await page.waitForFunction(() => window.keelwalker?.state.mechs[2]?.throttle !== 0);
});

test('leaves nothing behind over ten restarts', async ({ page }) => {
  test.setTimeout(120_000);
  const count = async () => {
    await page.keyboard.press('KeyR');
    await page.waitForFunction(() => (window.keelwalker?.state.tick ?? 999) < 60);
    await page.waitForFunction(() => (window.keelwalker?.state.tick ?? 0) > 70);
    return page.evaluate(() => ({ ...window.kwMemory?.(), drawCalls: window.keelwalker?.stats.drawCalls }));
  };
  await page.waitForFunction(() => (window.keelwalker?.state.tick ?? 0) > 70);
  const first = await count();
  let last = first;
  for (let i = 0; i < 9; i++) last = await count();
  console.warn('restarts', JSON.stringify({ first, last }));
  expect(last.geometries).toBe(first.geometries);
  expect(last.textures).toBe(first.textures);
  expect(last.drawCalls).toBeLessThanOrEqual((first.drawCalls ?? 0) + 2);
});
