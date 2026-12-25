import { test, expect } from '@playwright/test';
import { installBackend, signIn } from './backend.mjs';

/** Over HTTP, through SvelteKit, on the real SQL. */
test('a key made in the app runs scripts, links, the docs and an assistant', async ({ page, request }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.setViewportSize({ width: 412, height: 892 });
  await installBackend(page);
  await signIn(page);
  await page.getByRole('button', { name: 'Account and settings', exact: true }).click();
  const panel = page.getByRole('region', { name: 'API access' });
  const make = async (name: string, write: boolean) => {
    await panel.getByRole('button', { name: 'Create a key' }).click();
    await panel.getByLabel('Name').fill(name);
    if (write) await panel.getByLabel(/^Read and write/).check();
    await panel.getByRole('button', { name: 'Create key' }).click();
    await expect(panel.getByText(`${name} is ready.`)).toBeVisible();
    const key = await panel.locator('.secret code').first().innerText();
    expect(key).toMatch(/^lt_[0-9a-f]{64}$/);
    return key;
  };
  const write = await make('Script', true);
  await expect(panel.getByText('Calendar link')).toHaveCount(0);
  await panel.getByRole('button', { name: 'I saved it' }).click();
  const read = await make('Sheet', false);
  const link = await panel.locator('.secret code').nth(1).innerText();

  const headers = { authorization: 'Bearer ' + write };
  expect((await request.get('/api/v2/today')).status()).toBe(401);
  const logged = await request.post('/api/v2/workouts', { headers, data: { date: 'yesterday', name: 'Push', duration_minutes: 45, exercises: [{ exercise: 'Bench press', sets: '3x8@60' }] } });
  expect(logged.status(), await logged.text()).toBe(201);
  expect((await request.post('/api/v2/sets', { headers: { 'x-api-key': write }, data: { exercise: 'Bench press', sets: '8@135lb' } })).status()).toBe(201);
  expect((await request.post('/api/v2/sets', { headers: { authorization: 'Bearer ' + read }, data: { exercise: 'Bench press', sets: '8@60' } })).status()).toBe(403);
  expect((await request.get('/api/v2/workouts?key=' + write)).status()).toBe(403);

  // A refusal must also mean that nothing happened.
  expect((await request.delete('/api/v2/workouts/yesterday?key=' + write)).status()).toBe(403);
  expect((await request.get('/api/v2/workouts/yesterday', { headers })).status()).toBe(200);
  const ask = (name: string, args: object) => request.post('/api/v2/mcp?key=' + read, { headers: { accept: 'application/json, text/event-stream' }, data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } } }).then((res) => res.text());
  expect(await ask('get_workout', { date: 'latest' })).toContain('Bench press');
  expect(await ask('log_sets', { exercise: 'Bench press', sets: '1@1' })).toContain('can only read');

  const sheet = await request.get(link);
  expect(sheet.headers()['content-type']).toContain('text/csv');
  const [head, ...rows] = (await sheet.text()).trim().split(/\r?\n/);
  expect(head.split(',')).toEqual(expect.arrayContaining(['date', 'exercise', 'reps', 'weight', 'estimated_1rm']));
  expect(rows).toHaveLength(4);
  expect(await (await request.get('/api/v2/calendar.ics?key=' + read)).text()).toContain('SUMMARY:✓ Push');
  // What the Home Assistant recipe reads.
  const summary = (await (await request.get('/api/v2/summary', { headers })).json()).data;
  for (const field of ['streak_weeks', 'today', 'week', 'last_workout', 'next_workout']) expect(summary).toHaveProperty(field);
  const first = await request.get('/api/v2/workouts', { headers });
  expect((await request.get('/api/v2/workouts', { headers: { ...headers, 'if-none-match': first.headers().etag } })).status()).toBe(304);
  const mcp = await request.post('/api/v2/mcp', { headers: { ...headers, accept: 'application/json, text/event-stream' }, data: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'get_workout', arguments: { date: 'latest' } } } });
  expect(await mcp.text()).toContain('Bench press');

  await page.goto('/api');
  await page.getByLabel('API key').fill(read);
  const endpoint = page.locator('details.endpoint').filter({ hasText: 'Workouts with every exercise and set' });
  await endpoint.locator('summary').first().click();
  await endpoint.getByRole('button', { name: 'Run' }).click();
  await expect(endpoint.getByText('Status 200')).toBeVisible();
  await expect(endpoint.locator('.output')).toContainText('Bench press');
  await endpoint.getByText('What comes back').click();
  await expect(endpoint.locator('.returns pre')).toContainText('estimated_1rm');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.goto('/');
  await page.getByRole('button', { name: 'Account and settings', exact: true }).click();
  await panel.getByRole('button', { name: 'Delete Sheet' }).click();
  await panel.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(panel.getByText('Sheet', { exact: true })).toHaveCount(0);
  expect((await request.get(link)).status()).toBe(401);
  expect(errors).toEqual([]);
});
