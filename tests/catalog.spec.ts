import { test, expect, type Page } from '@playwright/test';
import { ids, installBackend, signIn } from './backend.mjs';

let errors: string[];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 412, height: 892 });
});
test.afterEach(() => expect(errors).toEqual([]));

const sheet = (page: Page) => page.locator('dialog[data-sheet]').last();
const go = (page: Page, path: string) => page.evaluate((to) => { location.hash = '#/' + to; }, path);
const edit = (page: Page) => go(page, `plan/workout/${ids.push}`);
const save = (page: Page) => page.getByRole('button', { name: 'Save workout' }).click();
const saved = (state: any) => state.calls.filter((call: any) => call.name === 'save_template_exercises').at(-1)?.body.p_exercises ?? [];
const set = async (page: Page, label: string, value: string) => {
  const input = page.getByLabel(label, { exact: true });
  await input.fill(value);
  await input.press('Tab');
};
const browse = async (page: Page) => {
  await page.getByRole('button', { name: 'Add an exercise' }).click();
  await sheet(page).getByRole('button', { name: 'Browse all with filters' }).click();
};
async function find(page: Page, words: string, name: string | RegExp) {
  await browse(page);
  await page.getByLabel('Search exercises').fill(words);
  await sheet(page).getByRole('listitem').getByRole('button', { name }).first().click();
}

test('another name finds an exercise, and its version and label are saved', async ({ page }) => {
  const state = await installBackend(page);
  await signIn(page);
  await edit(page);
  await find(page, 'scott curl', /^Preacher curl/);
  await sheet(page).getByRole('button', { name: 'Machine', exact: true }).click();
  await sheet(page).getByRole('button', { name: 'More versions' }).click();
  await sheet(page).getByLabel(/^Your own label/).fill('Hotel gym');
  await sheet(page).getByRole('button', { name: 'Add to workout' }).click();
  // Nothing is written before it is saved.
  expect(saved(state)).toHaveLength(0);
  await save(page);
  await expect.poll(() => saved(state).at(-1)).toMatchObject({ name: 'Machine preacher curl', catalog_key: 'preacher-curl|equipment=machine', setup_label: 'Hotel gym' });
  // The other exercises are still there, in order.
  expect(saved(state).slice(0, 3).map((row: any) => row.id)).toEqual([ids.bench, ids.incline, ids.plank]);
});

test('changing the version replaces the exercise, but a grip change keeps it', async ({ page }) => {
  const state = await installBackend(page);
  await signIn(page);
  await edit(page);
  const version = async (name: string) => {
    await page.getByRole('button', { name: /bench press/i, expanded: false }).first().click();
    await page.getByRole('button', { name: 'Version and how to' }).click();
    await expect(sheet(page).getByRole('button', { name: 'Current version' })).toBeDisabled();
    await sheet(page).getByRole('button', { name, exact: true }).click();
    await sheet(page).getByRole('button', { name: 'Use this version' }).click();
    await save(page);
  };
  await version('Wide');
  await expect.poll(() => saved(state)[0]).toMatchObject({ id: ids.bench, catalog_key: 'bench-press|width=wide', current_weight: 60 });
  await expect(page.getByText('Workout saved')).toBeVisible();

  await version('Dumbbell');
  await expect.poll(() => saved(state)[0].catalog_key).toContain('equipment=dumbbell');
  expect(saved(state)).toHaveLength(3);
  expect(saved(state)[0].id).not.toBe(ids.bench);
  expect(saved(state)[0].target_sets).toBe(3);
});

test('only my equipment is offered, and that is remembered', async ({ page }) => {
  const state = await installBackend(page);
  await signIn(page);
  await go(page, 'you/settings');
  await page.getByRole('radio', { name: /^Dumbbells at home/ }).click();
  await expect.poll(() => state.tables.usernames[0].preferences.gym).toEqual(['dumbbell', 'bench', 'incline']);
  await go(page, 'plan/exercises');
  await page.getByLabel('Search exercises').fill('leg press');
  await expect(page.getByRole('button', { name: /^Leg press/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Any equipment' }).click();
  await expect(page.getByRole('button', { name: /^Leg press/ }).first()).toBeVisible();
  await page.reload();
  await expect(page.getByText(/exercises for your equipment/)).toBeVisible();
});

test('a carry logs weight, distance and time together', async ({ page }) => {
  const state = await installBackend(page);
  await signIn(page);
  await edit(page);
  await find(page, 'farmer walk', /^Farmer carry/);
  await sheet(page).getByRole('button', { name: 'Add to workout' }).click();
  await save(page);
  await expect.poll(() => saved(state).at(-1)?.catalog_key).toBe('farmer-carry');
  await go(page, 'today');
  await page.getByText('Start workout', { exact: true }).click();
  await page.getByRole('button', { name: /^Farmer carry .*Details/ }).click();
  await set(page, 'Set 1 weight in kg', '32');
  await set(page, 'Set 1 distance in m', '40');
  await set(page, 'Set 1 seconds', '35');
  await page.getByRole('tab', { name: 'How to' }).click();
  await expect(sheet(page).getByText(/What it trains|Muscles/).first()).toBeVisible();
  await sheet(page).getByRole('button', { name: 'Close' }).click();
  await page.getByRole('button', { name: 'Finish', exact: true }).first().click();
  await sheet(page).getByRole('button', { name: 'Finish', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Workout saved' })).toBeVisible();
  const sent = state.calls.filter((call: any) => call.name === 'complete_workout_session').at(-1)!.body.p_exercises.at(-1);
  expect(sent.set_details[0]).toMatchObject({ weight: 32, distance: 40 });
});

test('a server without the catalog still gets a plain exercise', async ({ page }) => {
  const state = await installBackend(page, { schema: 20261226 });
  await signIn(page);
  await edit(page);
  await find(page, 'preacher curl', /^Preacher curl/);
  await sheet(page).getByRole('button', { name: 'Add to workout' }).click();
  await save(page);
  await expect.poll(() => saved(state).at(-1)?.name).toBe('Preacher curl');
  expect(saved(state).at(-1)).not.toHaveProperty('catalog_key');
});
