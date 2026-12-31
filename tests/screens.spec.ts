import { test, expect, type Page } from '@playwright/test';
import { ids, installBackend, signIn } from './backend.mjs';

/** Every page and every editor, the way someone would use them. */
let errors: string[];
test.beforeEach(async ({ page }) => {
  errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 412, height: 892 });
});
test.afterEach(() => expect(errors).toEqual([]));

const WAIST = '00000700-0000-4000-8000-000000000000';
const go = (page: Page, path: string) => page.evaluate((to) => { location.hash = '#/' + to; }, path);
const sheet = (page: Page) => page.locator('dialog[data-sheet]').last();
const last = (state: any, name: string) => state.calls.filter((call: any) => call.name === name).at(-1)?.body;
const type = async (input: ReturnType<Page['getByLabel']>, value: string) => { await input.fill(value); await input.press('Tab'); };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

const PAGES = ['today', 'plan', 'plan/routines', `plan/routine/${ids.routine}`, `plan/workout/${ids.push}`, `plan/adapt/${ids.routine}`, 'plan/analysis', 'plan/new', 'plan/design', 'plan/browse', 'plan/block', 'plan/schedule', 'plan/exercises',
  'progress', 'progress/history', 'progress/lifts', 'progress/lift/bench-press', 'progress/muscles', 'progress/muscles/1', 'progress/body', 'progress/recovery', 'progress/habits', 'progress/metrics', `progress/metric/${WAIST}`, 'progress/charts', 'progress/year/2026', 'progress/targets', 'progress/compare', 'progress/data',
  'you', 'you/account', 'you/goals', 'you/body', 'you/settings', 'you/notifications', 'you/coach', 'you/coach/science', 'you/phone', 'you/sharing', 'you/api', 'you/data', 'you/pauses', 'you/about'];
for (const [name, options] of [['a trained', {}], ['a new', { empty: true }], ['an outdated', { schema: 0 }]] as const) {
  test(`every page opens and fits for ${name} account`, async ({ page }) => {
    await installBackend(page, options);
    await signIn(page);
    if ('empty' in options) await page.getByRole('button', { name: 'Skip setup' }).click();
    const wide: string[] = [], bare: string[] = [];
    for (const width of [360, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      for (const path of PAGES) {
        await go(page, path);
        await expect(page.locator('main h1, main h2').first()).toBeVisible();
        await page.waitForTimeout(60);
        if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) wide.push(`${path} at ${width}`);
        const unnamed = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('main button, main a, main input, main select')].filter((el) => el.checkVisibility() && !el.closest('[aria-hidden=true]') && !(el.getAttribute('aria-label') || el.innerText?.trim() || (el as HTMLInputElement).labels?.length)).map((el) => el.outerHTML.slice(0, 90)));
        bare.push(...unnamed.map((html) => `${path}: ${html}`));
      }
    }
    expect(wide).toEqual([]);
    expect(bare).toEqual([]);
  });
}

test('a routine is built from nothing, put on days and turned into a cycle', async ({ page }) => {
  const state = await installBackend(page, { empty: true });
  await signIn(page);
  await page.getByRole('button', { name: 'Skip setup' }).click();
  await page.getByRole('button', { name: 'Create a routine' }).click();
  await page.getByLabel('Name', { exact: true }).fill('Two days');
  await page.getByRole('button', { name: 'Create routine' }).click();
  await expect(page.getByRole('heading', { name: 'Two days' })).toBeVisible();
  await page.getByRole('button', { name: 'Add a workout' }).click();
  await type(page.getByLabel('Name', { exact: true }), 'Upper');
  await page.getByRole('button', { name: 'Add an exercise' }).click();
  await sheet(page).getByLabel('Search exercises').fill('overhead press');
  await sheet(page).getByRole('button', { name: /overhead press/i }).first().click();
  await page.getByRole('button', { name: 'More: Sets' }).click();
  await type(page.getByLabel('Weight (kg)'), '40');
  await page.getByRole('button', { name: 'Add an exercise' }).click();
  await sheet(page).getByLabel('Search exercises').fill('My odd lift');
  await sheet(page).getByRole('button', { name: /^Create/ }).click();
  // Leaving with changes asks, and staying keeps them.
  await page.getByRole('link', { name: 'Today' }).click();
  await page.getByRole('button', { name: 'Keep editing' }).click();
  await expect(page.getByText('My odd lift').first()).toBeVisible();
  await page.getByRole('link', { name: 'Plan' }).click();
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Plan', exact: true })).toBeVisible();
  expect(last(state, 'save_template_exercises').p_exercises).toMatchObject([{ current_weight: 40, target_sets: 4 }, { name: 'My odd lift' }]);

  await go(page, 'plan/routines');
  await page.getByRole('main').getByRole('link', { name: /Two days/ }).click();
  await page.getByLabel('Tuesday').selectOption({ label: 'Upper' });
  await expect.poll(() => last(state, 'save_routine_schedule')?.p_schedule[2].template_id).toBeTruthy();
  await page.getByRole('button', { name: 'Cycle' }).click();
  await expect.poll(() => last(state, 'save_routine_cycle')?.p_length).toBeGreaterThan(0);
  const length = last(state, 'save_routine_cycle').p_length;
  await page.getByRole('button', { name: 'Add a day' }).click();
  await expect.poll(() => last(state, 'save_routine_cycle').p_length).toBe(length + 1);
});

test('the coach writes a routine during setup', async ({ page }) => {
  const state = await installBackend(page, { empty: true });
  await signIn(page);
  await page.getByRole('radio', { name: 'Get stronger' }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Kilograms' }).click();
  await page.getByRole('button', { name: 'kg and cm' }).click();
  for (let i = 0; i < 2; i++) await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('radio', { name: /^Dumbbells at home/ }).click();
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Male', exact: true }).click();
  await type(page.getByLabel('Height (cm)'), '181');
  await type(page.getByLabel('Weight (kg)'), '82');
  await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Use this routine' }).click();
  await page.getByRole('button', { name: 'Go to today' }).click();
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
  expect(last(state, 'save_profile')).toMatchObject({ p_sex: 'male', p_height_cm: 181 });
  expect(state.tables.profiles[0].training).toMatchObject({ goal: 'strength' });
  expect(state.tables.routines).toHaveLength(1);
  await expect.poll(() => state.tables.usernames[0].preferences.gym).toEqual(['dumbbell', 'bench', 'incline']);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
  await expect(page.getByText('Start workout').or(page.getByRole('heading', { name: /rest day/i })).first()).toBeVisible();
});

test('a check-in, a weigh-in, steps and a metric are saved from Today', async ({ page }) => {
  const state = await installBackend(page);
  await signIn(page);
  const tile = (name: RegExp) => page.getByRole('main').getByRole('button', { name }).first();
  await tile(/^Check-in/).click();
  await sheet(page).getByRole('group', { name: 'Energy' }).getByRole('button').nth(3).click();
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(sheet(page)).toHaveCount(0);
  expect(last(state, 'save_check_in').p_entry).toMatchObject({ day: today(), energy: 4 });
  await tile(/^Weight/).click();
  const typed = sheet(page).getByRole('button', { name: 'Type it in' });
  if (await typed.count()) await typed.click();
  await sheet(page).getByLabel(/^Weight \(kg\)/).fill('79.6');
  await sheet(page).getByRole('button', { name: /^Save/ }).click();
  await expect.poll(() => state.tables.body_readings.some((row: any) => row.weight_kg === 79.6)).toBe(true);
  await tile(/^Steps/).click();
  await type(sheet(page).getByRole('textbox', { name: /^Steps/ }), '9100');
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => state.tables.activity_days.find((row: any) => row.day === today())?.steps).toBe(9100);
  await tile(/^Waist/).click();
  await type(sheet(page).getByRole('textbox', { name: /^Value/ }), '83.5');
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => state.tables.stat_logs.find((row: any) => row.log_date === today())?.value).toBe(83.5);
});

test('goals save by themselves and a metric is made', async ({ page }) => {
  const state = await installBackend(page);
  await signIn(page);
  await go(page, 'you/goals');
  await page.getByRole('radio', { name: 'Get stronger' }).click();
  // Leaving straight away must not lose it.
  await go(page, 'progress/metrics');
  await expect.poll(() => state.tables.profiles[0].training.goal).toBe('strength');
  await page.getByRole('button', { name: /^(New|Add)/ }).or(page.getByRole('link', { name: /^(New|Add)/ })).first().click();
  await page.getByLabel('Name', { exact: true }).fill('Resting pulse');
  await page.getByRole('button', { name: /^(Save|Create|Add metric)/ }).first().click();
  await expect.poll(() => state.tables.tracked_stats.map((row: any) => row.name.toLowerCase())).toEqual(['waist', 'resting pulse']);
});

test('one more session is planned for a day and taken off again', async ({ page }) => {
  const state = await installBackend(page, { restToday: true });
  await signIn(page);
  await page.getByRole('button', { name: 'Add a session' }).click();
  await sheet(page).getByLabel('Start time').fill('19:30');
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(() => state.tables.planned_sessions.length).toBe(1);
  expect(state.tables.planned_sessions[0]).toMatchObject({ on_date: today(), start_minute: 1170 });
  await expect(page.getByText(/7:30/).first()).toBeVisible();
});

test('old days are a tap away and can be filled in', async ({ page }) => {
  const state = await installBackend(page, { history: false });
  await signIn(page);
  await page.getByRole('button', { name: 'Open calendar' }).click();
  await sheet(page).getByLabel('Year').selectOption('2025');
  await sheet(page).getByLabel('Month', { exact: true }).selectOption({ label: 'March' });
  await sheet(page).getByRole('button', { name: /March 14/ }).click();
  await page.getByRole('button', { name: 'Add a workout', exact: true }).click();
  await expect(sheet(page)).toBeVisible();
  await sheet(page).getByRole('button', { name: /exercise/i }).first().click();
  await sheet(page).getByLabel('Search exercises').fill('barbell row');
  await sheet(page).getByRole('button', { name: /^Barbell row/ }).first().click();
  await type(sheet(page).getByLabel(/row set 1 reps/i), '8');
  await sheet(page).getByRole('button', { name: 'Add workout' }).click();
  await expect.poll(() => state.tables.workout_history.map((row: any) => row.workout_date)).toEqual(['2025-03-14']);
});

test('signing out asks first and dark mode is black', async ({ page }) => {
  await installBackend(page);
  await page.emulateMedia({ colorScheme: 'dark' });
  await signIn(page);
  await expect(page.locator('html')).toHaveCSS('background-color', 'rgb(0, 0, 0)');
  await go(page, 'you');
  await page.getByRole('button', { name: 'Sign out' }).click();
  await sheet(page).getByRole('button', { name: 'Stay' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await sheet(page).getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back' }).or(page.getByRole('heading', { name: 'Create an account' }))).toBeVisible();
});

test('a deleted account signs out on reconnect, while an outage keeps it signed in', async ({ page }) => {
  await installBackend(page);
  await signIn(page);
  await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible();
  const authUser = '**/auth/v1/user';
  await page.route(authUser, (route) => route.abort('internetdisconnected'));
  const outage = page.waitForEvent('requestfailed', { predicate: request => request.url().endsWith('/auth/v1/user') });
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await outage;
  await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible();
  await page.unroute(authUser);
  await page.route(authUser, (route) => route.fulfill({ status: 403, json: { error_code: 'session_not_found' } }));
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page.getByLabel('Username', { exact: true })).toBeVisible();
  await expect(page.getByText('Your session ended. Sign in or create a new account.')).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage).some(key => key.endsWith('-auth-token')))).toBe(false);
  await page.reload();
  await expect(page.getByLabel('Username', { exact: true })).toBeVisible();
});

test('a long workout title fits in the workout header on a compact phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 658 });
  const state = await installBackend(page);
  const name = 'Upper body strength and conditioning';
  state.tables.templates[0].name = name;
  await signIn(page);
  const card = page.getByRole('article', { name });
  const title = card.getByRole('heading', { name });
  await expect(title).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => true));
  const area = await card.locator('.hero').boundingBox();
  const label = await title.boundingBox();
  expect(label!.x).toBeGreaterThanOrEqual(area!.x);
  expect(label!.x + label!.width).toBeLessThanOrEqual(area!.x + area!.width);
});

test('weekly strip opens the selected day and has a list alternative', async ({page}) => {
  await installBackend(page);
  await signIn(page);
  await go(page,'plan');
  const dial = page.getByRole('group',{name:'Next seven days'});
  await dial.getByRole('button').nth(1).click();
  await expect(dial.getByRole('button').nth(1)).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'List',exact:true}).click();
  await expect(page.locator('.agenda')).toHaveCount(7);
  await page.getByRole('button',{name:'Week',exact:true}).click();
  await dial.getByRole('button').nth(1).click();
  await dial.getByRole('button',{name:/Open day/}).click();
  await expect(page.getByRole('heading',{name:'Tomorrow',exact:true})).toBeVisible();
});

test('training chart can be scrubbed by week and switched between metrics', async ({page}) => {
  await installBackend(page);
  await signIn(page);
  await go(page,'progress');
  const slider = page.getByRole('slider',{name:'Training week'});
  await slider.press('ArrowLeft');
  await expect(slider).toHaveValue('10');
  await page.getByRole('group',{name:'Training measure'}).getByText('Sets').click();
  await expect(slider).toHaveAttribute('aria-valuetext', /set/);
});

test('mobile history keeps the search when switching to the calendar and back', async ({ page }) => {
  await installBackend(page);
  await signIn(page);
  await go(page, 'progress');
  await page.getByRole('link', { name: 'History', exact: true }).first().click();
  const search = page.getByRole('searchbox', { name: 'Search workouts' });
  await search.fill('Push');
  const views = page.getByRole('group', { name: 'History view' });
  await views.getByRole('button', { name: 'Calendar' }).click();
  await expect(page.getByRole('button', { name: 'Previous month' })).toBeVisible();
  await expect(search).toBeHidden();
  await views.getByRole('button', { name: 'Workouts' }).click();
  await expect(search).toHaveValue('Push');
  await page.setViewportSize({ width: 1280, height: 840 });
  await expect(page.getByRole('button', { name: 'Previous month' })).toBeVisible();
  await expect(search).toBeVisible();
});

test('the mobile progress menu opens detailed charts', async ({ page }) => {
  await installBackend(page);
  await signIn(page);
  await go(page, 'progress');
  await page.getByRole('navigation', { name: 'Progress pages' }).getByRole('button', { name: 'More' }).click();
  await page.getByRole('dialog').getByRole('link', { name: 'Charts', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'All charts', exact: true })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});
