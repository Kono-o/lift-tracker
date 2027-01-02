import { calm, clamp, FAMILIES, type Family } from './heat';
/**
 * A slow field of heat behind the few things that matter. It is drawn from numbers: each peak is one lift, one night, one week.
 * A small WebGL picture, stretched smooth by the browser. Stops while nobody can see it.
 */
const VERTEX = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
const FRAGMENT = `precision highp float;
uniform vec2 size;uniform float t,warm,count,seed;uniform float peaks[12];uniform vec3 ramp[6];
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return noise(p)*.62+noise(p*2.03+7.1)*.27+noise(p*4.1+3.7)*.11;}
float peak(float x){x=clamp(x,0.,1.)*count-.5;float v=0.,w=0.;for(int i=0;i<12;i++){if(float(i)>=count)break;float d=x-float(i),k=exp(-d*d*1.5);v+=peaks[i]*k;w+=k;}return v/max(w,.001);}
vec3 tone(float v){v=clamp(v,0.,1.);vec3 c=mix(ramp[0],ramp[1],clamp(v/.2,0.,1.));c=mix(c,ramp[2],clamp((v-.17)/.3,0.,1.));c=mix(c,ramp[3],clamp((v-.43)/.26,0.,1.));c=mix(c,ramp[4],clamp((v-.63)/.24,0.,1.));return mix(c,ramp[5],clamp((v-.83)/.17,0.,1.));}
void main(){
 vec2 uv=gl_FragCoord.xy/size;float wide=size.x/size.y;vec2 q=vec2(uv.x*max(wide,.6),uv.y);
 float s=t*.05;
 vec2 w=vec2(fbm(q*1.5+vec2(seed,-s*1.6)),fbm(q*1.3+vec2(seed+9.2,s)))-.5;
 float x=uv.x+w.x*.42,y=uv.y+w.y*.34;
 float top=(.2+.74*peak(x))*(.5+.5*warm);
 float d=top-y;
 float body=smoothstep(-.16,.5,d);
 float fold=fbm(vec2(q.x*2.1+w.x*3.2+seed,q.y*.75-s*1.3+w.y*1.6));
 float crest=exp(-pow((d-.17)*4.6,2.));
 float v=body*(.1+.8*smoothstep(.08,.86,fold))+crest*.52*smoothstep(.3,.7,fold+w.y*.5);
 v*=mix(.34,1.08,warm);
 v*=smoothstep(-.35,.22,uv.y+w.x*.2)*.22+.78;
 vec3 c=tone(v)*smoothstep(0.,.05,v+.015);
 c+=(hash(gl_FragCoord.xy+fract(t))-.5)*.022;
 gl_FragColor=vec4(c,1.);
}`;
export type GlowState = { family: Family; /** One number from 0 to 1 for each thing the field stands for. */ peaks: number[]; /** How far it has warmed up, 0 to 1. */ warm: number; seed: number };
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

/** Starts drawing into a canvas. Returns a way to change what it shows and to stop, or null where WebGL is missing. */
export function startGlow(canvas: HTMLCanvasElement, first: GlowState) {
	const gl = canvas.getContext('webgl', { antialias: false, alpha: false, depth: false, powerPreference: 'low-power' });
	if (!gl) return null;
	const shader = (kind: number, text: string) => { const s = gl.createShader(kind)!; gl.shaderSource(s, text); gl.compileShader(s); return s; };
	const program = gl.createProgram()!;
	gl.attachShader(program, shader(gl.VERTEX_SHADER, VERTEX)); gl.attachShader(program, shader(gl.FRAGMENT_SHADER, FRAGMENT)); gl.linkProgram(program);
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
	gl.useProgram(program);
	gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
	const spot = gl.getAttribLocation(program, 'p'); gl.enableVertexAttribArray(spot); gl.vertexAttribPointer(spot, 2, gl.FLOAT, false, 0, 0);
	const u = (name: string) => gl.getUniformLocation(program, name), at = { size: u('size'), t: u('t'), warm: u('warm'), count: u('count'), seed: u('seed'), peaks: u('peaks[0]'), ramp: u('ramp[0]') };
	const still = calm();
	let want = first, now = { peaks: pad(first.peaks), warm: first.warm, ramp: FAMILIES[first.family].flatMap(rgb) };
	let frame = 0, last = 0, time = 40 + first.seed * 10, seen = true, over = false;
	function pad(list: number[]) { const some = list.length ? list.slice(0, 12) : [.6, .9, .5]; return Array.from({ length: 12 }, (_, i) => clamp(some[i] ?? 0)); }
	const count = () => Math.max(1, Math.min(12, want.peaks.length || 3));
	function draw() {
		gl!.viewport(0, 0, canvas.width, canvas.height);
		gl!.uniform2f(at.size, canvas.width, canvas.height); gl!.uniform1f(at.t, time); gl!.uniform1f(at.warm, now.warm); gl!.uniform1f(at.count, count()); gl!.uniform1f(at.seed, want.seed * 17);
		gl!.uniform1fv(at.peaks, now.peaks); gl!.uniform3fv(at.ramp, now.ramp); gl!.drawArrays(gl!.TRIANGLES, 0, 3);
	}
	/** Moves towards what is wanted, so a logged set warms the field instead of switching it. */
	function ease(by: number) {
		const to = pad(want.peaks), ramp = FAMILIES[want.family].flatMap(rgb);
		now = { peaks: now.peaks.map((n, i) => n + (to[i] - n) * by), warm: now.warm + (want.warm - now.warm) * by, ramp: now.ramp.map((n, i) => n + (ramp[i] - n) * by) };
	}
	function run(ms: number) {
		if (over || !seen || document.hidden) { frame = 0; return; }
		frame = requestAnimationFrame(run);
		if (ms - last < 40) return;
		const dt = Math.min(.1, (ms - last) / 1000); last = ms; time += dt; ease(1 - Math.exp(-dt * 2.6)); draw();
	}
	const wake = () => { if (still) { ease(1); draw(); } else if (!frame && !over) { last = performance.now(); frame = requestAnimationFrame(run); } };
	const fit = () => { const box = canvas.getBoundingClientRect(), k = Math.min(1, 300 / Math.max(box.width, box.height, 1)); canvas.width = Math.max(2, Math.round(box.width * k)); canvas.height = Math.max(2, Math.round(box.height * k)); draw(); };
	const sizes = new ResizeObserver(fit), eyes = new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; if (seen) wake(); });
	sizes.observe(canvas); eyes.observe(canvas); document.addEventListener('visibilitychange', wake);
	fit(); wake();
	return {
		show(next: GlowState) { want = next; wake(); },
		stop() { over = true; cancelAnimationFrame(frame); sizes.disconnect(); eyes.disconnect(); document.removeEventListener('visibilitychange', wake); gl.getExtension('WEBGL_lose_context')?.loseContext(); }
	};
}
