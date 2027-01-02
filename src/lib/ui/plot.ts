import { software } from './alive';
import { calm, FIELDS, strip } from './heat';
/**
 * Data as heat. Lines are ridges, bars are glowing columns, shares around a middle are petals and days are embers, all in the colours of the pages:
 * hottest where there is most, and breaking up into dots where it cools. The heat inside a shape flows. Its edge is the value, and that never moves.
 * One WebGL canvas draws them all, one after the other, and hands each its picture. Only what is in view is drawn, and it rests a while after the last touch.
 */
export type Ink = keyof typeof FIELDS;
export type Shape = 'ridge' | 'bars' | 'petals' | 'cells' | 'body';
export type Plot = {
	shape: Shape;
	/** One row for every series, or for every week of a calendar. From 0 to 1, or nothing where there is no value. A ridge has `SAMPLES` of them. */
	rows: (number | null)[][];
	/** Where a bar starts that stands on another one. */
	lows?: number[][];
	/** The colours of each row. Cells use the first. */
	inks: Ink[];
	/** How much of a row is filled: 1 all the way down, 0 only its line. */
	weights?: number[];
	/** Left, top, right and bottom room around the values, in CSS pixels. */
	inset?: readonly [number, number, number, number];
	/** The one that is being read. The others step back. */
	lit?: number;
	/** How much of its place a bar fills, or how big a cell is. */
	fill?: number;
	/** Where petals start, as a share of the radius. */
	inner?: number;
	/** Dots that show how far it could go. */
	bed?: boolean;
	/** For a body: which muscle is where, as a picture. Red is its number times eight, green is everything that is body. */
	map?: HTMLCanvasElement;
};
export const SAMPLES = 256;
const ROWS = 16, SERIES = 5, CELL = 5, FPS = 30, AWAKE = 14, INKS = Object.keys(FIELDS) as Ink[];
const VERTEX = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const shade = (own: string) => `precision highp float;
uniform vec2 size;uniform float t,amp,grow,sharp,n,m,lit,fill,inner,bed,stack;uniform vec4 area,ring;uniform float ink[${SERIES}],weight[${SERIES}];uniform sampler2D data,inks;
float val(float i,float row){vec2 c=texture2D(data,vec2((i+.5)/${SAMPLES}.,(row+.5)/${ROWS}.)).ra;return (c.x*65280.+c.y*255.)/65535.;}
vec3 tone(float h,float k){return texture2D(inks,vec2(clamp(h,.002,.998),(k+.5)/8.)).rgb;}
float rise(float at){float x=1.-clamp(grow*1.8-at*.8,0.,1.);return 1.-x*x*x;}
float box(vec2 q,float r){q+=r;return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
vec4 burn(float h,float k,vec2 px){
 vec2 g=mat2(.7071,-.7071,.7071,.7071)*px/${CELL.toFixed(1)}*6.2832;float pip=.5+.25*(cos(g.x)+cos(g.y)),soft=.95/(${CELL.toFixed(1)}*sharp),zone=1.-smoothstep(.3,.52,h);
 float on=smoothstep(-soft,soft,h-.05-.4*(1.-pip));
 vec3 rgb=mix(tone(h,k),mix(tone(h*.5,k)*.45,tone(h*1.15+.1,k),on),zone);
 return vec4(rgb,mix(1.,mix(.5*smoothstep(.02,.3,h),1.,on),zone))*smoothstep(.0,.06,h);
}
${own}
void main(){
 vec2 px=vec2(gl_FragCoord.x,size.y*sharp-gl_FragCoord.y)/sharp,d=px-ring.xy;
 float far=length(d)+.01,off=(far-ring.z*380.)/46.,hit=exp(-off*off)*ring.w;
 gl_FragColor=min(look(px,px-d/far*hit*14.,hit),1.);
}`;
const FRAGMENT: Record<Shape, string> = {
	ridge: shade(`vec4 look(vec2 px,vec2 by,float hit){
 vec2 f=(px-area.xy)/area.zw,e=(by-area.xy)/area.zw;vec4 sum=vec4(0.);float u=clamp(f.x,0.,1.)*${SAMPLES - 1}.,a=floor(u),b=min(a+1.,${SAMPLES - 1}.),up=rise(clamp(f.x,0.,1.));
 float side=smoothstep(-5.,0.,px.x-area.x)*smoothstep(-5.,0.,area.x+area.z-px.x);
 for(int i=0;i<${SERIES};i++){if(float(i)>=m)break;float s=float(i),k=0.,full=0.;for(int j=0;j<${SERIES};j++)if(j==i){k=ink[j];full=weight[j];}
  float here=mix(val(a,s+${SERIES}.),val(b,s+${SERIES}.),u-a);if(here<.02)continue;
  float raw=mix(val(a,s),val(b,s),u-a),v=raw*up,slope=(val(min(a+2.,${SAMPLES - 1}.),s)-val(max(a-2.,0.),s))*${(SAMPLES - 1) / 4}*up*area.w/area.z;
  float dy=(f.y-1.+v)*area.w,d=dy/sqrt(1.+slope*slope),z=clamp(dy/max(v*area.w,1.),0.,1.2),lvl=(.56+.38*raw);
  float near=abs(d);if(dy<-2.||full<.5){near=abs(dy);for(int j=-4;j<5;j++){if(j==0)continue;float dx=float(j)*3.2,at=clamp(floor(u+dx/area.z*255.+.5),0.,255.);near=min(near,length(vec2(dx,(f.y-1.+val(at,s)*up)*area.w)));}near=max(near,min(abs(d),2.));}
  float w=z+amp*(.1*sin(e.x*6.5+t*.55+2.*sin(z*3.2-t*.33))+.055*sin(e.x*14.-t*.8+z*4.));
  float deep=lvl*exp(-pow(max(w,0.)*1.75,1.35))+.075*amp*sin(w*15.-t*1.1+3.*sin(e.x*5.+t*.2))*(1.-z)*smoothstep(0.,.12,z);
  float under=mix(lvl*.62*exp(-near/9.),max(deep,.13),full),over=lvl*.56*exp(-near/(7.+7.*full));
  float h=mix(over,under,smoothstep(-.8,.8,d))+(.5*exp(-d*d/2.2))*(1.-hit*.3)+hit*.16*step(0.,d)*full;
  h*=here*side*(1.-smoothstep(1.,1.012,f.y))*smoothstep(0.,.08,up);
  vec4 c=burn(h,k,px);sum=1.-(1.-sum)*(1.-c);}
 return sum;}`),
	bars: shade(`vec4 look(vec2 px,vec2 by,float hit){
 vec2 f=(px-area.xy)/area.zw;float one=area.z/n,home=floor(f.x*n),wide=one*fill;vec4 sum=vec4(0.);float h=0.,k=ink[0],beds=0.;
 for(int c=-1;c<2;c++){float i=home+float(c);if(i<0.||i>=n||(c!=0&&m>1.))continue;
  float up=rise(i/max(n,2.)),mid=area.x+(i+.5)*one,x=px.x-mid,on=lit<0.||abs(lit-i)<.5?1.:.74;
  if(c==0&&bed>.5)beds=.14*(1.-smoothstep(wide*.5-1.,wide*.5,abs(x)))*step(0.,f.y)*step(f.y,1.);
  for(int j=0;j<${SERIES};j++){if(float(j)>=m)break;float s=float(j),raw=val(i,s);if(raw<=0.)continue;
   float low=val(i,s+${SERIES}.)*up,top=raw*up,w=wide,at=x;if(stack<.5&&m>1.){w=wide/m;at=x-(s+.5)*w+wide*.5;w-=2.;}
   float y0=area.y+(1.-top)*area.w,y1=area.y+(1.-low)*area.w-(low>0.?2.:0.),tall=max(y1-y0,1.),r=min(w*.5,min(tall*.5,11.));
   float y=(y0+y1)*.5,sd=box(vec2(abs(at)-w*.5,abs(px.y-y)-tall*.5),r);if(low<=0.&&px.y>y1)sd=max(sd,px.y-y1);
   float z=clamp((px.y-y0)/max(tall,1.),0.,1.),q=z+amp*(.09*sin(i*1.7+by.x*.05+t*.8)+.06*sin(by.y*.06-t*1.1+i));
   float lvl=(.66+.34*raw)*on,in_=lvl*(stack>.5&&m>1.?.72:.3+.7*exp(-pow(max(q,0.)*1.5,1.6)))*(.5+.5*smoothstep(0.,min(w*.4,8.),-sd))+.07*amp*sin(q*11.-t*1.3+i*1.3)*(1.-z);
   float g=mix(in_+hit*.2,lvl*.34*exp(-max(sd,0.)/6.),smoothstep(-.7,.7,sd))*smoothstep(0.,.05,up);if(low<=0.&&px.y>y1)g*=exp(-(px.y-y1)*.9);
   if(m>1.){float kk=0.;for(int l=0;l<${SERIES};l++)if(l==j)kk=ink[l];vec4 b=burn(g,kk,px);sum=1.-(1.-sum)*(1.-b);}else h=1.-(1.-h)*(1.-min(g,1.));}}
 if(m>1.){vec4 b=burn(beds,ink[0],px);return sum+b*(1.-sum.a);}
 return burn(max(h,beds),k,px);}`),
	petals: shade(`vec4 look(vec2 px,vec2 by,float hit){
 vec2 c=px-area.xy-area.zw*.5;float R=min(area.z,area.w)*.5,r=length(c),a=atan(c.x,-c.y);if(a<0.)a+=6.28319;float st=6.28319/n,home=floor(a/st),h=0.,beds=0.;if(r>R+16.)return vec4(0.);
 float lo=R*inner,wob=amp*(2.6*sin(a*3.+t*.6+r*.02)+1.8*sin(a*7.-t*.75+r*.05));
 for(int j=-1;j<2;j++){float i=home+float(j),id=mod(i,n),raw=val(id,0.);float off=(a-(i+.5)*st),x=abs(off)*r,hw=st*.5*r-3.4,on=lit<0.||abs(lit-id)<.5?1.:.55;
  if(cos(off)<0.)x=1e3;
  if(j==0&&bed>.5){float q=box(vec2(x-hw,abs(r-(lo+R)*.5)-(R-lo)*.5),9.);beds=.13*(1.-smoothstep(-1.,0.,q));}
  if(raw<=0.)continue;float top=lo+max(R*.09,(R-lo)*raw)*rise(id/n*.9),sd=box(vec2(x-hw,abs(r-(lo+top)*.5)-(top-lo)*.5),min(R*.085,(top-lo)*.5))-wob*.5;
  float lvl=(.5+.5*raw)*on,g=sd<0.?mix(.24,lvl,smoothstep(-1.,R*.062,-sd+wob*.3))*(.8+.2*smoothstep(lo,top,r))+.05*amp*sin(r*.09-t*1.2+id)+hit*.2:.24*exp(-sd/7.);h=1.-(1.-h)*(1.-clamp(g,0.,1.));}
 h*=smoothstep(0.,.1,grow);return burn(max(h,beds),ink[0],px);}`),
	body: shade(`uniform sampler2D map;
float at(vec2 q){vec4 c=texture2D(map,clamp(q,.001,.999));if(c.g+c.r<.1)return 0.;float v=val(floor(c.r*31.875+.5),0.);return v>0.?.42+.56*v:.16;}
vec4 look(vec2 px,vec2 by,float hit){
 vec2 f=(by-area.xy)/area.zw;if(f.x<-.03||f.y<-.03||f.x>1.03||f.y>1.03)return vec4(0.);
 f+=amp*vec2(sin(f.y*21.+t*.9),cos(f.x*17.-t*.7))*.0022;float core=at(f),soft=0.,halo=0.;
 for(int i=0;i<8;i++){float a=float(i)*.7854;vec2 d=vec2(cos(a),sin(a));core+=at(f+d*1.3/area.zw);soft+=at(f+d*4./area.zw);halo+=max(0.,at(f+d*11./area.zw)-.3);}
 float line=f.y-1.15+grow*1.4,show=smoothstep(0.,.18,line),h=mix(core/9.,soft/8.,.35);h+=halo*.05*(1.-h)+.07*amp*sin(f.y*26.-t*1.4+sin(f.x*12.+t*.5))*smoothstep(.3,.5,h)+hit*h*.35;
 h+=.5*exp(-pow((line-.09)*14.,2.))*(1.-step(1.,grow))*step(.05,core);return burn(clamp(h*show,0.,1.),ink[0],px);}`),
	cells: shade(`vec4 look(vec2 px,vec2 by,float hit){
 vec2 one=area.zw/vec2(n,m),g=(px-area.xy)/one,home=floor(g);float keep=1.,rad=min(one.x,one.y)*fill;
 for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){vec2 c=home+vec2(float(x),float(y));if(c.x<0.||c.y<0.||c.x>=n||c.y>=m)continue;float raw=val(c.x,c.y);if(raw<=0.)continue;
  vec2 d=by-area.xy-(c+.5)*one;float ph=c.x*1.9+c.y*2.7,r=rad*(.62+.38*raw)*(1.+.07*amp*sin(t*.9+ph))*rise((c.x+c.y)/(n+m));d+=amp*rad*.07*vec2(sin(d.y*.14+t*.7+ph),cos(d.x*.13-t*.8+ph));
  float q=length(d)/max(r,.5);keep*=1.-min(.985,(.3+.7*raw)*exp(-pow(q,2.6)*.9));}
 return burn((1.-keep)*(1.+hit*.3),ink[0],px);}`)
};
type Live = { canvas: HTMLCanvasElement; pen: CanvasRenderingContext2D; goal: Plot; now: Float32Array; from: Float32Array; to: Float32Array; turn: number; grow: number; seen: boolean; dirty: boolean; ring: [number, number, number, number]; w: number; h: number; stop: () => void };
type Program = { it: WebGLProgram; at: (name: string) => WebGLUniformLocation | null };
const lives = new Set<Live>();
let sheet: HTMLCanvasElement | null = null, gl: WebGLRenderingContext | null = null, broken = false, weak = false, programs: Partial<Record<Shape, Program>> = {}, bytes = new Uint8Array(SAMPLES * ROWS * 2);
/** A device that cannot keep up gets coarser pictures. */
let detail = 1, late = 0, due = 0;
let time = 11, amp = 1, last = 0, touched = 0, frame = 0, timer: ReturnType<typeof setTimeout> | 0 = 0, scrolled = 0;
const still = () => weak || calm();
function begin(): boolean {
	if (gl && !gl.isContextLost()) return true;
	if (broken || typeof document === 'undefined') return false;
	sheet = document.createElement('canvas'); sheet.width = 840; sheet.height = 480;
	const g = sheet.getContext('webgl', { antialias: false, alpha: true, premultipliedAlpha: true, depth: false, stencil: false, powerPreference: 'low-power' });
	if (!g) { broken = true; return false; }
	gl = g; programs = {}; weak = software(g);
	g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW); g.enableVertexAttribArray(0); g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0); g.pixelStorei(g.UNPACK_ALIGNMENT, 1);
	const texture = (unit: number, filter: number) => { g.activeTexture(g.TEXTURE0 + unit); g.bindTexture(g.TEXTURE_2D, g.createTexture()); for (const [key, value] of [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, filter], [g.TEXTURE_MAG_FILTER, filter]]) g.texParameteri(g.TEXTURE_2D, key, value); };
	const ramps = new Uint8Array(256 * 8 * 3); INKS.forEach((name, i) => ramps.set(strip(name), i * 768));
	texture(1, g.LINEAR); g.texImage2D(g.TEXTURE_2D, 0, g.RGB, 256, 8, 0, g.RGB, g.UNSIGNED_BYTE, ramps);
	texture(0, g.NEAREST); g.texImage2D(g.TEXTURE_2D, 0, g.LUMINANCE_ALPHA, SAMPLES, ROWS, 0, g.LUMINANCE_ALPHA, g.UNSIGNED_BYTE, bytes);
	maps = new WeakMap();
	return true;
}
/** Pictures of bodies, sent to the card once. */
let maps = new WeakMap<HTMLCanvasElement, WebGLTexture>();
function chart(map: HTMLCanvasElement) {
	const g = gl!; g.activeTexture(g.TEXTURE2); let hit = maps.get(map); if (hit) return g.bindTexture(g.TEXTURE_2D, hit);
	hit = g.createTexture()!; maps.set(map, hit); g.bindTexture(g.TEXTURE_2D, hit); for (const [key, value] of [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.NEAREST], [g.TEXTURE_MAG_FILTER, g.NEAREST]]) g.texParameteri(g.TEXTURE_2D, key, value);
	g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, map);
}
function program(shape: Shape): Program | null {
	const g = gl!; if (programs[shape]) return programs[shape];
	const part = (type: number, text: string) => { const s = g.createShader(type)!; g.shaderSource(s, text); g.compileShader(s); return s; }, it = g.createProgram()!;
	g.attachShader(it, part(g.VERTEX_SHADER, VERTEX)); const own = part(g.FRAGMENT_SHADER, FRAGMENT[shape]); g.attachShader(it, own); g.bindAttribLocation(it, 0, 'p'); g.linkProgram(it);
	if (!g.getProgramParameter(it, g.LINK_STATUS)) { if (import.meta.env.DEV) console.error(shape, g.getShaderInfoLog(own)); broken = !g.isContextLost(); return null; }
	const known = new Map<string, WebGLUniformLocation | null>();
	return programs[shape] = { it, at: (name) => { if (!known.has(name)) known.set(name, g.getUniformLocation(it, name)); return known.get(name)!; } };
}
/** The values as the card reads them: rows of 256, the second five for what goes with the first. */
function pack(plot: Plot): Float32Array {
	const out = new Float32Array(SAMPLES * ROWS), put = (list: (number | null)[], row: number) => list.forEach((v, i) => { if (i < SAMPLES) out[row * SAMPLES + i] = Math.max(0, Math.min(1, v ?? 0)); });
	/** Where a line has not begun it waits at its first height, so it does not fall off a cliff. */
	const level = (list: (number | null)[]) => { const all = list.slice(), first = all.find((v) => v != null) ?? 0; let held = first; return all.map((v) => held = v ?? held); };
	plot.rows.slice(0, plot.shape === 'cells' ? ROWS : SERIES).forEach((list, i) => { put(plot.shape === 'ridge' ? level(list) : list, i); if (plot.shape === 'ridge') put(list.map((v) => v == null ? 0 : 1), i + SERIES); });
	if (plot.shape === 'bars') plot.lows?.slice(0, SERIES).forEach((list, i) => put(list, i + SERIES));
	return out;
}
function draw(live: Live) {
	const { canvas, goal: p } = live; live.dirty = false;
	if (!live.w || !live.h || !begin()) return;
	const g = gl!, use = program(p.shape); if (!use) return;
	const k = Math.min(2, devicePixelRatio || 1, 1600 / Math.max(live.w, live.h)) * detail, w = Math.max(1, Math.round(live.w * k)), h = Math.max(1, Math.round(live.h * k));
	if (sheet!.width < w || sheet!.height < h) { sheet!.width = Math.max(sheet!.width, w); sheet!.height = Math.max(sheet!.height, h); }
	if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
	for (let i = 0; i < live.now.length; i++) { const v = Math.round(live.now[i] * 65535); bytes[i * 2] = v >> 8; bytes[i * 2 + 1] = v & 255; }
	g.activeTexture(g.TEXTURE0); g.texSubImage2D(g.TEXTURE_2D, 0, 0, 0, SAMPLES, ROWS, g.LUMINANCE_ALPHA, g.UNSIGNED_BYTE, bytes);
	g.viewport(0, 0, w, h); g.useProgram(use.it);
	const one = (name: string, value: number) => g.uniform1f(use.at(name), value), [l, t, r, b] = p.inset ?? [0, 0, 0, 0], many = (name: string, list: number[]) => g.uniform1fv(use.at(name), Array.from({ length: SERIES }, (_, i) => list[i] ?? list[0] ?? 0));
	g.uniform1i(use.at('data'), 0); g.uniform1i(use.at('inks'), 1); g.uniform2f(use.at('size'), live.w, h / k); g.uniform4f(use.at('area'), l, t, live.w - l - r, live.h - t - b); g.uniform4fv(use.at('ring'), [live.ring[0], live.ring[1], live.ring[2], live.ring[3] * Math.exp(-live.ring[2] * 2.4)]);
	one('t', time); one('amp', amp); one('grow', still() ? 1 : live.grow); one('sharp', k); one('n', p.rows[0]?.length ?? 1); one('m', p.rows.length); one('lit', p.lit ?? -1); one('fill', p.fill ?? .62); one('inner', p.inner ?? .3); one('bed', +(p.bed ?? false)); one('stack', +!!p.lows);
	if (p.map) { chart(p.map); g.uniform1i(use.at('map'), 2); }
	many('ink', p.inks.map((name) => INKS.indexOf(name))); many('weight', p.weights ?? [1]);
	g.drawArrays(g.TRIANGLES, 0, 3);
	live.pen.clearRect(0, 0, w, h); live.pen.drawImage(sheet!, 0, sheet!.height - h, w, h, 0, 0, w, h);
}
function step(now: number) {
	frame = 0; const dt = Math.max(0, Math.min(.1, (now - last) / 1000)); last = now;
	if (document.hidden) return;
	if (due) { late += (+(now - due > 16) - late) * .12; if (late > .6 && detail > .5) { detail *= .8; late = 0; } }
	due = 0;
	const covered = !!document.querySelector('dialog[open]'), rolling = now - scrolled < 140, awake = now - touched < AWAKE * 1000; let more = false, waits = false;
	time += dt;
	for (const live of lives) {
		if (!live.seen) continue;
		// A sheet lies over it: it waits, and goes on once the sheet is gone.
		if (covered && !live.canvas.closest('dialog')) { waits ||= live.grow < 1 || live.turn < 1 || live.dirty; continue; }
		const opens = live.grow < 1, turns = live.turn < 1; if (rolling && !opens && !turns && !live.dirty) { more ||= awake; continue; }
		if (opens) live.grow = Math.min(1, live.grow + dt / 1.15);
		if (turns) { live.turn = Math.min(1, live.turn + dt / .5); const e = 1 - (1 - live.turn) ** 3; for (let i = 0; i < live.now.length; i++) live.now[i] = live.from[i] + (live.to[i] - live.from[i]) * e; }
		if (live.ring[3]) { live.ring[2] += dt; if (live.ring[2] > 2.2) live.ring[3] = 0; }
		if (opens || turns || live.dirty || live.ring[3] || awake) draw(live);
		more ||= awake || live.grow < 1 || live.turn < 1 || !!live.ring[3];
	}
	if (more) { later(1000 / FPS - 3); due = now + 1000 / FPS; } else if (waits) later(250);
}
function later(ms: number) { if (!timer && !frame) timer = setTimeout(() => { timer = 0; frame ||= requestAnimationFrame(step); }, ms); }
function wake() { if (!lives.size || still()) return; touched = performance.now(); if (!timer && !frame) { last = touched; later(0); } }
let listening = false;
function listen() {
	if (listening) return; listening = true;
	addEventListener('pointerdown', (e) => { for (const live of lives) if (live.seen && !still()) { const at = live.canvas.getBoundingClientRect(), x = e.clientX - at.left, y = e.clientY - at.top; if (x > 0 && y > 0 && x < at.width && y < at.height) live.ring = [x, y, 0, 1]; } wake(); }, { passive: true });
	addEventListener('scroll', () => { scrolled = performance.now(); wake(); }, { passive: true, capture: true });
	document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
}
/** Whether data can burn here at all. Where it cannot, lines and shapes drawn the plain way have to do. */
export const canBurn = () => begin();
/** Makes a canvas show a plot. Returns how to give it another one, and how to stop. */
export function burns(canvas: HTMLCanvasElement, first: Plot) {
	const values = pack(first), live: Live = { canvas, pen: canvas.getContext('2d')!, goal: first, now: values, from: values, to: values, turn: 1, grow: 0, seen: false, dirty: true, ring: [0, 0, 0, 0], w: 0, h: 0, stop: () => { sizes.disconnect(); eyes.disconnect(); } };
	const show = () => { if (!live.seen || !live.w) return; if (still()) { live.now = live.to; live.turn = live.grow = 1; draw(live); } else { live.dirty = true; wake(); } };
	const sizes = new ResizeObserver(() => { live.w = canvas.clientWidth; live.h = canvas.clientHeight; if (live.seen && live.grow > 0) draw(live); else show(); });
	const eyes = new IntersectionObserver(([entry]) => { live.seen = entry.isIntersecting; if (live.seen) show(); }, { rootMargin: '0px 0px -24px 0px' });
	begin(); lives.add(live); sizes.observe(canvas); eyes.observe(canvas); listen();
	return {
		set(next: Plot) {
			const to = pack(next), same = next.shape === live.goal.shape && next.rows.length === live.goal.rows.length && (next.rows[0]?.length === live.goal.rows[0]?.length || next.shape === 'ridge');
			if (to.some((v, i) => v !== live.to[i])) { live.from = same ? live.now.slice() : to; live.to = to; live.now = same ? live.now.slice() : to; live.turn = same && live.grow > 0 ? 0 : 1; if (live.turn) live.now = to; if (!same) live.grow = 0; }
			live.goal = next; show();
		},
		stop() { live.stop(); lives.delete(live); }
	};
}
/** Evenly spaced heights of a line through points that are given from left to right, both as shares. Between two points it never leaves the room between them. Nothing where the line has not begun or has ended. */
export function ridge(points: { x: number; y: number }[], count = SAMPLES): (number | null)[] {
	let k = 1;
	return Array.from({ length: count }, (_, i) => {
		const x = i / (count - 1), pad = .5 / (count - 1); if (!points.length || x < points[0].x - pad || x > points[points.length - 1].x + pad) return null;
		while (k < points.length - 1 && points[k].x < x) k++;
		if (points.length === 1) return points[0].y;
		const a = points[k - 1], b = points[k], t = Math.max(0, Math.min(1, (x - a.x) / (b.x - a.x || 1)));
		return a.y + (b.y - a.y) * (.45 * t + .55 * t * t * (3 - 2 * t));
	});
}
