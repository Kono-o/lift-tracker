import { test, expect, type Page } from '@playwright/test';

async function signIn(page: Page) {
  page.on('pageerror', e=>console.error(e.message));
  await page.goto('/');
  await expect(page.locator('input[type=email]')).toHaveCount(0);
  await page.locator('.auth-mode-switch').last().click();
  await page.getByLabel('Username', { exact:true }).fill('alex');
  await page.locator('input[autocomplete=current-password]').fill('training');
  await page.locator('form button[type=submit]').click();
  await expect(page.locator('.boot-overlay')).toHaveCount(0);
  await expect(page.getByText('START WORKOUT',{exact:true}).or(page.getByText('Next seven days'))).toBeVisible();
}

test('phone session, large set count, interrupted save and local recovery',async ({ browser })=>{
  const page = await browser.newPage({viewport:{width:412,height:915},hasTouch:true,isMobile:true});
  const errors:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  await signIn(page);
  await page.getByText('START WORKOUT',{exact:true}).tap();
  const first=page.locator('.set-bubble button').first();
  await expect(first).toBeEnabled();
  for(const width of [320,360,412,448]) {
    await page.setViewportSize({width,height:820});
    const boxes=await page.locator('.set-bubble').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().toJSON()));
    expect(boxes.length).toBe(12);
    expect(boxes.every(b=>b.width>=43 && b.height>=44 && b.right<=width)).toBeTruthy();
  }
  const weight=page.getByLabel(/Working weight/);
  await weight.fill('42,5');
  await weight.press('Enter');
  await expect(page.locator('.set-dock')).toContainText('42.5 KG');
  await first.focus();
  await page.keyboard.down('Space');
  await expect(first).toContainText('8');
  await page.keyboard.up('Space');
  await page.reload();
  await expect(first).toContainText('8');
  await expect(page.locator('.set-dock')).toContainText('42.5 KG');
  await page.getByRole('button',{name:'Log 8 reps'}).dblclick();
  await expect(page.locator('.set-bubble--logged')).toHaveCount(2);
  await expect(page.getByRole("progressbar",{name:"Sets completed"})).toHaveAttribute("aria-valuenow","2");
  await page.route('**/rpc/complete_workout_session',route=>route.abort());
  await page.getByText('FINISH WORKOUT',{exact:true}).click();
  await expect(first).toBeEnabled();
  await expect(first).toContainText('8');
  expect(errors).toEqual([]);
  await page.close();
});

test('wide workspace navigation',async ({page})=>{
  await page.setViewportSize({width:1366,height:900});
  await signIn(page);
  await expect(page.getByText('Next seven days')).toBeVisible();
  const current = page.locator('aside nav [aria-current=page]');
  await expect(current).toHaveText('Overview');
  await page.screenshot({path:test.info().outputPath('dashboard.png'), animations:'disabled'});
  await page.getByRole('button',{name:'History',exact:true}).click();
  await expect(current).toHaveText('History');
  await expect(page.locator('.history-state')).toBeVisible();
  await page.locator('aside nav').getByText('Schedule').click();
  await expect(page.locator('.app-view-shell').last()).toContainText(/WEEKLY|Weekly/);
  const modes=page.getByRole('group',{name:'Routine schedule mode'});
  await modes.getByText('CYCLE',{exact:true}).click();
  await page.getByLabel('Add cycle day').click();
  await expect(page.getByLabel('Cycle day 8')).toBeVisible();
  await modes.getByText('WEEKLY',{exact:true}).click();
  await expect(modes.getByText('WEEKLY',{exact:true})).toHaveAttribute('aria-pressed','true');
});

test('public profile metadata, real PNG, private data boundaries and paging',async ({request})=>{
  const profile=await request.get('/u/alex');
  expect(await profile.text()).toContain('property="og:image"');
  expect((await request.get('/u/unknown')).status()).toBe(404);
  const image=await request.get('/u/alex/card.png');
  const png = await image.body();
  expect(png.subarray(1,4).toString()).toBe('PNG');
  expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1200, 630]);
  await test.info().attach('share-card', {body:png, contentType:'image/png'});
  expect((await request.get('/api/v1/workouts')).status()).toBe(401);
  const headers={Authorization:'Bearer test-session'};
  expect((await request.get('/api/v1/workouts?limit=101',{headers})).status()).toBe(400);
  const res=await request.get('/api/v1/workouts?limit=1',{headers});
  expect(res.headers()['cache-control']).toContain('no-store');
  expect(await res.json()).toEqual({data:[{workout_date:'2026-12-10'}],nextOffset:1});
});

test('compact signup, starter program and timed set', async ({browser}) => {
  const page = await browser.newPage({ viewport:{width:360,height:640}, isMobile:true,hasTouch:true,reducedMotion:'reduce' });
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  const uid='11111111-1111-4111-8111-111111111111';
  const rid='aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa';
  const user={id:uid,email:'lt_alex@example.com',user_metadata:{username:'alex'},identities:[{provider:'email'}]};
  const tables: Record<string,any[]>={usernames:[{user_id:uid,username:'alex',preferences:{auto_rest_timer:false}}]};
  await page.route('**/auth/v1/signup*',async route=>{
    expect(route.request().postDataJSON().email).toBe('lt_alex@example.com');
    await route.fulfill({json:{user,access_token:'test-session',refresh_token:'test-refresh',expires_in:3600,token_type:'bearer'}});
  });
  await page.route('**/rest/v1/**',async route=>{
    const req=route.request();
    const key=new URL(req.url()).pathname.split('/').pop()!;
    if(key==='is_username_available') return route.fulfill({json:true});
    if(req.method()==='POST') {
      const body=req.postDataJSON();
      if(key==='set_active_routine') {
        tables.usernames[0].active_routine_id=rid;
        tables.schedule=tables.routine_schedules;
      } else if(key==='routines') {
        tables.routines=[{...body,id:rid}];
        return route.fulfill({json:tables.routines[0]});
      } else if(Array.isArray(body)) tables[key]=body;
      return route.fulfill({json:[]});
    }
    const rows=tables[key]??[];
    return route.fulfill({json:req.headers().accept?.includes('object') ? rows[0]??null : rows});
  });
  await page.goto('/');
  await page.getByLabel('Username',{exact:true}).fill('Alex');
  await page.getByLabel('Password',{exact:true}).fill('training');
  await page.getByLabel('Confirm password',{exact:true}).fill('training');
  await page.locator('form button[type=submit]').tap();
  await expect(page.getByText('Start your first week')).toBeVisible();
  await page.getByText('Use this routine').tap();
  await expect(page.getByText('START WORKOUT',{exact:true})).toBeVisible();
  expect(tables.schedule.filter(row=>row.template_id)).toHaveLength(3);
  expect(tables.exercises).toHaveLength(4);
  await page.getByText('START WORKOUT',{exact:true}).tap();
  await expect(page.locator('.set-dock')).toBeVisible();
  await page.screenshot({path:test.info().outputPath('workout.png'), animations:'disabled'});
  await page.getByRole('button',{name:/Start plank, set 1/i}).tap();
  await expect(page.getByRole('button',{name:'Save time'})).toBeVisible();
  await page.getByRole('button',{name:'Pause timer'}).tap();
  await page.getByRole('button',{name:'Resume timer'}).tap();
  await expect(page.locator('.set-dock strong')).toHaveText(/0:0[1-9]/);
  await page.getByRole('button',{name:'Save time'}).tap();
  await expect(page.locator('.set-bubble--logged')).toHaveCount(1);
  expect(errors).toEqual([]);
  await page.close();
});

test('paper controls, appearance switch, mobile progress and exercise editor', async ({browser}) => {
  const page = await browser.newPage({
    viewport: {width: 360, height: 740}, hasTouch: true, isMobile: true, reducedMotion: 'reduce'
  });
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/');
  const toggle = page.getByRole('group', {name: 'Authentication mode'});
  await expect(toggle).toBeVisible();
  const controls = page.locator('.auth-screen [role=group], .auth-screen input, .auth-screen button[type=submit]');
  expect(await controls.evaluateAll(nodes => nodes.map(n => getComputedStyle(n).borderRadius))).toEqual(Array(5).fill('10px'));
  await signIn(page);
  await expect(page.locator('html')).toHaveClass(/paper-theme/);
  await expect(page.locator('.session-print')).toHaveCSS('border-radius', '10px');
  await expect(page.locator('.day-btn[aria-pressed=true]')).toHaveCount(1);
  const card = page.locator('.session-print');
  await card.hover({ position: { x: 210, y: 45 } });
  await page.mouse.down();
  await page.mouse.move(70, (await card.boundingBox())!.y + 45, { steps: 5 });
  await page.mouse.up();
  await page.getByText('GO TO TODAY', {exact:true}).tap();
  await expect(page.getByText('START WORKOUT', {exact:true})).toBeVisible();
  await page.route('**/rest/v1/usernames?select=user_id&limit=0', route => route.fulfill({status:503}));
  await page.getByRole('button',{name:'Account and settings',exact:true}).tap();
  await expect(page.locator('.sync-state')).toHaveText('Unavailable');
  await expect(page.getByTitle('Rename username')).toBeVisible();
  for (const [name,theme] of [['OLED','oled-theme'],['Paper','paper-theme']]) {
    const option = page.getByRole('radio',{name,exact:true});
    await option.tap();
    await expect(option).toHaveAttribute('aria-checked','true');
    await expect(page.locator('html')).toHaveClass(new RegExp(theme));
  }
  await page.getByRole('button',{name:'Close',exact:true}).first().tap();
  await page.getByText('STATS',{exact:true}).first().tap();
  for (const name of ['Body','History','Metrics']) {
    const tab = page.getByRole('tab',{name,exact:true});
    await tab.tap();
    await expect(tab).toHaveAttribute('aria-selected','true');
  }
  await page.getByTitle('Go back').first().tap();
  await page.getByRole('button',{name:'Edit exercises',exact:true}).tap();
  const reps = page.getByRole('group',{name:'Exercise type'}).getByRole('button',{name:'REPS'});
  await expect(reps).toHaveAttribute('aria-pressed','true');
  await expect(reps).toHaveCSS('color','rgb(243, 242, 236)');
  expect(errors).toEqual([]);
  await page.close();
});
