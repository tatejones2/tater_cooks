import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { type Page, expect, test } from '@playwright/test';

const chatgpt = readFileSync(fileURLToPath(new URL('../fixtures/pasted/chatgpt-chicken.md', import.meta.url)), 'utf8');

async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, 'page should not scroll horizontally').toBeLessThanOrEqual(0);
}

async function createManual(page: Page, title: string) {
  await page.goto('/recipes/new');
  await page.getByRole('textbox', { name: /^Title/ }).fill(title);
  await page.getByLabel('Category', { exact: true }).selectOption('dinner');
  await page.getByLabel('Tags', { exact: true }).fill('weeknight,');
  await page.getByLabel('Serves', { exact: true }).fill('4');
  await page.getByLabel('Ingredient 1', { exact: true }).fill('2 cups rice');
  await page.getByLabel('Ingredient 1', { exact: true }).press('Enter');
  await page.getByLabel('Ingredient 2', { exact: true }).fill('1 (14 oz) can coconut milk');
  await page.getByLabel('Step 1', { exact: true }).fill('Simmer the rice in the coconut milk for 18 minutes.');
  await page.getByRole('textbox', { name: 'Notes', exact: true }).fill('Stir once halfway.');
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page.getByRole('heading', { level: 1, name: title })).toBeVisible();
}

test('create a recipe manually, refresh, and find it again with details intact', async ({ page }) => {
  await createManual(page, 'Coconut Rice');
  await page.reload();
  await expect(page.getByRole('heading', { level: 1, name: 'Coconut Rice' })).toBeVisible();
  await expect(page.getByText('Stir once halfway.')).toBeVisible();

  await page.goto('/');
  await page.getByLabel('Search recipes', { exact: true }).fill('coconut milk');
  await expect(page.locator('[data-recipe-card]')).toHaveCount(1);
  await page.getByRole('link', { name: 'Coconut Rice' }).click();
  const ingredients = page.locator('#ingredients');
  await expect(ingredients).toContainText('2 cups rice');
  await expect(ingredients).toContainText('1 (14 oz) can coconut milk');
  // Back to the cookbook keeps the search
  await page.getByRole('link', { name: 'Cookbook', exact: true }).click();
  await expect(page.getByLabel('Search recipes', { exact: true })).toHaveValue('coconut milk');
});

test('paste an AI response, review it, save it, and scale it', async ({ page }) => {
  await page.goto('/import?mode=text');
  await page.getByLabel('Recipe text', { exact: true }).fill(chatgpt);
  await page.getByRole('button', { name: 'Read recipe' }).click();
  await expect(page.getByRole('heading', { name: 'Review before saving' })).toBeVisible();
  await expect(page.getByRole('textbox', { name: /^Title/ })).toHaveValue('Lemon Garlic Chicken');
  await expect(page.getByText('Check these before saving')).toBeVisible();
  await page.getByRole('button', { name: 'Save to cookbook' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Lemon Garlic Chicken' })).toBeVisible();

  const panel = page.locator('#ingredients');
  await expect(panel).toContainText('1½ lb boneless chicken thighs');
  await page.getByRole('button', { name: 'More servings' }).click();
  await page.getByRole('button', { name: 'More servings' }).click();
  await expect(page.getByRole('textbox', { name: 'Servings' })).toHaveValue('6');
  await expect(panel).toContainText('2¼ lb boneless chicken thighs');
  await expect(panel).toContainText('3–4½ tbsp olive oil');
  await expect(panel).toContainText('Not scaled');
  await expect(page.getByText('Amounts in this step are for the original 4 servings.')).toBeVisible();
  await page.getByRole('button', { name: /Original \(4\)/ }).click();
  await expect(panel).toContainText('1½ lb boneless chicken thighs');
  // The original recipe is unchanged after scaling
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Servings' })).toHaveValue('4');
});

test('blocked URL imports explain themselves and offer the paste fallback', async ({ page }) => {
  await page.goto('/import');
  await page.getByLabel('Recipe page link', { exact: true }).fill('http://127.0.0.1:22/secret');
  await page.getByRole('button', { name: 'Import' }).click();
  await expect(page.getByRole('alert')).toContainText(/isn’t allowed|private or reserved|port/);
  await page.getByRole('button', { name: 'Paste the recipe instead' }).click();
  await expect(page.getByLabel('Recipe text', { exact: true })).toBeVisible();
});

test('unsaved changes are protected', async ({ page }) => {
  await page.goto('/recipes/new');
  await page.getByRole('textbox', { name: /^Title/ }).fill('Half-written');
  await page.getByRole('link', { name: 'Favorites' }).first().click();
  await expect(page.getByRole('dialog', { name: 'Leave without saving?' })).toBeVisible();
  await page.getByRole('button', { name: 'Keep editing' }).click();
  await expect(page.getByRole('textbox', { name: /^Title/ })).toHaveValue('Half-written');
});

test('favorite, duplicate, edit, filter and delete', async ({ page }) => {
  await createManual(page, 'Garlic Noodles');
  await page.getByRole('button', { name: 'Favorite', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Favorited' })).toHaveAttribute('aria-pressed', 'true');

  await page.goto('/favorites');
  await expect(page.getByRole('link', { name: 'Garlic Noodles' })).toBeVisible();

  await page.goto('/');
  await page.getByRole('button', { name: 'More actions for Garlic Noodles' }).click();
  await page.getByRole('menuitem', { name: 'Duplicate' }).click();
  await expect(page.getByRole('link', { name: 'Garlic Noodles (copy)' })).toBeVisible();

  await page.getByRole('button', { name: 'Dinner' }).click();
  await expect(page).toHaveURL(/category=dinner/);
  await page.getByRole('button', { name: 'Filter' }).click();
  await page.getByRole('button', { name: /^weeknight/ }).click();
  await expect(page).toHaveURL(/tag=weeknight/);

  await page.getByRole('link', { name: 'Garlic Noodles (copy)' }).click();
  await page.getByRole('link', { name: 'Edit' }).click();
  await page.getByRole('textbox', { name: /^Title/ }).fill('Sesame Garlic Noodles');
  await page.getByRole('button', { name: 'Save recipe' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Sesame Garlic Noodles' })).toBeVisible();

  await page.getByRole('button', { name: 'More recipe actions' }).click();
  await page.getByRole('menuitem', { name: 'Delete' }).click();
  await expect(page.getByRole('dialog', { name: 'Delete this recipe?' })).toBeVisible();
  await page.getByRole('button', { name: 'Delete recipe' }).click();
  await expect(page.getByRole('link', { name: 'Sesame Garlic Noodles' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Garlic Noodles', exact: true })).toBeVisible();
});

test('print output shows the selected servings and hides navigation', async ({ page }) => {
  await createManual(page, 'Printable Stew');
  await page.getByRole('button', { name: 'More servings' }).click();
  await page.emulateMedia({ media: 'print' });
  await expect(page.locator('header[data-app-header]')).toBeHidden();
  await expect(page.getByText('For 5 servings (scaled from 4)')).toBeVisible();
  await expect(page.locator('#ingredients')).toContainText('2½ cups rice');
});

test('works without motion and without WebGL', async ({ browser }) => {
  const context = await browser.newContext({ reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type: string, ...args: unknown[]) {
      if (/webgl/.test(type)) return null;
      return orig.call(this, type as '2d', ...(args as []));
    } as typeof orig;
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Good food');
  await page.waitForTimeout(1500);
  await expect(page.locator('canvas')).toHaveCount(0);
  await page.getByRole('button', { name: 'Add recipe' }).first().click();
  await expect(page.getByRole('dialog', { name: 'Add a recipe' })).toBeVisible();
  await context.close();
});

test('phone layout: checklist, navigation and no horizontal overflow @mobile', async ({ page }) => {
  await createManual(page, 'Phone Friendly Chili');
  await noHorizontalOverflow(page);
  const box = page.getByRole('checkbox').first();
  await box.check();
  await expect(box).toBeChecked();
  await page.reload();
  await expect(page.getByRole('checkbox').first()).toBeChecked();
  await page.getByRole('button', { name: 'Reset checks' }).click();
  await expect(page.getByRole('checkbox').first()).not.toBeChecked();
  await page.getByRole('link', { name: 'Directions' }).click();
  await expect(page.getByRole('heading', { name: 'Directions' })).toBeInViewport();
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Cookbook' }).click();
  await noHorizontalOverflow(page);
  await page.goto('/import?mode=text');
  await noHorizontalOverflow(page);
  await page.goto('/recipes/new');
  await noHorizontalOverflow(page);
});
