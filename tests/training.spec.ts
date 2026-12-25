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
  const waiting=page.locator('.waiting-finish');
  await expect(waiting).toContainText('Saved on this device');
  await page.reload();
  await expect(waiting).toContainText('Strength');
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
  for (const query of ['from=2026-02-29','status=5','limit=5&limit=1','from=2026-12-01&to=2026-11-01','user_id=other']) {
    expect((await request.get('/api/v1/workouts?'+query,{headers})).status()).toBe(400);
  }
  const res=await request.get('/api/v1/workouts?limit=1&status=0&from=2026-12-01&to=2026-12-12',{headers});
  expect(res.headers()['server-timing']).toContain('read;dur=');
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
      if(key==='save_workout_progress') return route.fulfill({json:{user_id:user.id,workout_status:3,workout_date:body.p_workout_date,template_id:body.p_template_id,performance_snapshot:body.p_performance_snapshot,workout_snapshot:{in_progress:true}}});
      if(key==='import_workout_program') {
        tables.routines=[{id:body.p_id,user_id:uid,name:body.p_name,schedule_mode:body.p_mode}];
        tables.templates=body.p_templates;
        tables.exercises=body.p_exercises;
        tables.routine_schedules=body.p_days.map((template_id:string|null,day_of_week:number)=>({template_id,day_of_week,routine_id:body.p_id}));
        return route.fulfill({json:tables.routines[0]});
      } else if(key==='set_active_routine') {
        tables.usernames[0].active_routine_id=body.p_routine_id;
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

test('sign-in controls, appearance switch, mobile progress and exercise editor', async ({browser}) => {
  const page = await browser.newPage({
    viewport: {width: 360, height: 740}, hasTouch: true, isMobile: true, reducedMotion: 'reduce'
  });
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('/');
  const toggle = page.getByRole('group', {name: 'Authentication mode'});
  await expect(toggle).toBeVisible();
  await signIn(page);
  await expect(page.locator('.day-btn[aria-pressed=true]')).toHaveCount(1);
  const card = page.getByRole('region', { name: /: Strength$/ });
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
  for (const [name,canvas] of [['OLED','rgb(0, 0, 0)'],['DARK','rgb(10, 10, 10)']]) {
    const option = page.getByRole('radio',{name,exact:true});
    await option.tap();
    await expect(option).toHaveAttribute('aria-checked','true');
    await expect(page.locator('body')).toHaveCSS('background-color', canvas);
  }
  await page.getByRole('button',{name:'Close',exact:true}).first().tap();
  await page.getByText('STATS',{exact:true}).first().tap();
  for (const name of ['Body','History','Metrics','Training']) {
    const tab = page.getByRole('tab',{name,exact:true});
    await tab.tap();
    await expect(tab).toHaveAttribute('aria-selected','true');
  }
  await page.getByTitle('Go back').first().tap();
  await page.getByRole('button',{name:'Edit exercises',exact:true}).tap();
  const reps = page.getByRole('group',{name:'Exercise type'}).getByRole('button',{name:'REPS'});
  await expect(reps).toHaveAttribute('aria-pressed','true');
  expect(errors).toEqual([]);
  await page.close();
});

test('guest builder survives reload, undo and schedule conversions on a small screen', async ({browser})=>{
  const page = await browser.newPage({viewport:{width:360,height:720},hasTouch:true,isMobile:true});
  const errors:string[]=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.goto('/');
  const open=page.getByRole('button',{name:'Program lab',exact:true});
  await open.click();
  const lab=page.getByRole('dialog',{name:'Program lab'});
  await expect(lab).toBeVisible();
  await lab.getByLabel('Program name').fill('Strength 01');
  await lab.getByRole('button',{name:'Duplicate workout'}).click();
  await expect(lab.getByLabel('Workout name')).toHaveValue('Upper copy');
  await lab.getByRole('button',{name:'Undo'}).click();
  await expect(lab.getByLabel('Workout name')).toHaveValue('Upper');
  await lab.getByRole('button',{name:'Pair with next'}).first().click();
  await lab.getByRole('button',{name:'Schedule'}).click();
  await lab.getByRole('button',{name:'Custom cycle'}).click();
  await lab.getByText('+ Day',{exact:true}).click();
  await expect(lab.getByText('Day 8',{exact:true})).toBeVisible();
  await page.reload();
  await open.click();
  await expect(lab.getByLabel('Program name')).toHaveValue('Strength 01');
  await expect(lab.getByRole('button',{name:'Pair with next'}).first()).toHaveAttribute('aria-pressed','true');
  await lab.getByRole('button',{name:'Preview'}).click();
  await expect(lab.getByText(/14 days ·/)).toBeVisible();
  await lab.getByRole('button',{name:'Health'}).click();
  await expect(lab.getByText('Network health')).toBeVisible();
  expect(await lab.evaluate(node=>node.scrollWidth<=node.clientWidth)).toBeTruthy();
  await lab.getByRole('button',{name:'Close'}).click();
  expect(errors).toEqual([]);
  await page.close();
});

test('saving a program retries with the same ID and leaves the active plan alone',async ({page})=>{
  await page.setViewportSize({width:1366,height:900});
  await signIn(page);
  const ids:string[]=[];
  await page.route('**/rpc/import_workout_program',async route=>{
    if(route.request().method()!=='POST') return route.continue();
    const body=route.request().postDataJSON();
    expect(body.p_days).toHaveLength(7);
    expect(body.p_days[1]).toBe(body.p_templates[0].id);
    expect(body.p_days[4]).toBe(body.p_days[1]);
    ids.push(body.p_id);
    if(ids.length===1) return route.fulfill({status:409,json:{message:'Try again'}});
    return route.fulfill({json:{id:body.p_id,user_id:'11111111-1111-4111-8111-111111111111'}});
  });
  await page.getByRole('button',{name:'Program lab',exact:true}).click();
  const lab=page.getByRole('dialog',{name:'Program lab'});
  const save=lab.getByRole('button',{name:'Save as new routine'});
  await save.click();
  await expect(lab.getByRole('status')).toContainText('Try again');
  await save.click();
  await expect(lab.getByRole('status')).toContainText('Saved to Routines');
  expect(ids).toHaveLength(2);
  expect(ids[0]).toBe(ids[1]);
  await expect(lab.getByRole('button',{name:'Saved',exact:true})).toBeDisabled();
});

test('a cancelled draft retries after reload before the next session starts', async ({page})=>{
  await page.setViewportSize({width:412,height:892});
  const requests: Array<{p_workout_date:string,p_started_at:number}> = [];
  await page.route('**/rpc/cancel_workout_draft',async route=>{
    if(route.request().method()!=='POST') return route.continue();
    requests.push(route.request().postDataJSON());
    if(requests.length===1) return route.abort();
    return route.fulfill({json:true});
  });
  await signIn(page);
  const start=page.getByText('START WORKOUT',{exact:true});
  await start.click();
  const cancel=page.getByRole('button',{name:'CANCEL',exact:true});
  await cancel.hover();
  await page.mouse.down();
  try { await expect(start).toBeVisible(); } finally { await page.mouse.up(); }
  await expect.poll(()=>requests.length).toBe(1);
  await page.reload();
  await expect(start).toBeVisible();
  expect(requests).toHaveLength(2);
  expect(requests[1]).toEqual(requests[0]);
  await start.click();
  await expect(page.locator('.set-bubble button').first()).toBeEnabled();
  expect(requests).toHaveLength(2);
});

test('phone steps require consent, handle missing days and reread on reopening',async({page})=>{
  await page.setViewportSize({width:412,height:892});
  await page.addInitScript(()=>{
    let reads=0;
    Object.assign(window,{Capacitor:{
      PluginHeaders:[{name:'PhoneSteps',methods:[{name:'week',rtype:'promise'}]}],
      nativePromise:async (_plugin:string,_method:string,options:{ask:boolean})=>{
        reads++;
        if(reads===1) return {status:'denied'};
        return {status:'ready',today:'2026-12-19',builtIn:true,
          totals:{'2026-12-17':0,'2026-12-19':options.ask?1234:2345}};
      }
    }});
  });
  await signIn(page);
  await page.getByText('STATS',{exact:true}).first().click();
  await page.getByRole('tab',{name:'Metrics',exact:true}).click();
  const panel=page.getByRole('region',{name:'Daily steps'});
  await panel.getByText('Connect steps').click();
  await expect(panel).toContainText('Step access is off');
  await panel.getByText('Try again').click();
  await expect(panel.locator('strong')).toHaveText('1,234');
  await expect(panel.getByText('0',{exact:true})).toHaveCount(1);
  await expect(panel.getByText('—',{exact:true})).toHaveCount(5);
  await page.getByRole('tab',{name:'Body',exact:true}).click();
  await page.getByRole('tab',{name:'Metrics',exact:true}).click();
  await expect(panel.locator('strong')).toHaveText('2,345');
  await panel.getByText('Hide steps').click();
  await expect(panel.getByText('Connect steps')).toBeVisible();
});

test('live workout controls reject duplicate taps, skip rest and recover a failed finish',async({page})=>{
  await page.setViewportSize({width:412,height:892});
  await page.addInitScript(()=>{
    Object.assign(window,{Capacitor:{
      PluginHeaders:[{name:'WorkoutNotice',methods:[
        {name:'update',rtype:'promise'},{name:'addListener',rtype:'callback'},{name:'removeListener',rtype:'promise'}
      ]}],
      nativeCallback:(_plugin:string,_method:string,options:{eventName:string},callback:(value:unknown)=>void)=>{
        if(options.eventName==='control') window.addEventListener('testControl',e=>callback((e as CustomEvent).detail));
        return 1;
      },
      nativePromise:async (_plugin:string,method:string,value:unknown)=>{
        if(method==='update') {
          sessionStorage.setItem('noticeTest',JSON.stringify(value));
          const pending=JSON.parse(sessionStorage.getItem('closedActions')??'null');
          if(pending && (value as {start:number}).start===pending.start) {
            sessionStorage.removeItem('closedActions');
            return pending;
          }
        }
      }
    }});
  });
  const notice=()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem('noticeTest')??'null'));
  await page.route('**/rest/v1/usernames?*',async route=>{
    if(route.request().method()!=='GET') return route.continue();
    const row={user_id:'11111111-1111-4111-8111-111111111111',username:'alex',active_routine_id:'22222222-2222-4222-8222-222222222222',preferences:{auto_rest_timer:true,rest_notifications:false}};
    await route.fulfill({json:route.request().headers().accept?.includes('object')?row:[row]});
  });
  const act=(command:string,token:string)=>page.evaluate(detail=>{
    window.dispatchEvent(new CustomEvent('testControl',{detail:{...detail,sentAt:Date.now()}}));
  },{command,token});
  await signIn(page);
  const start=page.getByText('START WORKOUT',{exact:true});
  await start.click();
  await expect.poll(notice).toMatchObject({name:'Strength',done:0,total:12,move:'Next · Barbell squat'});
  await act('stop',(await notice()).token);
  await expect.poll(notice).toMatchObject({buttons:[{command:'keep'},{command:'discard'}]});
  await act('discard',(await notice()).token);
  await expect.poll(notice).toEqual({start:0});
  await start.click();
  await expect.poll(notice).toMatchObject({done:0,total:12});
  const first=await notice();
  await act('log',first.token);
  await act('log',first.token);
  await expect.poll(notice).toMatchObject({done:1,buttons:[{command:'skip'},{command:'stop'}]});
  await expect.poll(notice).toMatchObject({detail:expect.stringContaining('Rest until')});
  await act('skip',(await notice()).token);
  await expect.poll(notice).toMatchObject({done:1,detail:'Set 2/12 · 40 kg × 8 reps'});
  const beforeClose=await notice();
  await page.evaluate(state=>{
    const [next]=state.queue;
    sessionStorage.setItem('closedActions',JSON.stringify({
      token:'closed-action',start:state.start,revision:state.revision,owner:state.owner,template:state.template,
      logged:[{...next,seconds:0}]
    }));
    sessionStorage.removeItem('noticeTest');
  },beforeClose);
  await page.reload();
  await expect.poll(notice).toMatchObject({start:first.start,done:2});
  await act('stop',(await notice()).token);
  await expect.poll(notice).toMatchObject({buttons:[{command:'keep'},{command:'finish'}]});
  await act('keep',(await notice()).token);
  await expect.poll(notice).toMatchObject({done:2,buttons:[{command:'log'},{command:'stop'}]});
  const submissions:Record<string,number>[]=[];
  await page.route('**/rpc/complete_workout_session',async route=>{
    if(route.request().method()!=='POST') return route.continue();
    const body=route.request().postDataJSON();
    submissions.push(body.p_reps);
    if(submissions.length===1) return route.abort();
    return route.fulfill({json:{workout:{
      workout_date:body.p_workout_date,template_id:body.p_template_id,workout_status:0,
      duration_seconds:body.p_duration_seconds,performance_snapshot:{reps:body.p_reps},
      workout_snapshot:{exercises:[]}
    },updated_exercises:[]}});
  });
  await act('stop',(await notice()).token);
  await expect.poll(notice).toMatchObject({buttons:[{command:'keep'},{command:'finish'}]});
  await act('finish',(await notice()).token);
  await expect.poll(()=>submissions.length).toBe(1);
  // The finish is on the device, so the session is over even though the request died.
  await expect.poll(notice).toEqual({start:0});
  const waiting=page.locator('.waiting-finish');
  await expect(waiting).toBeVisible();
  await page.getByRole('dialog').getByRole('button',{name:'Close'}).click();
  await waiting.getByRole('button',{name:'Sync now'}).click();
  await expect.poll(()=>submissions.length).toBe(2);
  await expect(waiting).toHaveCount(0);
  expect(Object.values(submissions[0])).toEqual([8,8]);
  expect(submissions[1]).toEqual(submissions[0]);
  await expect.poll(notice).toEqual({start:0});
});
