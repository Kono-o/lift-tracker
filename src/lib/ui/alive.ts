import { calm } from './heat';
/**
 * Makes the light on top of a page move. The still picture of the field is bent a little by slow waves, as if seen through warm air, and a press or a logged set sends a ring through it.
 * It starts exactly as the still picture, is drawn at a fraction of the size of the screen, and comes to rest a while after the last touch, so a phone lying on a bench has nothing to do.
 * There is one canvas for the whole app: it moves to the field that is in front, and the others keep their still picture.
 */
export type Light = { /** The picture. */ src: HTMLImageElement; /** Where it lies in the field, as shares of the field: left, top, width, height. */ at: (w: number, h: number) => readonly [number, number, number, number]; flip: boolean; /** 0 to 1. */ dim: number };
type Ring = { x: number; y: number; age: number; power: number };
const FPS = 30, /** Seconds of movement after the last touch. */ AWAKE = 14, RINGS = 3;
const VERTEX = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FRAGMENT = `precision highp float;
uniform vec2 size,span;uniform float t,amp,turn;uniform vec4 boxA,boxB;uniform vec2 setA,setB;uniform vec4 ring[${RINGS}];uniform sampler2D a,b;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec3 light(sampler2D pic,vec4 box,vec2 set,vec2 p){p=(p-box.xy)/box.zw;if(set.x>.5)p.x=1.-p.x;return texture2D(pic,clamp(p,.004,.996)).rgb*set.y;}
void main(){
 vec2 p=vec2(gl_FragCoord.x,size.y-gl_FragCoord.y)/size,q=p*span;
 vec2 w=vec2(sin(q.y*2.6+t*.34+1.5*sin(q.x*1.9-t*.21)),sin(q.x*2.3-t*.29+1.4*sin(q.y*2.1+t*.25)));
 w+=.42*vec2(sin(q.y*5.3-t*.47+2.*w.y),sin(q.x*4.7+t*.41+2.*w.x));
 vec2 move=w*.115*amp;float lit=0.;
 for(int i=0;i<${RINGS};i++){vec2 d=q-ring[i].xy;float far=length(d)+.001,edge=(far-ring[i].z*1.15)*4.2,hit=exp(-edge*edge)*ring[i].w;move-=d/far*hit*.17;lit+=hit;}
 p+=move/span;
 vec3 c=mix(light(a,boxA,setA,p),light(b,boxB,setB,p),turn);
 c*=1.+lit*.75+.1*amp*w.x*w.y;
 gl_FragColor=vec4(c+(hash(gl_FragCoord.xy+fract(t))-.5)*.016,1.);
}`;
type Spot = { node: HTMLElement; light: () => Light | null; seen: boolean; stop: () => void };
const spots: Spot[] = [];
let canvas: HTMLCanvasElement | null = null, gl: WebGLRenderingContext | null = null, broken = false, places: Record<string, WebGLUniformLocation | null> = {};
const textures = new Map<HTMLImageElement, WebGLTexture>();
let rings: Ring[] = [], time = 20, amp = 0, pace = 0, last = 0, touched = 0, timer: ReturnType<typeof setTimeout> | 0 = 0, frame = 0, scrolled = 0, box = [0, 0];
/** What is shown, and what it is turning into. */
let from: Light | null = null, goal: Light | null = null, turn = 1, dims = [1, 1], lies: [number[], number[]] = [[], []];

function begin(): boolean {
	if (gl && !gl.isContextLost()) return true;
	if (broken || typeof document === 'undefined') return false;
	canvas ??= Object.assign(document.createElement('canvas'), { className: 'alive' }); canvas.setAttribute('aria-hidden', 'true');
	const made = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'low-power' });
	if (!made) { broken = true; return false; }
	textures.clear(); gl = made;
	const part = (kind: number, text: string) => { const s = made.createShader(kind)!; made.shaderSource(s, text); made.compileShader(s); return s; }, program = made.createProgram()!;
	made.attachShader(program, part(made.VERTEX_SHADER, VERTEX)); made.attachShader(program, part(made.FRAGMENT_SHADER, FRAGMENT)); made.bindAttribLocation(program, 0, 'p'); made.linkProgram(program);
	if (!made.getProgramParameter(program, made.LINK_STATUS)) { broken = !made.isContextLost(); gl = null; return false; }
	made.useProgram(program); made.bindBuffer(made.ARRAY_BUFFER, made.createBuffer()); made.bufferData(made.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), made.STATIC_DRAW); made.enableVertexAttribArray(0); made.vertexAttribPointer(0, 2, made.FLOAT, false, 0, 0);
	places = Object.fromEntries(['size', 'span', 't', 'amp', 'turn', 'boxA', 'boxB', 'setA', 'setB', 'ring', 'a', 'b'].map((name) => [name, made.getUniformLocation(program, name)]));
	return true;
}
function texture(g: WebGLRenderingContext, pic: HTMLImageElement) {
	let hit = textures.get(pic);
	if (!hit) {
		hit = g.createTexture()!; g.bindTexture(g.TEXTURE_2D, hit); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, 0); g.texImage2D(g.TEXTURE_2D, 0, g.RGB, g.RGB, g.UNSIGNED_BYTE, pic);
		for (const [key, value] of [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR]]) g.texParameteri(g.TEXTURE_2D, key, value);
		textures.set(pic, hit);
	}
	return hit;
}
function draw() {
	const g = gl!, [w, h] = box, k = Math.min(.42, 340 / Math.max(w, h, 1)), cw = Math.max(2, Math.round(w * k)), ch = Math.max(2, Math.round(h * k));
	if (!w || !from || !goal) return;
	if (canvas!.width !== cw || canvas!.height !== ch) { canvas!.width = cw; canvas!.height = ch; }
	g.viewport(0, 0, cw, ch);
	g.activeTexture(g.TEXTURE0); g.bindTexture(g.TEXTURE_2D, texture(g, from.src)); g.activeTexture(g.TEXTURE1); g.bindTexture(g.TEXTURE_2D, texture(g, goal.src));
	g.uniform1i(places.a, 0); g.uniform1i(places.b, 1); g.uniform2f(places.size, cw, ch); g.uniform2f(places.span, w / 412, h / 412); g.uniform1f(places.t, time); g.uniform1f(places.amp, amp); g.uniform1f(places.turn, turn);
	g.uniform4fv(places.boxA, lies[0]); g.uniform4fv(places.boxB, lies[1]); g.uniform2f(places.setA, +from.flip, dims[0]); g.uniform2f(places.setB, +goal.flip, dims[1]);
	g.uniform4fv(places.ring, Array.from({ length: RINGS }, (_, i) => rings[i] ? [rings[i].x, rings[i].y, rings[i].age, rings[i].power * Math.exp(-rings[i].age * 2)] : [0, 0, 0, 0]).flat());
	g.drawArrays(g.TRIANGLES, 0, 3);
}
/** A field that changes its size takes its light along at once. */
function measure(node: HTMLElement) { box = [node.clientWidth, node.clientHeight]; if (from && goal) lies = [[...from.at(box[0], box[1])], [...goal.at(box[0], box[1])]]; }
const ease = (dt: number, speed: number) => 1 - Math.exp(-dt * speed);
function step(now: number) {
	frame = 0;
	const spot = spots[spots.length - 1];
	if (!spot?.seen || document.hidden || !gl || gl.isContextLost()) return;
	// A scroll gets the whole of every frame, and a sheet covers the field.
	if (now - scrolled < 140 || (document.querySelector('dialog[open]') && !canvas!.closest('dialog'))) { last = now; return later(160); }
	const dt = Math.max(0, Math.min(.1, (now - last) / 1000)); last = now;
	const awake = now - touched < AWAKE * 1000;
	pace += ((awake ? 1 : 0) - pace) * ease(dt, awake ? 2.4 : .9); time += dt * pace * 1.25; amp += (1 - amp) * ease(dt * pace, .8);
	if (turn < 1) { turn = Math.min(1, turn + dt / .55); if (turn === 1) from = goal; }
	const by = ease(dt, 4), to = goal!.at(box[0], box[1]); dims[1] += (goal!.dim - dims[1]) * by; lies[1] = to.map((n, i) => lies[1][i] + (n - lies[1][i]) * by); if (from === goal) { dims[0] = dims[1]; lies[0] = lies[1]; }
	rings = rings.filter((ring) => (ring.age += dt) < 2.2);
	draw();
	if (awake || pace > .015 || turn < 1 || rings.length) later(1000 / FPS - 3);
}
function later(ms: number) { if (!timer && !frame) timer = setTimeout(() => { timer = 0; frame ||= requestAnimationFrame(step); }, ms); }
function wake(after = 0) { if (!spots.length || calm()) return; touched = performance.now(); if (!timer && !frame) { last = touched + after; later(after); } }

/** The newest field gets the canvas, and shows the very picture that was there without it. */
function seat() {
	const spot = spots[spots.length - 1], light = spot?.light();
	if (!spot || !light) { canvas?.remove(); return; }
	if (calm() || broken) return;
	if (!light.src.complete || !light.src.naturalWidth) { void light.src.decode().then(() => { if (spots[spots.length - 1] === spot) seat(); }, () => undefined); return; }
	if (!begin()) return;
	if (canvas!.parentElement !== spot.node) { spot.node.append(canvas!); amp = 0; rings = []; from = goal = light; turn = 1; dims = [light.dim, light.dim]; }
	// A page that is still being put together gets the whole phone to itself.
	measure(spot.node); draw(); wake(300);
}
/** Puts moving light into an element. Returns how to say that the light is another one, and how to stop. */
export function alive(node: HTMLElement, light: () => Light | null) {
	const sizes = new ResizeObserver(() => { if (spots[spots.length - 1] === spot) { if (canvas?.parentElement === node) { measure(node); draw(); } else seat(); } });
	const eyes = new IntersectionObserver(([entry]) => { spot.seen = entry.isIntersecting; if (spot.seen && !timer && !frame) { last = performance.now(); later(0); } });
	const spot: Spot = { node, light, seen: true, stop: () => { sizes.disconnect(); eyes.disconnect(); } };
	spots.push(spot); sizes.observe(node); eyes.observe(node); listen(); seat();
	return {
		change() {
			if (spots[spots.length - 1] !== spot) return;
			const next = light();
			if (!next || canvas?.parentElement !== node) return seat();
			if (goal && (goal.src !== next.src || goal.flip !== next.flip)) { from = turn < .5 ? from : goal; if (turn >= .5) { dims[0] = dims[1]; lies[0] = lies[1]; } goal = next; turn = 0; dims[1] = next.dim; lies[1] = [...next.at(box[0], box[1])]; } else { if (from === goal) from = next; goal = next; }
			wake();
		},
		stop() { spot.stop(); spots.splice(spots.indexOf(spot), 1); if (canvas?.parentElement === node) canvas.remove(); if (spots.length) seat(); }
	};
}
/** A ring through the light, from a point on the screen or from its middle. Nothing happens when no field is in sight. */
export function pulse(power = 1, at?: { clientX: number; clientY: number }) {
	if (calm() || !canvas?.isConnected) return;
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
