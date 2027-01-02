import { clamp, FIELDS } from './heat';
import { paint, rgb, towards } from './gpu';
/**
 * Nine soft ellipses over near black, each a step warmer, like light through thick glass. They are placed on a page of 412 by 668
 * and stretched to whatever shape the field has. Blurring is done with numbers instead of a filter, so there are no bands and it costs next to nothing.
 */
const FIELD = `uniform float warm,flip;
vec3 c=vec3(0.);
void blob(vec2 p,vec2 at,vec2 r,float turn,float soft,vec3 ink,float n){
 at+=vec2(sin(t*.19+n*1.9),cos(t*.15+n*2.7))*vec2(20.,15.);turn+=sin(t*.11+n)*.07;
 p-=at;float a=cos(turn),b=sin(turn);p=vec2(a*p.x+b*p.y,a*p.y-b*p.x);
 float k=length(p/r),d=k<.001?-min(r.x,r.y):max(-min(r.x,r.y),k*(k-1.)/length(p/(r*r)));
 c=mix(c,ink,1./(1.+exp(1.702*d/soft)));
}
void main(){
 vec2 uv=gl_FragCoord.xy/size,p=vec2(mix(uv.x,1.-uv.x,flip)*412.,(1.-uv.y)*668.);
 p.y-=(1.-warm)*210.;
 c=ramp[0]*.035;
 blob(p,vec2(-15.,280.),vec2(115.,210.),0.,44.,ramp[0],0.);
 blob(p,vec2(230.,385.),vec2(210.,95.),-.42,46.,ramp[1],1.);
 blob(p,vec2(285.,335.),vec2(165.,85.),.49,44.,ramp[2],2.);
 blob(p,vec2(70.,480.),vec2(190.,100.),-.31,42.,ramp[2],3.);
 blob(p,vec2(400.,475.),vec2(130.,115.),.26,46.,ramp[2],4.);
 blob(p,vec2(315.,455.),vec2(165.,65.),-.66,42.,ramp[3],5.);
 blob(p,vec2(105.,595.),vec2(165.,75.),-.24,44.,ramp[3],6.);
 blob(p,vec2(315.,615.),vec2(165.,95.),-.14,44.,ramp[4],7.);
 blob(p,vec2(240.,670.),vec2(180.,60.),-.09,42.,ramp[5],8.);
 c*=.55+.45*warm;
 c+=(hash(gl_FragCoord.xy+fract(t)*7.)-.5)*.012;
 gl_FragColor=vec4(c,1.);
}`;
export type GlowState = { family: keyof typeof FIELDS; /** How far it has warmed up, 0 to 1. */ warm: number; flip: boolean };
/** Starts drawing into a canvas. Returns a way to change what it shows and to stop, or null where WebGL is missing. */
export function startGlow(canvas: HTMLCanvasElement, first: GlowState) {
	const inks = (state: GlowState) => FIELDS[state.family].flatMap(rgb);
	let want = first, now = [clamp(first.warm), +first.flip], ramp: number[] = inks(first);
	const pic = paint({ canvas, shader: FIELD, detail: 320, fps: 20,
		step(dt) { const by = 1 - Math.exp(-dt * 3); now = towards(now, [clamp(want.warm), +want.flip], by); ramp = towards(ramp, inks(want), by); return true; },
		uniforms: () => ({ warm: now[0], flip: now[1], ramp })
	});
	return pic && { show(next: GlowState) { want = next; pic.change(); }, stop: pic.stop };
}
