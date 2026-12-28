/** A plain address opens the title. Title, lab and launch, by keyboard alone. */
import { expect, type Page, test } from '@playwright/test';

const problems = new WeakMap<Page, string[]>();

test.beforeEach(({ page }) => {
  const seen: string[] = [];
  problems.set(page, seen);
  page.on('console', (m) => {
    // Headless browsers here have no sound device; the game plays on without it.
    if (m.type() === 'error' && !m.text().includes('AudioContext')) seen.push(m.text());
  });
  page.on('pageerror', (e) => seen.push(String(e)));
});

test.afterEach(({ page }) => {
  expect(problems.get(page)).toEqual([]);
});

test('title, lab and launch by keyboard, with the loadout saved', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Keelwalker' })).toBeVisible();
  await page.waitForFunction(() => window.keelwalker?.paused === true);
  const menu = page.getByRole('menuitem');
  await expect(menu.first()).toBeFocused();

  // Difficulty, then into the lab.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  await expect(page.getByRole('menuitem', { name: /Difficulty/ })).toContainText('Hard');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Mech lab', { exact: true })).toBeVisible();
  await expect(page.getByRole('option', { name: /Left arm/ })).toBeFocused();

  // Shoulder: the depth mortar is a ton over. Launch can't go, and says why.
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.getByText("Can't launch: over payload by 1 t.")).toBeVisible();
  await page.keyboard.press('KeyL');
  await expect(page.getByRole('button', { name: /Launch/ })).toBeFocused();
  await expect(page.getByText('Mech lab', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('keelwalker.loadout'))).toBeNull();

  // Fix it with the right arm: a needle array in place of the deck gun. That saves.
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('keelwalker.loadout') ?? 'null'));
  expect(saved?.mounts.rightArm.weapon).toBe('needleArray');
  expect(saved?.mounts.shoulder.weapon).toBe('depthMortar');
  await page.screenshot({ path: 'test-results/lab.png' });

  // Launch: the game runs with that mech and difficulty, and the HUD is up.
  await page.keyboard.press('KeyL');
  await page.waitForFunction(() => window.keelwalker?.paused === false);
  const start = await page.evaluate(() => window.keelwalker?.state.tick ?? 0);
  await page.waitForFunction((t) => (window.keelwalker?.state.tick ?? 0) > t + 30, start);
  expect(
    await page.evaluate(() => [window.keelwalker?.state.mechs[0]?.loadout.mounts.rightArm?.weapon, window.keelwalker?.difficulty]),
  ).toEqual(['needleArray', 'hard']);
  await expect(page.getByText('Mech lab', { exact: true })).toHaveCount(0);

  // Pause, ask before restarting, cancel, resume.
  await page.keyboard.press('KeyP');
  await expect(page.getByRole('status')).toContainText('Paused');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Restart? Enter again to confirm.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText('Restart? Enter again to confirm.')).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.keelwalker?.paused === false);

  // A reload keeps the mech.
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Keelwalker' })).toBeVisible();
  await expect(page.getByText('Needle array')).toBeVisible();
});

test('a restart within the results delay keeps the new mission running, and M updates the sound item', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/');
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  await page.waitForFunction(() => window.keelwalker?.paused === true);
  const sound = page.getByRole('menuitem', { name: /Sound/ });
  await expect(sound).toContainText('40%');
  await page.keyboard.press('KeyM');
  await expect(sound).toContainText('Off');
  await page.keyboard.press('KeyM');
  await expect(sound).toContainText('40%');
  // ← → on the Sound item change the volume, and it is kept.
  // Sound is the last item: ↑ from Launch wraps to it.
  await page.keyboard.press('ArrowUp');
  await expect(sound).toBeFocused();
  await page.keyboard.press('ArrowLeft');
  await expect(sound).toContainText('30%');
  expect(await page.evaluate(() => [window.keelwalker?.hud.volume, localStorage.getItem('keelwalker.volume')])).toEqual([0.3, '0.3']);
  await page.screenshot({ path: 'test-results/title.png' });
  await page.keyboard.press('ArrowRight');
  await expect(sound).toContainText('40%');
  // Enter mutes, and a click on the arrows steps the way they point.
  await page.keyboard.press('Enter');
  await expect(sound).toContainText('Off');
  await page.keyboard.press('Enter');
  await expect(sound).toContainText('40%');
  await sound.locator('[data-step="-1"]').click();
  await expect(sound).toContainText('30%');
  await sound.locator('[data-step="1"]').click();
  await expect(sound).toContainText('40%');
  const difficulty = page.getByRole('menuitem', { name: /Difficulty/ });
  await difficulty.locator('[data-step="-1"]').click();
  await expect(difficulty).toContainText('Easy');
  await difficulty.locator('[data-step="1"]').click();
  await expect(difficulty).toContainText('Normal');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('menuitem', { name: /Launch/ })).toBeFocused();

  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.keelwalker?.paused === false);
  await expect(page.getByRole('heading', { name: 'Keelwalker' })).toHaveCount(0);
  await page.waitForTimeout(500);
  // Stand in for the end of the mission, then restart before its results are due.
  await page.evaluate(() => {
    const mission = window.keelwalker?.state.mission as { phase: string } | undefined;
    if (mission) mission.phase = 'won';
  });
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyR');
  await page.waitForFunction(() => (window.keelwalker?.state.tick ?? 1e9) < 60);
  await page.waitForTimeout(2500);
  expect(await page.evaluate(() => window.keelwalker?.paused)).toBe(false);
  await expect(page.getByRole('menuitem', { name: /Retry/ })).toHaveCount(0);
});

test('the lab opened from pause after the mission ended goes back to its results', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/');
  await page.waitForFunction(() => window.keelwalker?.paused === true);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.keelwalker?.paused === false);
  await expect(page.getByRole('heading', { name: 'Keelwalker' })).toHaveCount(0);
  await page.waitForTimeout(500);
  // Stand in for the end of the mission, then pause before its results are due.
  await page.evaluate(() => {
    const mission = window.keelwalker?.state.mission as { phase: string } | undefined;
    if (mission) mission.phase = 'lost';
  });
  await page.waitForTimeout(300);
  await page.keyboard.press('KeyP');
  await expect(page.getByRole('status')).toContainText('Paused');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(page.getByText('Mech lab', { exact: true })).toBeVisible();
  await page.waitForTimeout(2500);
  await expect(page.getByText('Mech lab', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menuitem', { name: /Retry/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Keelwalker' })).toHaveCount(0);
});
