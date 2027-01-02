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

const start = (page: Page) => page.getByText('Start workout', { exact: true }).click();
/** Finishing with sets left asks first. */
async function finish(page: Page) {
  await page.getByRole('button', { name: 'Finish', exact: true }).first().click();
  const sure = page.getByRole('dialog').getByRole('button', { name: /^Finish/ });
  const saved = page.getByRole('dialog', { name: /Workout saved/ });
  await expect(sure.or(saved).first()).toBeVisible();
  if (await sure.count()) await sure.first().click();
}
const go = (page: Page, path: string) => page.evaluate((to) => { location.hash = '#/' + to; }, path);
const waiting = (page: Page) => page.getByText('Done, waiting to sync');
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
  await page.getByRole('button', { name: /^Barbell bench press/ }).first().click();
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
  await expect(page.locator('.set-bubble--logged')).toHaveCount(3); await expect(page.locator('.set-bubble')).toHaveCount(10);
  await finish(page);
  await expect(page.getByRole('dialog', { name: 'Workout saved' })).toBeVisible();
  const [bench] = last(state, 'complete_workout_session').p_exercises;
  expect(bench).toMatchObject({ id: ids.bench, set_count: 4 });
  expect(bench.set_details[0]).toMatchObject({ weight: 40, type: 'drop' });
  expect(bench.set_details[3]).toMatchObject({ type: 'warmup' });
  expect(bench.set_details[1]).toMatchObject({ weight: 62.5, rir: 2 });
});

test('offline cold start can log a workout and automatically reconnect', async ({ page }) => {
  const state = await installBackend(page);
  await signIn(page);
  await expect(page.getByText('Start workout', { exact: true })).toBeVisible();
  state.offline = true;
  await page.reload();
  await expect(page.locator('.offline-chip')).toBeVisible();
  await start(page);
  await page.getByRole('button', { name: 'Log 8 reps' }).click();
  await finish(page);
  await expect(page.getByRole('dialog').getByText(/Saved on this device/)).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Done', exact: true }).click();
  await expect(waiting(page)).toBeVisible();
  state.offline = false;
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(waiting(page)).toHaveCount(0);
  await expect(page.locator('.offline-chip')).toHaveCount(0);
  expect(state.calls.filter(call => call.name === 'complete_workout_session')).toHaveLength(1);
});

test('a workout finished offline survives a reload and syncs once', async ({ page }) => {
  const state = await installBackend(page);
  await signIn(page);
  await start(page);
  await page.getByRole('button', { name: 'Log 8 reps' }).click();
  await expect(page.locator('.set-bubble--logged')).toHaveCount(1);
  state.offline = true;
  await finish(page);
  await expect(page.getByRole('dialog').getByText(/Saved on this device/)).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Done', exact: true }).click();
  await expect(waiting(page)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Finish', exact: true })).toHaveCount(0);
  await page.reload();
  await expect(waiting(page)).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Push' })).toBeVisible();
  // The note waits a few seconds. Once the server is back the app may also be quicker than the tap.
  await page.getByRole('button', { name: /will sync later/ }).click();
  state.offline = false;
  await page.getByRole('button', { name: /^(Sync now|Try again)$/ }).click();
  await expect(waiting(page)).toHaveCount(0);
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
  await expect(page.locator('.set-bubble--logged').or(waiting(page)).first()).toBeVisible();
});

test('swapping and shortening a session leaves the routine alone', async ({ page }) => {
  const state = await installBackend(page);
  await signIn(page);
  await start(page);
  await page.getByRole('button', { name: /^Barbell bench press/ }).first().click();
  await page.getByRole('tab', { name: 'Swap' }).click(); await page.getByLabel('Search exercises').fill('barbell row');
  await page.getByRole('button', { name: /Barbell row/ }).first().click();
  await expect(page.getByRole('button', { name: /^Barbell row/ }).first()).toBeVisible();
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
  await go(page, 'progress/history');
  await page.getByRole('main').getByRole('button', { name: /^Push/ }).first().click();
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
  await page.getByRole('button', { name: /^Barbell bench press/ }).first().click();
  await expect(page.getByLabel('Set 1 weight in kg', { exact: true })).toBeDisabled();
  await expect(page.getByLabel('Set 1 type', { exact: true })).toHaveCount(0);
  await set(page, 'Set 1 reps', '9');
  await close(page);
  await finish(page);
  await expect(page.getByRole('button', { name: 'See workout' })).toBeVisible();
  const [bench] = last(state, 'complete_workout_session').p_exercises;
  expect(bench.set_details).toBeUndefined();
  expect(last(state, 'complete_workout_session').p_reps[`${ids.bench}-0`]).toBe(9);
});

test('starting immediately after switching workouts opens the selected card', async ({ page }) => {
  await installBackend(page);
  await signIn(page);
  const workouts = page.getByRole('group', { name: 'Workouts', exact: true });
  await workouts.getByRole('button', { name: 'Pull' }).click();
  await start(page);
  await expect(page.getByRole('heading', { name: /^Pull/ })).toBeVisible();
});

test('rest days can be trained and pounds are used throughout', async ({ page }) => {
  await installBackend(page, { restToday: true });
  await signIn(page);
  await go(page, 'you/settings');
  const pounds = page.getByRole('group', { name: 'Weights in the gym' }).getByRole('button', { name: 'Pounds' });
  await pounds.click();
  await expect(pounds).toHaveAttribute('aria-pressed', 'true');
  await go(page, 'today');
  await page.getByText('Train today anyway').click();
  await expect(page.getByRole('group', { name: 'Workouts', exact: true }).getByRole('button', { name: 'Push' })).toHaveAttribute('aria-pressed', 'true');
  await start(page);
  await expect(page.locator('.set-dock')).toContainText(/LB/i);
  await page.getByRole('button', { name: /^Barbell bench press/ }).first().click();
  await expect(page.getByLabel('Set 1 weight in lb', { exact: true })).toHaveValue(/^132/);
});

test('another app\'s history is previewed before it is imported', async ({ page }) => {
  const state = await installBackend(page, { history: false });
  await signIn(page);
  await go(page, 'you/data');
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

test('a running workout opens without waiting for a slow or missing connection, even with an expired token', async ({ page }) => {
  test.setTimeout(150_000);
  const state = await installBackend(page);
  await signIn(page);
  await expect(page.getByText('Start workout', { exact: true })).toBeVisible();

  // The latest routine stays available even before starting.
  const copies = () => page.evaluate(() => Object.keys(localStorage).filter((key) => key.includes('boot-cache')).length);
  await expect.poll(copies).toBe(1);
  await start(page);
  await page.getByRole('button', { name: 'Log 8 reps' }).click();
  await expect(page.locator('.set-bubble--logged')).toHaveCount(1);
  await expect.poll(copies).toBe(1);

  // The server answers, but late. The saved copy opens first and the late answer replaces it.
  state.delay = 6000;
  await page.reload();
  await expect(page.locator('.set-bubble--logged')).toHaveCount(1, { timeout: 5000 });
  // Waiting for an answer is not being offline, so nothing pushes the page down meanwhile.
  await page.waitForTimeout(5000);
  await expect(page.locator('.offline-chip')).toHaveCount(0);
  await expect(page.locator('.set-bubble--logged')).toHaveCount(1);

  // No connection and nothing to renew the token with: still signed in, still able to train.
  state.delay = 0;
  state.offline = true;
  let renewals = 0;
  await page.route('**/auth/v1/token**', (route) => { renewals++; return route.abort('internetdisconnected'); });
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage).filter((name) => name.endsWith('-auth-token'))) localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), expires_at: 1 }));
  });
  await page.reload();
  await expect(page.locator('.set-bubble--logged')).toHaveCount(1);
  await page.getByRole('button', { name: 'Log 8 reps' }).click();
  // Long enough for the auth client to give up and report that nobody is signed in.
  await page.waitForTimeout(35_000);
  expect(renewals).toBeGreaterThan(1);
  await expect(page.locator('.set-bubble--logged')).toHaveCount(2);
});

test('two planned workouts of one day are kept apart', async ({ page }) => {
  const state = await installBackend(page, { schema: 20261231, history: false });
  const now = new Date(), today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  const plan = { user_id: state.tables.exercises[0].user_id, routine_id: null, days: null, cycle_slots: null, on_date: today, main: false, replaces: null, template_id: ids.pull, activity: null, name: null, start_minute: 1439,
    minutes: null, distance_m: null, grace_minutes: null, off: false, note: null, starts_on: null, ends_on: null, created_at: now.toISOString() };
  state.tables.planned_sessions = [{ ...plan, id: '00000000-0000-4000-8000-0000000000aa' }];
  const saved = () => state.tables.workout_history.map((row) => [row.workout_date, row.session_no, row.template_id, row.workout_status]);
  await signIn(page);
  await start(page);
  await page.getByRole('button', { name: 'Log 8 reps' }).click();
  await finish(page);
  await expect(page.getByRole('dialog', { name: 'Workout saved' })).toBeVisible();
  expect(saved()).toEqual([[today, 1, ids.push, 0]]);

  // The second one comes up by itself, survives a reload in the middle and leaves the first alone.
  await page.reload();
  await start(page);
  await expect(page.getByText('Barbell row').first()).toBeVisible();
  await page.getByRole('button', { name: 'Log 8 reps' }).click();
  await expect.poll(saved).toEqual([[today, 1, ids.push, 0], [today, 2, ids.pull, 3]]);
  await page.reload();
  await expect(page.locator('.set-bubble--logged')).toHaveCount(1);
  await finish(page);
  await expect(page.getByRole('dialog', { name: 'Workout saved' })).toBeVisible();
  expect(saved()).toEqual([[today, 1, ids.push, 0], [today, 2, ids.pull, 0]]);
  await page.reload();
  await expect(page.locator('.boot-overlay')).toHaveCount(0);
  await expect(page.getByText('Start workout', { exact: true })).toHaveCount(0);
});

test('background uploads survive HTTP failures and invalid acknowledgements', async ({ page }) => {
  await page.goto('/');
  const result = await page.evaluate(async () => {
    const path = '/src/lib/offline/storage.ts';
    const { transact, deliver } = await import(path);
    const count = () => transact('uploads', 'readonly', (store: IDBObjectStore) => store.count());
    const job = { id: 'a/reading:x', created: 1, url: 'https://example.invalid', body: '{}', key: 'fixture' };
    await transact('uploads', 'readwrite', (store: IDBObjectStore) => store.put(job, job.id));
    const counts = [];
    for (const [body, status] of [['busy', 503], ['<html>', 200], ['false', 200], ['true', 200]] as const) {
      await deliver(async () => new Response(body, { status })).catch(() => {});
      counts.push(await count());
    }
    return counts;
  });
  expect(result).toEqual([1, 1, 1, 0]);
});

test('account restore is previewed and requires confirmation', async ({page})=>{
  const state = await installBackend(page,{schema:20270103,history:false});
  const {sections} = await import('../src/lib/training/archive');
  const backup = { app:'lift-tracker', version:3, units:'kg', exported_at:new Date().toISOString(),
    account:{ username:'alex', preferences:{} }, sections:Object.fromEntries(sections.map(key=>[key,[]])) };
  await page.route('**/rpc/restore_archive', route => route.request().method()==='POST'
    ? route.fulfill({status:200,headers:{'access-control-allow-origin':'*'}, json:true}) : route.fallback());
  await signIn(page);
  await go(page, 'you/data');
  await expect(page.getByRole('button',{name:'Back up account'})).toBeVisible();
  const file = page.locator('input[type=file][accept*=csv]');
  await file.setInputFiles({name:'account.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(backup))});
  await expect(page.getByRole('dialog', { name: 'Restore this backup?' })).toBeVisible();
  expect(state.calls.filter(row=>row.name==='restore_archive')).toHaveLength(0);
  const request = page.waitForRequest(r=>r.url().endsWith('/rpc/restore_archive') && r.method()==='POST');
  await page.getByRole('button',{name:'Restore',exact:true}).click();
  expect((await request).postDataJSON()).toEqual({p_archive:backup});
  await expect(page.getByText('Everything is back.')).toBeVisible();
});

test('imports a mixed session batch with explicit session numbers and unknown durations', async ({ page }) => {
  const state = await installBackend(page, { history: false, schema: 20270104 });
  await signIn(page);
  await go(page, 'you/data');
  const rows = 'Date,Workout Name,Exercise Name,Weight,Reps\n2026-01-05 18:00:00,Evening,Press,60,8\n2026-01-05 06:00:00,Morning,Press,50,7';
  await page.locator('input[type=file][accept*=csv]').setInputFiles({ name:'strong.csv', mimeType:'text/csv', buffer:Buffer.from(rows) });
  await page.getByRole('button', { name:'Import', exact:true }).click();
  await expect.poll(() => state.tables.workout_history.length).toBe(2);
  expect(state.tables.workout_history).toMatchObject([
    {session_no:1, started_minute:360, duration_seconds:null},
    {session_no:2, started_minute:1080, duration_seconds:null}
  ]);
});

test('the exercise shortcut directs the next log to that lift', async ({ page }) => {
  await installBackend(page);
  await signIn(page);
  await start(page);
  const queue = page.getByRole('navigation', { name: 'Exercises in this workout' });
  const incline = queue.getByRole('button', { name: /Incline dumbbell press/ });
  await incline.click();
  await expect(page.locator('.set-dock')).toContainText('Incline dumbbell press');
  await page.getByRole('button', { name: 'Log 10 reps' }).click();
  await expect(incline).toContainText('1 of 3 sets');
  await expect(queue.getByRole('button', { name: /Barbell bench press/ })).toContainText('0 of 3 sets');
});
