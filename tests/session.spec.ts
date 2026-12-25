import { test, expect, type Page } from '@playwright/test';
import { ids, installBackend, signIn } from './backend.mjs';

const phone = { width: 412, height: 892 };
let errors: string[];

test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize(phone);
});
test.afterEach(() => expect(errors).toEqual([]));

const start = (page: Page) => page.getByText('START WORKOUT', { exact: true }).click();
const finish = (page: Page) => page.getByText('FINISH WORKOUT', { exact: true }).click();
const close = (page: Page) => page.locator('dialog[data-sheet]').getByRole('button', { name: 'Close' }).click();
const set = async (page: Page, label: string, value: string) => {
  const input = page.getByLabel(label, { exact: true });
  await input.fill(value);
  await input.press('Tab');
};
const last = (state: { calls: { name: string; body: any }[] }, name: string) => state.calls.filter((call) => call.name === name).at(-1)?.body;

test('per-set loads, set types, an extra set and notes reach the saved workout', async ({ page }) => {
  const state = await installBackend(page);
  await signIn(page);
  await start(page);
  await page.getByRole('button', { name: 'Barbell bench press', exact: true }).click();
  await set(page, 'Set 1 weight in kg', '40');
  await set(page, 'Set 1 reps', '10');
  await page.getByLabel('Set 1 type', { exact: true }).selectOption('drop');
  await set(page, 'Set 2 weight in kg', '62,5');
  await set(page, 'Set 2 reps', '8');
  await page.getByLabel('Set 2 reps left in reserve', { exact: true }).selectOption('2');
  await page.getByRole('button', { name: 'Add a set' }).click();
  // Only sets beyond the plan can be warm-ups.
  await page.getByLabel('Set 4 type', { exact: true }).selectOption('warmup');
  await set(page, 'Set 4 reps', '6');
  await close(page);

  // A reload mid-session must bring everything back.
  await page.reload();
  await expect(page.locator('.set-bubble--logged')).toHaveCount(2); await expect(page.getByText('1 extra set')).toBeVisible();
  await finish(page);
  await expect(page.getByRole('dialog', { name: 'Workout saved' })).toBeVisible();
  const [bench] = last(state, 'complete_workout_session').p_exercises;
  expect(bench).toMatchObject({ id: ids.bench, set_count: 4 });
  expect(bench.set_details[0]).toMatchObject({ weight: 40, type: 'drop' });
  expect(bench.set_details[3]).toMatchObject({ type: 'warmup' });
  expect(bench.set_details[1]).toMatchObject({ weight: 62.5, rir: 2 });
});

test('a workout finished offline survives a reload and syncs once', async ({ page }) => {
  const state = await installBackend(page);
  await signIn(page);
  await start(page);
  await page.getByRole('button', { name: 'Log 8 reps' }).click();
  await expect(page.locator('.set-bubble--logged')).toHaveCount(1);
  state.offline = true;
  await finish(page);
  await expect(page.locator('.waiting-finish')).toContainText('Saved on this device');
  await expect(page.getByText('FINISH WORKOUT', { exact: true })).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.waiting-finish')).toContainText('Push');
  state.offline = false;
  await page.getByRole('button', { name: 'Sync now' }).click();
  await expect(page.locator('.waiting-finish')).toHaveCount(0);
  expect(state.calls.filter((call) => call.name === 'complete_workout_session')).toHaveLength(1);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((key) => key.includes(':finished:')).map((key) => localStorage.getItem(key)).join(''))).not.toContain('Push');
});

test('a finish the server refuses is kept until the lifter decides', async ({ page }) => {
  await installBackend(page);
  await page.route('**/rpc/complete_workout_session', (route) => route.request().method() === 'POST'
    ? route.fulfill({ status: 400, headers: { 'access-control-allow-origin': '*' }, json: { code: '22023', message: 'Invalid exercise data' } }) : route.fallback());
  await signIn(page);
  await start(page);
  await page.getByRole('button', { name: 'Log 8 reps' }).click();
  await finish(page);
  await expect(page.getByText(/Invalid exercise data/).first()).toBeVisible();
  // The live session is back with its set.
  await expect(page.locator('.set-bubble--logged').or(page.locator('.waiting-finish')).first()).toBeVisible();
});

test('swapping and shortening a session leaves the routine alone', async ({ page }) => {
  const state = await installBackend(page);
  await signIn(page);
  await start(page);
  await page.getByRole('button', { name: 'Barbell bench press', exact: true }).click();
  await page.getByRole('tab', { name: 'Swap' }).click(); await page.getByLabel('Search exercises').fill('barbell row');
  await page.getByRole('button', { name: /Barbell row/ }).first().click();
  await expect(page.getByRole('button', { name: 'Barbell row', exact: true })).toBeVisible();
  if (await page.locator('dialog[data-sheet]').count()) await close(page);
  await page.getByRole('button', { name: 'Adjust this session' }).click();
  await page.getByRole('dialog', { name: 'Adjust this session' }).getByRole('button', { name: /^\d+ min$/ }).first().click();
  await close(page);
  await page.getByRole('button', { name: /^Log \d+ reps$/ }).click();
  await finish(page);
  await expect(page.getByRole('dialog', { name: 'Workout saved' })).toBeVisible();
  const sent = last(state, 'complete_workout_session').p_exercises;
  expect(sent.map((item: any) => item.id)).toContain(ids.row);
  expect(sent.map((item: any) => item.id)).not.toContain(ids.bench);
  expect(state.calls.some((call) => call.name === 'save_template_exercises')).toBe(false);
});

test('a saved workout can be corrected', async ({ page }) => {
  const state = await installBackend(page);
  await signIn(page);
  await page.getByText('STATS', { exact: true }).first().click();
  await page.getByRole('tab', { name: 'History' }).click();
  await page.locator('.history-card__head').first().click();
  await page.getByRole('button', { name: /summary|edit/i }).first().click();
  await page.getByRole('button', { name: 'Edit sets' }).click();
  await set(page, 'Barbell bench press set 1 weight', '70');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('button', { name: 'Edit sets' })).toBeVisible();
  expect(last(state, 'amend_workout_log').p_exercises[ids.bench].sets[0]).toMatchObject({ weight: 70 });
});

test('an older server hides what it cannot store', async ({ page }) => {
  const state = await installBackend(page, { schema: 0 });
  await signIn(page);
  await start(page);
  await page.getByRole('button', { name: 'Barbell bench press', exact: true }).click();
  await expect(page.getByLabel('Set 1 weight in kg', { exact: true })).toBeDisabled();
  await expect(page.getByLabel('Set 1 type', { exact: true })).toHaveCount(0);
  await set(page, 'Set 1 reps', '9');
  await close(page);
  await finish(page);
  await expect(page.locator('.set-bubble--logged')).toHaveCount(1);
  const [bench] = last(state, 'complete_workout_session').p_exercises;
  expect(bench.set_details).toBeUndefined();
  expect(last(state, 'complete_workout_session').p_reps[`${ids.bench}-0`]).toBe(9);
});

test('rest days can be trained and pounds are used throughout', async ({ page }) => {
  await installBackend(page, { restToday: true });
  await signIn(page);
  await page.getByRole('button', { name: 'Account and settings', exact: true }).click();
  const pounds = page.getByRole('radiogroup', { name: 'Lifting weight units' }).getByRole('radio', { name: 'LB' });
  await pounds.click();
  await expect(pounds).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: 'Close', exact: true }).first().click();
  await page.getByText('Train today anyway').click();
  await page.locator('dialog[data-sheet]').getByRole('button', { name: /Push/ }).click();
  await start(page);
  await expect(page.locator('.set-dock')).toContainText(/LB/i);
  await page.getByRole('button', { name: 'Barbell bench press', exact: true }).click();
  await expect(page.getByLabel('Set 1 weight in lb', { exact: true })).toHaveValue(/^132/);
});

test('another app\'s history is previewed before it is imported', async ({ page }) => {
  const state = await installBackend(page, { history: false });
  await signIn(page);
  await page.getByRole('button', { name: 'Account and settings', exact: true }).click();
  await page.locator('input[type=file][accept*=csv]').setInputFiles({ name: 'strong.csv', mimeType: 'text/csv', buffer: Buffer.from(
    'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE\n' +
    '2026-01-05 18:00:00,"Push",45m,"Bench Press (Barbell)",1,60,8,0,0,"","",\n2026-01-05 18:00:00,"Push",45m,"Bench Press (Barbell)",2,60,7,0,0,"","",\n') });
  const run = page.getByRole('button', { name: 'Import', exact: true });
  await expect(run).toBeVisible();
  expect(state.tables.workout_history).toHaveLength(0);
  await run.click();
  await expect(page.getByText('1 workout added from Strong.')).toBeVisible();
  expect(state.tables.workout_history).toMatchObject([{ workout_date: '2026-01-05' }]);
});

test('a slow or missing connection opens on saved data, even with an expired token', async ({ page }) => {
  test.setTimeout(150_000);
  const state = await installBackend(page);
  await signIn(page);
  await expect(page.getByText('START WORKOUT', { exact: true })).toBeVisible();

  // The server answers, but late. The saved copy opens first and the late answer replaces it.
  state.delay = 6000;
  state.tables.templates[0].name = 'Push B';
  await page.reload();
  await expect(page.getByText('START WORKOUT', { exact: true })).toBeVisible({ timeout: 5000 });
  await expect(page.locator('.offline-chip')).toBeVisible();
  await expect(page.getByText('Push B').first()).toBeVisible();
  await expect(page.locator('.offline-chip')).toHaveCount(0);

  // No connection and nothing to renew the token with: still signed in, still able to train.
  state.delay = 0;
  state.offline = true;
  let renewals = 0;
  await page.route('**/auth/v1/token**', (route) => { renewals++; return route.abort('internetdisconnected'); });
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage).filter((name) => name.endsWith('-auth-token'))) localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), expires_at: 1 }));
  });
  await page.reload();
  await start(page);
  await page.getByRole('button', { name: 'Log 8 reps' }).click();
  // Long enough for the auth client to give up and report that nobody is signed in.
  await page.waitForTimeout(35_000);
  expect(renewals).toBeGreaterThan(1);
  await expect(page.locator('.set-bubble--logged')).toHaveCount(1);
});
