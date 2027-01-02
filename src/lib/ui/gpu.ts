import { calm } from './heat';
/**
 * One small WebGL context for every shaded picture on a page. Phones allow only a handful of contexts, so each picture is drawn
 * here in turn and copied to its own plain canvas. Nothing runs for pictures nobody can see.
 */
const SIDE = 1024, VERTEX = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
/** Helpers every picture can use: noise, a ramp of six colours and film grain. */
export const COMMON = `precision highp float;
uniform vec2 size;uniform float t;uniform vec3 ramp[6];
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.56;mat2 m=mat2(.8,.6,-.6,.8);for(int i=0;i<4;i++){v+=a*noise(p);p=m*p*2.04+3.1;a*=.46;}return v;}
vec3 tone(float v){v=clamp(v,0.,1.)*5.;vec3 c=mix(ramp[0],ramp[1],smoothstep(0.,1.,v));c=mix(c,ramp[2],smoothstep(.9,2.,v));c=mix(c,ramp[3],smoothstep(1.9,3.,v));c=mix(c,ramp[4],smoothstep(2.9,4.,v));return mix(c,ramp[5],smoothstep(3.9,5.,v));}
`;
type Gl = WebGLRenderingContext;
export type Uniforms = Record<string, number | readonly number[]>;
/** `step` moves the picture on and says whether it will change again on its own. */
export type Picture = { canvas: HTMLCanvasElement; shader: string; /** Longest side in pixels. */ detail: number; fps: number; step: (dt: number, size: [number, number]) => boolean; uniforms: () => Uniforms };
type Held = Picture & { seen: boolean; dirty: boolean; last: number; time: number };
let gl: Gl | null | undefined, frame = 0;
const programs = new Map<string, { program: WebGLProgram; at: Map<string, WebGLUniformLocation | null> }>(), held = new Set<Held>();
function context(): Gl | null {
	if (gl !== undefined && !gl?.isContextLost()) return gl ?? null;
	const canvas = document.createElement('canvas'); canvas.width = canvas.height = SIDE;
	gl = canvas.getContext('webgl', { antialias: false, alpha: true, premultipliedAlpha: true, depth: false, powerPreference: 'low-power' });
	programs.clear();
	if (!gl) return null;
	gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
	return gl;
}
function programOf(gl: Gl, text: string) {
	let hit = programs.get(text);
	if (!hit) {
		const shader = (kind: number, source: string) => { const s = gl.createShader(kind)!; gl.shaderSource(s, source); gl.compileShader(s); return s; };
		const program = gl.createProgram()!;
		gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX)); gl.attachShader(program, shader(gl.FRAGMENT_SHADER, COMMON + text)); gl.bindAttribLocation(program, 0, 'p'); gl.linkProgram(program);
		if (!gl.getProgramParameter(program, gl.LINK_STATUS)) { console.error(gl.getProgramInfoLog(program), gl.getAttachedShaders(program)?.map((s) => gl.getShaderInfoLog(s)).join('')); return null; }
		programs.set(text, hit = { program, at: new Map() });
	}
	gl.useProgram(hit.program); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
	return hit;
}
function draw(pic: Held): boolean {
	const gl = context(), made = gl && programOf(gl, pic.shader), { canvas } = pic;
	if (!gl || !made) return false;
	const set = (name: string, value: number | readonly number[]) => {
		const key = Array.isArray(value) && name !== 'size' ? `${name}[0]` : name;
		let at = made.at.get(key); if (at === undefined) made.at.set(key, at = gl.getUniformLocation(made.program, key));
		if (at == null) return;
		if (typeof value === 'number') gl.uniform1f(at, value); else if (name === 'size') gl.uniform2f(at, value[0], value[1]); else if (name === 'ramp') gl.uniform3fv(at, value as number[]); else gl.uniform1fv(at, value as number[]);
	};
	gl.viewport(0, 0, canvas.width, canvas.height); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
	set('size', [canvas.width, canvas.height]); set('t', pic.time);
	for (const [name, value] of Object.entries(pic.uniforms())) set(name, value);
	gl.drawArrays(gl.TRIANGLES, 0, 3);
	const ink = canvas.getContext('2d')!;
	ink.clearRect(0, 0, canvas.width, canvas.height); ink.drawImage(gl.canvas, 0, SIDE - canvas.height, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
	return true;
}
function run(now: number) {
	frame = 0;
	if (document.hidden) return;
	let more = false;
	for (const pic of held) {
		if (!pic.seen || !pic.dirty) continue;
		if (now - pic.last < 1000 / pic.fps - 2) { more = true; continue; }
		const dt = calm() ? 60 : Math.min(.1, (now - pic.last) / 1000); pic.last = now; if (!calm()) pic.time += dt;
		pic.dirty = pic.step(dt, [pic.canvas.width, pic.canvas.height]) && !calm(); draw(pic); more ||= pic.dirty;
	}
	if (more) frame = requestAnimationFrame(run);
}
const wake = () => { if (!frame && typeof document !== 'undefined' && !document.hidden) frame = requestAnimationFrame(run); };
/** Starts drawing. Returns null where there is no WebGL, and the plain colours underneath stay. */
export function paint(pic: Picture, seed = 0) {
	if (!context()) return null;
	const own: Held = { ...pic, seen: true, dirty: true, last: 0, time: 30 + seed * 40 };
	const fit = () => { const box = pic.canvas.getBoundingClientRect(), k = Math.min(window.devicePixelRatio || 1, pic.detail / Math.max(box.width, box.height, 1)); const w = Math.max(2, Math.min(SIDE, Math.round(box.width * k))), h = Math.max(2, Math.min(SIDE, Math.round(box.height * k))); if (w === pic.canvas.width && h === pic.canvas.height && own.last) return; pic.canvas.width = w; pic.canvas.height = h; own.dirty = true; wake(); };
	const sizes = new ResizeObserver(fit), eyes = new IntersectionObserver(([entry]) => { own.seen = entry.isIntersecting; wake(); }, { rootMargin: '60px' });
	held.add(own); fit(); sizes.observe(pic.canvas); eyes.observe(pic.canvas); document.addEventListener('visibilitychange', wake); wake();
	return { change() { own.dirty = true; wake(); }, stop() { held.delete(own); sizes.disconnect(); eyes.disconnect(); document.removeEventListener('visibilitychange', wake); } };
}
export const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
/** Moves numbers towards others, a share of the way. */
export const towards = (from: readonly number[], to: readonly number[], by: number) => to.map((n, i) => { const at = from[i] ?? 0; return at + (n - at) * by; });
export const far = (a: readonly number[], b: readonly number[]) => b.some((n, i) => Math.abs(n - (a[i] ?? 0)) > .002);
