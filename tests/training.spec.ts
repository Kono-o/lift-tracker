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
  await expect(page.getByText('Start workout',{exact:true})).toBeVisible();
}
const finish=async(page:Page)=>{
  await page.getByRole('button',{name:'Finish',exact:true}).first().click();
  await page.getByRole('dialog',{name:'Finish now?'}).getByRole('button',{name:'Finish',exact:true}).click();
};

test('phone session, large set count, interrupted save and local recovery',async ({ browser })=>{
  const page = await browser.newPage({viewport:{width:412,height:915},hasTouch:true,isMobile:true});
  const errors:string[]=[];
  page.on('pageerror',error=>errors.push(error.message));
  await signIn(page);
  await page.getByText('Start workout',{exact:true}).tap();
  const first=page.locator('.set-bubble button').first();
  await expect(first).toBeEnabled();
  for(const width of [320,360,412,448]) {
    await page.setViewportSize({width,height:820});
    const boxes=await page.locator('.set-bubble').evaluateAll(nodes=>nodes.map(n=>n.getBoundingClientRect().toJSON()));
    expect(boxes.length).toBe(12);
    expect(boxes.every(b=>b.width>=43 && b.height>=44 && b.right<=width)).toBeTruthy();
  }
  const weight=page.getByRole('textbox',{name:/Working weight/}).first();
  await weight.fill('42,5');
  await weight.press('Enter');
  await expect(page.locator('.set-dock')).toContainText('42.5 kg');
  await first.focus();
  await page.keyboard.down('Space');
  await expect(first).toContainText('8');
  await page.keyboard.up('Space');
  await page.reload();
  await expect(first).toContainText('8');
  await expect(page.locator('.set-dock')).toContainText('42.5 kg');
  await page.getByRole('button',{name:'Log 8 reps'}).dblclick();
  await expect(page.locator('.set-bubble--logged')).toHaveCount(2);
  await expect(page.getByRole("progressbar",{name:"Sets done"})).toHaveAttribute("aria-valuenow","2");
  await page.route('**/rpc/complete_workout_session',route=>route.abort());
  await finish(page);
  await expect(page.getByRole('dialog').getByText(/Saved on this device/)).toBeVisible();
  await page.reload();
  await expect(page.getByText('Done, waiting to sync')).toBeVisible();
  await expect(page.getByRole('heading',{name:'Strength'})).toBeVisible();
  expect(errors).toEqual([]);
  await page.close();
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
  await page.locator('form button[type=submit]').tap();
  // Setup: every step can be left as it is.
  await expect(page.getByRole('heading',{name:'What are you training for?'})).toBeFocused({timeout:15000}).catch(()=>{});
  const next=page.getByRole('button',{name:'Next',exact:true});
  await next.tap();
  await page.getByRole('group',{name:'Weights on the bar'}).getByRole('button',{name:'Pounds'}).tap();
  // A reload picks up where it stopped.
  await page.reload();
  await expect(page.getByRole('heading',{name:'How long have you been lifting?'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Pounds'})).toHaveAttribute('aria-pressed','true');
  await page.getByRole('button',{name:'Kilograms'}).tap();
  await next.tap();
  await page.getByRole('button',{name:'Monday',exact:true}).tap();
  await page.getByRole('button',{name:'Wednesday',exact:true}).tap();
  await page.getByRole('button',{name:'Friday',exact:true}).tap();
  await expect(next).toBeDisabled();
  await page.getByRole('button',{name:'Monday',exact:true}).tap();
  await next.tap(); await next.tap(); await next.tap();
  await page.getByRole('radio',{name:/^A simple full body routine/}).tap();
  await page.getByRole('button',{name:'Use this routine'}).tap();
  await page.getByRole('button',{name:'Go to today'}).tap();
  await expect(page.getByText('Start workout',{exact:true})).toBeVisible();
  expect(tables.schedule.filter(row=>row.template_id)).toHaveLength(3);
  expect(tables.exercises).toHaveLength(4);
  await page.getByText('Start workout',{exact:true}).tap();
  await expect(page.locator('.set-dock')).toBeVisible();
  await page.screenshot({path:test.info().outputPath('workout.png'), animations:'disabled'});
  await page.getByRole('button',{name:/^Plank, set 1, log/i}).tap();
  await expect(page.getByRole('button',{name:'Save time'})).toBeVisible();
  await page.getByRole('button',{name:'Pause'}).tap();
  await page.getByRole('button',{name:'Resume'}).tap();
  await expect(page.getByRole('timer')).toHaveAttribute('aria-label', /0:0[1-9]/);
  await page.getByRole('button',{name:'Save time'}).tap();
  await expect(page.locator('.set-bubble--logged')).toHaveCount(1);
  expect(errors).toEqual([]);
  await page.close();
});

test('saving a routine again after a lost answer keeps its id and the active plan',async ({page})=>{
  await page.setViewportSize({width:1366,height:900});
  await signIn(page);
  const ids:string[]=[];
  await page.route('**/rpc/import_workout_program',async route=>{
    if(route.request().method()!=='POST') return route.continue();
    const body=route.request().postDataJSON();
    ids.push(body.p_id);
    if(ids.length===1) return route.abort();
    return route.fulfill({json:{id:body.p_id,user_id:'11111111-1111-4111-8111-111111111111'}});
  });
  await page.goto('/#/plan/new');
  const file={name:'plan.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'lift-tracker-routine',schemaVersion:3,meta:{name:'Two days'},
    schedule:{mode:'weekly',cycleLength:7,slots:null},weekKeys:{mon:'a',thu:'a'},templates:[{key:'a',name:'Upper',exercises:[{name:'Press',type:'reps',sets:3,reps:8,restSec:90}]}]}))};
  const input=page.locator('input[type=file]');
  await input.setInputFiles(file);
  await expect(page.getByText(/No connection/)).toBeVisible();
  await input.setInputFiles(file);
  await expect(page.getByText('Routine imported')).toBeVisible();
  expect(ids).toHaveLength(2);
  expect(ids[0]).toBe(ids[1]);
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
  const start=page.getByText('Start workout',{exact:true});
  await start.click();
  await page.getByRole('button',{name:'Cancel workout'}).click();
  await page.getByRole('dialog',{name:'Cancel this workout?'}).getByRole('button',{name:'Cancel workout'}).click();
  await expect(start).toBeVisible();
  await expect.poll(()=>requests.length).toBe(1);
  await page.reload();
  await expect(start).toBeVisible();
  expect(requests).toHaveLength(2);
  expect(requests[1]).toEqual(requests[0]);
  await start.click();
  await expect(page.locator('.set-bubble button').first()).toBeEnabled();
  expect(requests).toHaveLength(2);
});

test('a phone is connected one permission at a time',async({page})=>{
  await page.setViewportSize({width:412,height:892});
  await page.addInitScript(()=>{
    Object.assign(window,{Capacitor:{
      PluginHeaders:[{name:'PhoneSteps',methods:['week','status','access','connect','settings'].map(name=>({name,rtype:'promise'}))}],
      nativePromise:async (_plugin:string,method:string)=>method==='status'?{steps:false,motion:false,counting:false,sensor:true,health:false}:{}
    }});
  });
  await signIn(page);
  await page.goto('/#/you/phone');
  await expect(page.getByText('Let your phone fill this in')).toBeVisible();
  await expect(page.getByRole('button',{name:'Allow Steps'})).toBeVisible();
  await expect(page.getByText(/Health Connect is not on this phone/)).toBeVisible();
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
  const start=page.getByText('Start workout',{exact:true});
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
  await expect(page.getByText('Done, waiting to sync').first()).toBeAttached();
  const saved=page.getByRole('dialog').getByRole('button',{name:'Done',exact:true});
  await saved.click();
  await page.goto('/#/you');
  await page.getByRole('button',{name:/^Sync/}).click();
  await page.getByRole('button',{name:'Sync now'}).click();
  await expect.poll(()=>submissions.length).toBe(2);
  await expect(page.getByText('Everything on this device is also in your account.')).toBeVisible();
  expect(Object.values(submissions[0])).toEqual([8,8]);
  expect(submissions[1]).toEqual(submissions[0]);
  await expect.poll(notice).toEqual({start:0});
});
