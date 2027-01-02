import { calm, FIELDS, strip } from './heat';
/**
 * Makes the light on top of a page move. Slow waves bend it as if it were seen through warm air, its cold edge breaks up into dots that melt into each other,
 * it bends at the rim of its card like thick glass, and a press or a logged set sends a ring through it.
 * It starts exactly as the still picture under it and comes to rest a while after the last touch, so a phone lying on a bench has nothing to do.
 * There is one canvas for the whole app: it moves to the field that is in front, and the others keep their still picture.
 */
export type Box = readonly [number, number, number, number];
/** Heat with a shape, lying in the field: the sets of a workout, or somebody at work. */
export type Figure = { /** The same shape has the same name. */ key: string; /** A grey picture, the brighter the hotter. */ image?: HTMLImageElement; /** Or its pixels, as many rows as columns. */ grid?: Uint8Array; /** Left, top, width and height in CSS pixels of the field it lies in, or nothing while there is no room for it. */ at: (field: HTMLElement) => Box | null; /** Below 1 lifts the dark parts of a picture. */ gamma?: number };
export type Light = { kind: 'picture'; src: HTMLImageElement; /** Where it lies, as shares of the field: left, top, width, height. */ at: (w: number, h: number) => Box } | { kind: 'heat'; ink: keyof typeof FIELDS; /** How hot it is at its foot. */ foot: number; /** How far it has sunk, as a share of the field. */ low: number; /** How bright, 0 to 1. */ dim: number; figure: Figure | null };
type Kind = Light['kind']; type Of<K extends Kind> = Extract<Light, { kind: K }>;
type Ring = { x: number; y: number; age: number; power: number };
const FPS = 30, /** Seconds of movement after the last touch. */ AWAKE = 14, RINGS = 3, /** Pixels drawn for one of CSS. */ SHARP = 1.6, CELL = 6.4;
const VERTEX = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
/** What both kinds of light share: the warm air, the rings, the rim of glass and the dots. `look` says how hot a place is and `ink` what colour that has. */
const shade = (own: string) => `precision highp float;
uniform vec2 size,span;uniform float t,amp,turn,edge,sharp;uniform vec4 ring[${RINGS}];
${own}
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
void main(){
 vec2 p=vec2(gl_FragCoord.x,size.y-gl_FragCoord.y)/size,q=p*span,all=span*412.,px=p*all;
 vec2 w=vec2(sin(q.y*2.6+t*.34+1.5*sin(q.x*1.9-t*.21)),sin(q.x*2.3-t*.29+1.4*sin(q.y*2.1+t*.25)));
 w+=.42*vec2(sin(q.y*5.3-t*.47+2.*w.y),sin(q.x*4.7+t*.41+2.*w.x));
 vec2 push=vec2(0.);float lit=0.;
 for(int i=0;i<${RINGS};i++){vec2 d=q-ring[i].xy;float far=length(d)+.001,off=(far-ring[i].z*1.15)*4.2,hit=exp(-off*off)*ring[i].w;push-=d/far*hit*.15;lit+=hit;}
 vec2 mid=px-all*.5,c=abs(mid)-all*.5+38.,m=max(c,0.);
 float deep=38.-length(m)-min(max(c.x,c.y),0.),rim=1.-smoothstep(0.,22.,deep);rim*=rim*edge;
 vec2 side=sign(mid)*(length(m)>0.?normalize(m):c.x>c.y?vec2(1.,0.):vec2(0.,1.)),bend=-side*rim*30./all;
 vec3 rgb;float h;look(p+bend,push,w,lit,rgb,h);
 vec2 g=mat2(.7071,-.7071,.7071,.7071)*px/${CELL.toFixed(1)}*6.2832;float pip=.5+.25*(cos(g.x)+cos(g.y)),soft=.95/(${CELL.toFixed(1)}*sharp),zone=(1.-smoothstep(.26,.45,h))*edge;
 rgb=mix(rgb,spot(h,rgb,smoothstep(-soft,soft,h-.055-.34*(1.-pip))),zone);
 if(rim>.01){vec3 r,b;float x;look(p+bend*1.4,push,w,lit,r,x);look(p+bend*.6,push,w,lit,b,x);rgb=mix(rgb,vec3(r.r,rgb.g,b.b),rim)*(1.+rim*.35);}
 gl_FragColor=vec4(rgb+(hash(gl_FragCoord.xy+fract(t))-.5)*.016,1.);
}`;
const FRAGMENT: Record<Kind, string> = {
	picture: shade(`uniform vec4 boxA,boxB;uniform sampler2D a,b;
vec3 light(sampler2D pic,vec4 box,vec2 p){return texture2D(pic,clamp((p-box.xy)/box.zw,.004,.996)).rgb;}
void look(vec2 p,vec2 push,vec2 w,float lit,out vec3 rgb,out float h){p+=(w*.115*amp+push)/span;rgb=mix(light(a,boxA,p),light(b,boxB,p),turn)*(1.+lit*.75+.1*amp*w.x*w.y);h=max(rgb.r,max(rgb.g,rgb.b));}
vec3 spot(float h,vec3 rgb,float on){return rgb*mix(.35,1.3,on);}`),
	heat: shade(`uniform vec4 boxA,boxB;uniform vec3 set;uniform vec2 figs,gam;uniform float show;uniform sampler2D a,b,inkA,inkB;
float figure(sampler2D pic,vec4 box,float gamma,vec2 p){vec2 f=(p-box.xy)/box.zw,in_=step(0.,f)*step(f,vec2(1.));return in_.x*in_.y*pow(texture2D(pic,f).r,gamma)*smoothstep(0.,.3,show*1.75-length(f-.5)*2.);}
vec3 tone(float h){vec2 at=vec2(clamp(h,.002,.998),.5);return mix(texture2D(inkA,at).rgb,texture2D(inkB,at).rgb,turn)*set.z;}
void look(vec2 p,vec2 push,vec2 w,float lit,out vec3 rgb,out float h){
 vec2 s=p+(w*.02*amp+push*.5)/span;float f=0.;
 if(figs.x>0.)f+=figure(a,boxA,gam.x,s)*(1.-turn)*figs.x;if(figs.y>0.)f+=figure(b,boxB,gam.y,s)*turn*figs.y;
 p+=push/span;float y=p.y-set.y+amp*(.055*w.y+.045*w.x),x=p.x,far=max(0.,1.02-y-.06*sin(x*3.4+.8)-.03*sin(x*6.1-y*4.+2.))/.45;
 float base=min(1.,set.x*exp(-pow(far,1.7))*(1.+.17*sin(x*2.3-y*5.+1.)+.1*amp*w.x*w.y));
 h=1.-(1.-base)*(1.-min(f,1.));h=min(1.,h+lit*(.07+.3*h));rgb=tone(h);}
vec3 spot(float h,vec3 rgb,float on){return mix(tone(h*.55)*.6,tone(h*1.12+.09),on);}`)
};
type Spot = { node: HTMLElement; light: () => Light | null; seen: boolean; stop: () => void };
type Program = { it: WebGLProgram; at: (name: string) => WebGLUniformLocation | null };
const spots: Spot[] = [];
let canvas: HTMLCanvasElement | null = null, gl: WebGLRenderingContext | null = null, broken = false, programs: Partial<Record<Kind, Program>> = {};
/** Shapes of workouts come and go, so only the last few are kept. */
const textures = new Map<object | string, WebGLTexture>(), SHAPES = 12;
let rings: Ring[] = [], time = 20, amp = 0, pace = 0, last = 0, touched = 0, timer: ReturnType<typeof setTimeout> | 0 = 0, frame = 0, scrolled = 0, box = [0, 0], /** How much of a figure has come up. */ shown = 0;
/** What is shown, and what it is turning into. */
let from: Light | null = null, goal: Light | null = null, turn = 1, lies: [Box, Box] = [[0, 0, 1, 1], [0, 0, 1, 1]], set = [0, 0, 1];
/** Whether the processor does the work of a graphics card. */
export function software(g: WebGLRenderingContext) { const card = g.getExtension('WEBGL_debug_renderer_info'); return /swiftshader|llvmpipe|softpipe|software|basic render/i.test(String(g.getParameter(card ? card.UNMASKED_RENDERER_WEBGL : g.RENDERER))); }
/** Without a graphics card the processor would draw every frame and the page would wait for it, so there, and where someone asks for less movement, the light is a picture. */
let weak = false;
const still = () => weak || calm();
/** A phone or a computer that cannot keep up gets a coarser picture. */
let detail = 1, late = 0, due = 0, looked = 0;

function begin(): boolean {
	if (gl && !gl.isContextLost()) return true;
	if (broken || typeof document === 'undefined') return false;
	canvas ??= Object.assign(document.createElement('canvas'), { className: 'alive' }); canvas.setAttribute('aria-hidden', 'true');
	const made = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'low-power' });
	if (!made) { broken = true; return false; }
	textures.clear(); programs = {}; gl = made;
	weak = software(made);
	made.bindBuffer(made.ARRAY_BUFFER, made.createBuffer()); made.bufferData(made.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), made.STATIC_DRAW); made.enableVertexAttribArray(0); made.vertexAttribPointer(0, 2, made.FLOAT, false, 0, 0);
	made.pixelStorei(made.UNPACK_ALIGNMENT, 1);
	return true;
}
function program(kind: Kind): Program | null {
	const g = gl!; if (programs[kind]) return programs[kind];
	const part = (type: number, text: string) => { const s = g.createShader(type)!; g.shaderSource(s, text); g.compileShader(s); return s; }, it = g.createProgram()!;
	g.attachShader(it, part(g.VERTEX_SHADER, VERTEX)); g.attachShader(it, part(g.FRAGMENT_SHADER, FRAGMENT[kind])); g.bindAttribLocation(it, 0, 'p'); g.linkProgram(it);
	if (!g.getProgramParameter(it, g.LINK_STATUS)) { broken = !g.isContextLost(); return null; }
	const known = new Map<string, WebGLUniformLocation | null>();
	return programs[kind] = { it, at: (name) => { if (!known.has(name)) known.set(name, g.getUniformLocation(it, name)); return known.get(name)!; } };
}
/** Whether light can move here at all. Where it cannot, a figure needs another way to be seen. */
export const canShine = () => begin();
function texture(g: WebGLRenderingContext, name: object | string, unit: number, fill: () => void) {
	let hit = textures.get(name); g.activeTexture(g.TEXTURE0 + unit);
	if (hit) { if (typeof name === 'string') { textures.delete(name); textures.set(name, hit); } return g.bindTexture(g.TEXTURE_2D, hit); }
	hit = g.createTexture()!; g.bindTexture(g.TEXTURE_2D, hit); fill();
	for (const [key, value] of [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR]]) g.texParameteri(g.TEXTURE_2D, key, value);
	textures.set(name, hit);
	const shapes = [...textures.keys()].filter((key) => typeof key === 'string' && key[0] === '#'); if (shapes.length > SHAPES) { g.deleteTexture(textures.get(shapes[0])!); textures.delete(shapes[0]); }
}
const picture = (g: WebGLRenderingContext, unit: number, pic: HTMLImageElement) => texture(g, pic, unit, () => g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, pic));
const ink = (g: WebGLRenderingContext, unit: number, name: keyof typeof FIELDS) => texture(g, name, unit, () => g.texImage2D(g.TEXTURE_2D, 0, g.RGB, 256, 1, 0, g.RGB, g.UNSIGNED_BYTE, strip(name)));
function shape(g: WebGLRenderingContext, unit: number, figure: Figure | null) {
	if (!figure) return texture(g, 'none', unit, () => g.texImage2D(g.TEXTURE_2D, 0, g.LUMINANCE, 1, 1, 0, g.LUMINANCE, g.UNSIGNED_BYTE, new Uint8Array(1)));
	const { image, grid } = figure, n = grid ? Math.sqrt(grid.length) : 0;
	texture(g, image ?? `#${figure.key}`, unit, () => image ? g.texImage2D(g.TEXTURE_2D, 0, g.LUMINANCE, g.LUMINANCE, g.UNSIGNED_BYTE, image) : g.texImage2D(g.TEXTURE_2D, 0, g.LUMINANCE, n, n, 0, g.LUMINANCE, g.UNSIGNED_BYTE, grid!));
}
const missing = (light: Light) => { const pic = light.kind === 'picture' ? light.src : light.figure?.image; return !pic || (pic.complete && pic.naturalWidth > 0) ? null : pic; };
function draw() {
	const g = gl!, [w, h] = box, k = Math.min(SHARP, devicePixelRatio || 1, 1500 / Math.max(w, h, 1)) * detail, cw = Math.max(2, Math.round(w * k)), ch = Math.max(2, Math.round(h * k));
	if (!w || !from || !goal || g.isContextLost()) return;
	const use = program(goal.kind); if (!use) return;
	if (canvas!.width !== cw || canvas!.height !== ch) { canvas!.width = cw; canvas!.height = ch; }
	g.viewport(0, 0, cw, ch); g.useProgram(use.it);
	const fixed = still(), one = (name: string, value: number) => g.uniform1f(use.at(name), value), a = from, b = goal;
	g.uniform2f(use.at('size'), cw, ch); g.uniform2f(use.at('span'), w / 412, h / 412); one('t', time); one('amp', amp); one('turn', turn); one('edge', fixed ? 1 : Math.min(1, amp * 1.5)); one('sharp', k);
	g.uniform4fv(use.at('ring'), Array.from({ length: RINGS }, (_, i) => rings[i] ? [rings[i].x, rings[i].y, rings[i].age, rings[i].power * Math.exp(-rings[i].age * 2)] : [0, 0, 0, 0]).flat());
	g.uniform1i(use.at('a'), 0); g.uniform1i(use.at('b'), 1); g.uniform4fv(use.at('boxA'), lies[0]); g.uniform4fv(use.at('boxB'), lies[1]);
	if (a.kind === 'picture' && b.kind === 'picture') { picture(g, 0, a.src); picture(g, 1, b.src); }
	else if (a.kind === 'heat' && b.kind === 'heat') {
		shape(g, 0, a.figure); shape(g, 1, b.figure); ink(g, 2, a.ink); ink(g, 3, b.ink);
		g.uniform1i(use.at('inkA'), 2); g.uniform1i(use.at('inkB'), 3); g.uniform3fv(use.at('set'), set); one('show', fixed ? 1 : shown);
		g.uniform2f(use.at('figs'), +(!!a.figure && lies[0][2] < 90), +(!!b.figure && lies[1][2] < 90)); g.uniform2f(use.at('gam'), a.figure?.gamma ?? 1, b.figure?.gamma ?? 1);
	}
	g.drawArrays(g.TRIANGLES, 0, 3);
}
/** Where a light or its figure lies, as shares of the field. Far away stands for nowhere. */
function lie(light: Light): Box {
	const [w, h] = box; if (light.kind === 'picture') return light.at(w, h);
	const at = canvas?.parentElement && light.figure?.at(canvas.parentElement); return at && at[2] > 1 && w ? [at[0] / w, at[1] / h, at[2] / w, at[3] / h] : [0, 0, 99, 99];
}
const values = (light: Light) => light.kind === 'heat' ? [light.foot, light.low, light.dim] : [0, 0, 1];
/** A field that changes its size takes its light along at once. */
function measure(node: HTMLElement) { box = [node.clientWidth, node.clientHeight]; if (from && goal) lies = [lie(from), lie(goal)]; }
const ease = (dt: number, speed: number) => 1 - Math.exp(-dt * speed);
function step(now: number) {
	frame = 0;
	const spot = spots[spots.length - 1];
	if (!spot?.seen || document.hidden || !gl || gl.isContextLost() || !goal) return;
	// A scroll gets the whole of every frame, and a sheet covers the field.
	if (now - scrolled < 140 || (document.querySelector('dialog[open]') && !canvas!.closest('dialog'))) { last = now; due = 0; return later(160); }
	const dt = Math.max(0, Math.min(.1, (now - last) / 1000)); last = now;
	if (due) { late += ((now - due > 16 ? 1 : 0) - late) * .12; if (late > .6 && detail > .3) { detail *= .7; late = 0; } }
	const awake = now - touched < AWAKE * 1000;
	pace += ((awake ? 1 : 0) - pace) * ease(dt, awake ? 2.4 : .9); time += dt * pace * 1.25; amp += (1 - amp) * ease(dt * pace, 1.1); shown = Math.min(1, shown + dt / .95);
	if (turn < 1) { turn = Math.min(1, turn + dt / .5); if (turn === 1) { from = goal; lies[0] = lies[1]; } }
	const by = ease(dt, 4), to = values(goal); set = set.map((n, i) => n + (to[i] - n) * by); if (goal.kind === 'picture') { const at = goal.at(box[0], box[1]); lies[1] = lies[1].map((n, i) => n + (at[i] - n) * by) as unknown as Box; if (from === goal) lies[0] = lies[1]; }
	// A figure finds its place once what is written around it has found its own.
	if (goal.kind === 'heat' && goal.figure && (lies[1][2] > 90 || ++looked % 20 === 0)) { lies[1] = lie(goal); if (from === goal) lies[0] = lies[1]; if (lies[1][2] > 90) shown = 0; }
	rings = rings.filter((ring) => (ring.age += dt) < 2.2);
	draw();
	if (awake || pace > .015 || turn < 1 || shown < 1 || rings.length) { later(1000 / FPS - 3); due = now + 1000 / FPS; } else due = 0;
}
function later(ms: number) { if (!timer && !frame) timer = setTimeout(() => { timer = 0; frame ||= requestAnimationFrame(step); }, ms); }
function wake(after = 0) { if (!spots.length || still()) return; touched = performance.now(); if (!timer && !frame) { last = touched + after; due = 0; later(after); } }

/** The newest field gets the canvas, and shows the very picture that was there without it. */
function seat() {
	const spot = spots[spots.length - 1], light = spot?.light();
	if (!spot || !light) { canvas?.remove(); return; }
	if (broken) return;
	const wait = missing(light);
	if (wait) { void wait.decode().then(() => { if (spots[spots.length - 1] === spot) seat(); }, () => undefined); return; }
	if (!begin()) return;
	const fresh = canvas!.parentElement !== spot.node;
	if (fresh || goal?.kind !== light.kind) { if (fresh) spot.node.append(canvas!); amp = 0; shown = 0; rings = []; from = goal = light; turn = 1; set = values(light); }
	// A page that is still being put together gets the whole phone to itself.
	measure(spot.node); draw(); wake(300);
	if (still()) setTimeout(() => { if (spots[spots.length - 1] === spot) { measure(spot.node); draw(); } }, 120);
}
/** Puts moving light into an element. Returns how to say that the light is another one, and how to stop. */
export function alive(node: HTMLElement, light: () => Light | null) {
	const sizes = new ResizeObserver(() => { if (spots[spots.length - 1] === spot) { if (canvas?.parentElement === node) { measure(node); draw(); } else seat(); } });
	const eyes = new IntersectionObserver(([entry]) => { spot.seen = entry.isIntersecting; if (spot.seen && !still() && !timer && !frame) { last = performance.now(); due = 0; later(0); } });
	const spot: Spot = { node, light, seen: true, stop: () => { sizes.disconnect(); eyes.disconnect(); } };
	const same = (a: Light, b: Light) => a.kind === 'picture' ? b.kind === 'picture' && a.src === b.src : b.kind === 'heat' && a.ink === b.ink && a.figure?.key === b.figure?.key;
	spots.push(spot); sizes.observe(node); eyes.observe(node); listen(); seat();
	return {
		change() {
			if (spots[spots.length - 1] !== spot) return;
			const next = light();
			if (!next || canvas?.parentElement !== node || !goal || goal.kind !== next.kind || missing(next)) return seat();
			if (!same(goal, next)) { if (turn >= .5) { from = goal; lies[0] = lies[1]; } goal = next; lies[1] = lie(next); turn = still() ? 1 : 0; if (still()) { from = next; lies[0] = lies[1]; } } else { if (from === goal) from = next; goal = next; if (next.kind === 'heat') { lies[1] = lie(next); if (from === next) lies[0] = lies[1]; } }
			if (still()) { set = values(next); draw(); } else wake();
		},
		stop() { spot.stop(); spots.splice(spots.indexOf(spot), 1); if (canvas?.parentElement === node) canvas.remove(); if (spots.length) seat(); }
	};
}
/** A ring through the light, from a point on the screen or from its middle. Nothing happens when no field is in sight. */
export function pulse(power = 1, at?: { clientX: number; clientY: number }) {
	if (still() || !canvas?.isConnected) return;
	const view = canvas.getBoundingClientRect(); if (view.bottom < 0) return;
	rings = [{ x: ((at ? at.clientX - view.left : view.width / 2)) / 412, y: ((at ? at.clientY - view.top : view.height * .75)) / 412, age: 0, power }, ...rings].slice(0, RINGS);
	wake();
}
let listening = false;
function listen() {
	if (listening) return; listening = true;
	addEventListener('pointerdown', (e) => { wake(); if (canvas?.isConnected && (e.target as Element | null)?.closest?.('.sky, .lively')) pulse(.5, e); }, { passive: true });
	addEventListener('scroll', () => { scrolled = performance.now(); wake(); }, { passive: true, capture: true });
	document.addEventListener('visibilitychange', () => { if (!document.hidden) { wake(); } });
}
