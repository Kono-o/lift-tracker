import { test, expect, type Page } from '@playwright/test';
import { ids, installBackend, signIn } from './backend.mjs';

let errors: string[];
test.beforeEach(async ({ page }) => { errors = []; page.on('pageerror', (error) => errors.push(error.message)); await page.setViewportSize({ width: 412, height: 892 }); });
test.afterEach(() => expect(errors).toEqual([]));
const SHOTS = process.env.SHOTS;
const shot = async (page: Page, name: string) => { if (SHOTS) { await page.waitForTimeout(500); await page.screenshot({ path: `${SHOTS}/${name}.png` }); } };
const start = (page: Page) => page.getByText('Start workout', { exact: true }).click();
const go = (page: Page, path: string) => page.evaluate((to) => { location.hash = '#/' + to; }, path);
const last = (state: { calls: { name: string; body: any }[] }, name: string) => state.calls.filter((call) => call.name === name).at(-1)?.body;
const day = (offset: number) => { const d = new Date(); d.setDate(d.getDate() + offset); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
async function finish(page: Page) {
  await page.getByRole('button', { name: 'Finish', exact: true }).first().click();
  const sure = page.getByRole('dialog').getByRole('button', { name: /^Finish/ }), saved = page.getByRole('dialog', { name: /Workout saved/ });
  await expect(sure.or(saved).first()).toBeVisible();
  if (await sure.count()) await sure.first().click();
  await expect(saved).toBeVisible();
}

test('a backup takes the sets that are left, and is one tap the next time', async ({ page }) => {
  const state = await installBackend(page);
  await signIn(page);
  await start(page);
  const bench = page.locator(`#exercise-${ids.bench}`);
  await bench.getByRole('button', { name: /set 1, log/ }).click();
  await shot(page, 'session');
  await bench.getByRole('button', { name: /^Taken\?/ }).click();
  await shot(page, 'taken');
  await page.getByPlaceholder('Search exercises').fill('dumbbell bench press');
  await page.getByRole('dialog').getByRole('button', { name: /^Dumbbell bench press/ }).first().click();
  // One set stays with the bench, two go to the dumbbells.
  await expect(bench.locator('.set-bubble')).toHaveCount(1);
  const other = page.locator('.lift').nth(1);
  await expect(other).toContainText('Dumbbell bench press');
  await expect(other.locator('.set-bubble')).toHaveCount(2);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  await expect(bench.locator('.set-bubble')).toHaveCount(3);
  await expect(page.locator('.lift')).toHaveCount(3);
  await shot(page, 'backup-set');
  await bench.getByRole('button', { name: /^Taken\?.*Dumbbell bench press/i }).click();
  await expect(page.locator('.lift')).toHaveCount(4);
  // It survives a reload in its place.
  await page.reload();
  await expect(page.locator('.lift').nth(1).locator('.set-bubble')).toHaveCount(2);
  await page.locator('.lift').nth(1).getByRole('button', { name: /set 1, log/ }).click();
  await finish(page);
  const done = last(state, 'complete_workout_session').p_exercises;
  expect(done[0]).toMatchObject({ id: ids.bench });
  expect(done[0].set_count ?? done[0].target_sets).toBe(1);
  expect(done[1].name).toMatch(/dumbbell bench press/i);
});

test('loads follow the gym, and somewhere else they are free again', async ({ page }) => {
  await installBackend(page);
  await signIn(page);
  await go(page, 'you/gyms');
  await page.getByRole('button', { name: 'Add your gym' }).click();
  await page.getByLabel('Weight of one (kg)').fill('10-50/5');
  await page.getByLabel('Weight of one (kg)').press('Tab');
  // No 1.25 plates, so the bar goes up by five.
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Fewer pairs of 1.25 kg' }).click();
  await shot(page, 'gym');
  await go(page, 'today');
  await start(page);
  const weight = (id: string) => page.locator(`#exercise-${id}`).getByLabel('Working weight in kg', { exact: true });
  await expect(weight(ids.bench)).toHaveValue('60');
  await expect(page.locator(`#exercise-${ids.bench} .side`)).toHaveText('20 a side');
  await page.locator(`#exercise-${ids.bench}`).getByRole('button', { name: 'More: Working weight' }).click();
  await expect(weight(ids.bench)).toHaveValue('65');
  await expect(weight(ids.incline)).toHaveValue('20');
  await page.getByRole('button', { name: 'Workout menu' }).click();
  await page.getByRole('button', { name: /^Gym/ }).click();
  await shot(page, 'gym-pick');
  await page.getByRole('radio', { name: /Somewhere else/ }).click();
  await expect(weight(ids.incline)).toHaveValue('22.5');
});

test('a cycle that waits keeps the missed workout next', async ({ page }) => {
  const state = await installBackend(page, { history: false }), anchor = day(-2);
  Object.assign(state.tables.routines[0], { schedule_mode: 'cycle', cycle_length: 3, cycle_anchor_date: anchor, cycle_slots: [ids.push, ids.pull, null] });
  state.tables.user_state = [{ user_id: ids.user, key: 'kit', value: { at: Date.now(), places: [], place: null, backups: {}, waiting: { [ids.routine]: { anchor, from: anchor, sent: anchor, moved: anchor } } } }];
  await signIn(page);
  // Push was due two days ago. Without waiting, today would be the rest day.
  await expect(page.getByText('Start workout', { exact: true })).toBeVisible();
  await expect.poll(() => last(state, 'save_routine_cycle')?.p_anchor_date).toBe(day(0));
  await go(page, `plan/routine/${ids.routine}`);
  await expect(page.getByRole('button', { name: 'Wait for me' })).toHaveAttribute('aria-pressed', 'true');
  await shot(page, 'cycle');
  await page.getByRole('button', { name: 'Move on' }).click();
  await expect.poll(() => state.tables.user_state.find((row) => row.key === 'kit')?.value.waiting).toEqual({});
});

test('the screen flashes when a rest is over', async ({ page }) => {
  const state = await installBackend(page);
  state.tables.usernames[0].preferences = { auto_rest_timer: true, rest_flash: true };
  Object.assign(state.tables.exercises[0], { rest_minutes: 0, rest_seconds: 2 });
  await signIn(page);
  await start(page);
  await page.locator(`#exercise-${ids.bench}`).getByRole('button', { name: /set 1, log/ }).click();
  await expect(page.locator('.flash')).toBeAttached();
  await expect(page.locator('.flash')).toHaveCount(0);
});

test('the demo runs without an account and leaves nothing behind', async ({ page }) => {
  const outside: string[] = [];
  page.on('request', (request) => { if (new URL(request.url()).port === '5199') outside.push(request.url()); });
  await page.goto('/');
  await page.getByRole('link', { name: 'Try it without an account' }).click();
  await expect(page.getByText('Demo. Nothing is saved.')).toBeVisible();
  outside.length = 0;
  await shot(page, 'demo');
  await start(page);
  await shot(page, 'demo-session');
  const bench = page.locator('.lift').first();
  for (let i = 1; i <= 3; i++) await bench.getByRole('button', { name: new RegExp(`set ${i}, log`) }).click();
  await finish(page);
  await shot(page, 'demo-done');
  await page.locator('dialog[data-sheet]').getByRole('button', { name: 'Close' }).click();
  for (const path of ['plan', 'plan/routines', 'progress', 'progress/lifts', 'progress/body', 'you/gyms', 'you/settings']) { await go(page, path); await expect(page.locator('main h1').first()).toBeVisible(); }
  await shot(page, 'settings');
  expect(outside).toEqual([]);
  await page.getByRole('link', { name: /Create an account/ }).click();
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => /demo|00de30/.test(key)))).toEqual([]);
});

test('a machine keeps its own stack', async ({ page }) => {
  await page.goto('/demo');
  await start(page);
  const pushdown = page.locator('.lift').nth(3);
  await page.getByRole('button', { name: 'Go to Triceps pushdown' }).click();
  await pushdown.getByRole('button', { name: /^Triceps pushdown/ }).first().click();
  await page.getByRole('tab', { name: 'Loading' }).click();
  const stack = page.getByLabel('Weights on its stack (kg)');
  await stack.fill('nonsense'); await stack.press('Tab');
  await expect(page.getByText('Write the weights like')).toBeVisible();
  await stack.fill('7-98/7'); await stack.press('Tab');
  await shot(page, 'stack');
  await page.locator('dialog[data-sheet]').getByRole('button', { name: 'Close' }).click();
  const weight = pushdown.getByLabel('Working weight in kg', { exact: true });
  await expect(weight).toHaveValue('28');
  await pushdown.getByRole('button', { name: 'More: Working weight' }).click();
  await expect(weight).toHaveValue('35');
});
