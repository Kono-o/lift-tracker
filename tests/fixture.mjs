// Isolated Supabase stand-in shared by the browser and SvelteKit server routes.
import { createServer } from 'node:http';
const user = { id:'11111111-1111-4111-8111-111111111111', email:'lt_alex@example.com', user_metadata:{username:'alex'}, app_metadata:{provider:'email'}, created_at:'2026-01-01T00:00:00Z' };
const rid = '22222222-2222-4222-8222-222222222222', tid = '33333333-3333-4333-8333-333333333333', eid = '44444444-4444-4444-8444-444444444444';
const own = {user_id:user.id};
const routine = {...own,id:rid,name:'Foundation',schedule_mode:'weekly',routine_schedules:[],templates:[{id:tid}]};
/** @type {Record<string, unknown[]>} */
const tables = {
  routines:[routine], usernames:[{...own,username:'alex',active_routine_id:rid,preferences:{auto_rest_timer:false}}],
  schedule:Array.from({length:7},(_,day_of_week)=>({...own,day_of_week,template_id:tid})),
  templates:[{id:tid,name:'Strength',routine_id:rid,exercise_ids:[eid],routines:own,color:242,icon:1}],
  exercises:[{...own,id:eid,name:'Barbell squat',exercise_type:'reps',target_sets:12,target_reps:8,current_weight:40,increment:2.5,rest_minutes:1,rest_seconds:0}],
};
createServer(async (req,res)=>{
  const url = new URL(req.url ?? '/','http://localhost');
  const name = url.pathname.split('/').pop() ?? '';
  res.setHeader('access-control-allow-origin','*');
  res.setHeader('access-control-allow-headers','*');
  res.setHeader('access-control-allow-methods','GET,POST,DELETE,PATCH,OPTIONS');
  res.setHeader('content-type','application/json');
  if(req.method==='OPTIONS') return res.end();
  let raw=''; for await(const part of req) raw+=part;
  const body=raw?JSON.parse(raw):{};
  /** @param {unknown} data */
  const send = data => res.end(JSON.stringify(data));
  if(name==='save_workout_progress') return send({user_id:user.id,workout_status:3,workout_date:body.p_workout_date,template_id:body.p_template_id,performance_snapshot:body.p_performance_snapshot,workout_snapshot:{in_progress:true}});
  if(name==='token') return send({user,access_token:'test-session',refresh_token:'test-refresh',expires_in:3600,token_type:'bearer'});
  if(name==='user') {
    if(req.headers.authorization!=='Bearer test-session'){res.statusCode=401;return send({message:'Invalid token'})}
    return send(user);
  }
  if(name==='shared_training_profile') return send(body.handle==='alex'?{username:'alex',sessions:8,minutes:203,sets:87}:null);
  if(name==='workout_history' && url.searchParams.has('offset')) {
    if(url.searchParams.get('user_id')!=='eq.'+user.id){res.statusCode=403;return send({})}
    if(url.searchParams.get('workout_status')!=='eq.0'||url.searchParams.getAll('workout_date').join(',')!=='gte.2026-12-01,lte.2026-12-12'){
      res.statusCode=400;return send({message:'Missing date or status filter'});
    }
    return send([{workout_date:'2026-12-10'},{workout_date:'2026-12-09'}]);
  }
  const rows=tables[name]??[];
  send(req.headers.accept?.includes('object') ? rows[0]??null : rows);
}).listen(5199,'127.0.0.1');
