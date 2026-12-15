import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const chatgpt = readFileSync(fileURLToPath(new URL('../fixtures/pasted/chatgpt-chicken.md', import.meta.url)), 'utf8');

test('browser-only build: samples, deep links, scaling, paste import and backup — all without a server', async ({ page }) => {
  const apiCalls: string[] = [];
  page.on('request', (req) => {
    if (new URL(req.url()).pathname.includes('/api/')) apiCalls.push(req.url());
  });

  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Your cookbook is empty' })).toBeVisible();
  await page.getByRole('button', { name: 'Add sample recipes' }).click();
  await expect(page.locator('[data-recipe-card]').first()).toBeVisible();

  await page.getByRole('link', { name: 'Buttermilk Pancakes' }).click();
  await expect(page).toHaveURL(/\/tater_cooks\/recipes\//);
  await expect(page.getByRole('heading', { level: 1, name: 'Buttermilk Pancakes' })).toBeVisible();

  // A hard reload of a deep link must still boot the app (GitHub Pages serves 404.html here).
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Buttermilk Pancakes' })).toBeVisible();
  await page.getByRole('button', { name: 'More servings' }).click();
  await page.getByRole('button', { name: 'More servings' }).click();
  await expect(page.getByRole('textbox', { name: 'Servings' })).toHaveValue('6');
  await expect(page.locator('#ingredients')).toContainText('3 cups all-purpose flour');

  // Import opens on the paste tab; the link tab explains why it isn't available here.
  await page.goto('import');
  await page.getByRole('tab', { name: /link/i }).click();
  await expect(page.getByText('Link import needs the Tater Cooks server.')).toBeVisible();
  await page.getByRole('button', { name: 'Paste recipe text instead' }).click();
  await page.getByLabel('Recipe text', { exact: true }).fill(chatgpt);
  await page.getByRole('button', { name: 'Read recipe' }).click();
  await page.getByRole('button', { name: 'Save to cookbook' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Lemon Garlic Chicken' })).toBeVisible();

  await page.goto('settings');
  await expect(page.getByText('Your recipes are stored only in this browser, on this device.')).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download backup' }).click()]);
  const backup = JSON.parse(readFileSync((await download.path())!, 'utf8'));
  expect(backup.format).toBe('mise-cookbook');
  expect(backup.recipes.map((r: { title: string }) => r.title)).toContain('Lemon Garlic Chicken');

  expect(apiCalls, 'the static build must never call a server API').toEqual([]);
});

test('an outdated cached page reloads itself into the new release, once', async ({ page }) => {
  let loads = 0;
  page.on('load', () => loads++);
  // Pretend the server now serves a newer build: the page's own index.html check sees a different entry script.
  await page.route(/\/tater_cooks\/$/, async (route) => {
    if (route.request().resourceType() !== 'fetch') return route.continue();
    const res = await route.fetch();
    const html = (await res.text()).replace(/assets\/index-[\w-]+\.js/, 'assets/index-NEWRELEASE.js');
    await route.fulfill({ response: res, body: html });
  });
  await page.goto('./');
  await expect.poll(() => loads).toBe(2); // reloaded once…
  await page.waitForTimeout(1500);
  expect(loads).toBe(2); // …and the loop guard stops it there, even though the "new" build never appears
  await expect(page.getByRole('link', { name: /Tater Cooks/ })).toBeVisible();
});
