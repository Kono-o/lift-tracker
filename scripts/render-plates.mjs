// Orthographic relief of three machined plates, screened once at build asset resolution.
import {createCanvas} from '@napi-rs/canvas';
import {writeFileSync} from 'node:fs';
const canvas=createCanvas(1200,960), c=canvas.getContext('2d');
let seed=913;
const random=()=> (seed=seed*16807%2147483647)/2147483647;
const {sin,cos,hypot,max,min,abs,sqrt}=Math;
const round=(a,b,r)=>hypot(max(a+r,0),max(b+r,0))+min(max(a,b)+r,0)-r;
function field(x,y,z) {
 const u=.844*x-.536*y, v=.536*x+.844*y;
 const h=.82*u+.572*z, r=hypot(.572*u-.82*z,v);
 const face=abs(h-.379*max(-1,min(1,Math.round(h/.379))));
 return min(round(abs(r-.939)-.061,face-.107,.026),
 round(abs(r-.51)-.413,face-.064,.023),
 round(abs(r-.228)-.107,face-.103,.02),
 round(abs(r-.147)-.026,face-.124,.009),
 round(abs(r-.759)-.013,face-.073,.009));
}
function tone(x,y) {
 let z=1.4;
 for(let i=0;i<80&&z>-1.4;i++){
  const d=field(x,y,z);
  if(d>.0003){z-=d;continue}
  const dx=field(x+.001,y,z)-d,dy=field(x,y+.001,z)-d,dz=field(x,y,z+.001)-d;
  const light=(-dx*.53-dy*.73+dz*.44)/hypot(dx,dy,dz);
  const ao=max(0,1-field(x-.06,y-.08,z+.12)/.15);
  return min(1,max(.06,.46-light*.48+ao*.34-.09*z));
 }
 return 0;
}
for(let j=0;j<120;j++)for(let i=0;i<150;i++){
 const x=8*i+4,y=8*j+4;
 const t=tone((x-600)/406,(y-480)/406);
 if(!t)continue;
 c.fillStyle='rgba(39,75,151,'+min(1,.34+t*.79+random()*.19)+')';
 c.beginPath(); c.arc(x,y,Math.sqrt(t)*4.74*(.86+random()*.24),0,Math.PI*2);c.fill();
}
writeFileSync('static/plates.webp',canvas.toBuffer('image/webp', 88));
