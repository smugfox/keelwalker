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
  await page.goto('/?seed=1');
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
