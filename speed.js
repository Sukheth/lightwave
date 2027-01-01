/* Lightwave optical test. Coordinates are in a fixed 2560 x 1536 pattern. */
(() => {
'use strict';
const transfer=!!globalThis.Burst;
const W=2560,H=1536, cols=10, rows=6;
const modes=[
 ['Binary · 8 px',8,1],['Binary · 7 px',7,1],['Binary · 6 px',6,1],
 ['Binary · 5 px',5,1],['Binary · 4 px',4,1],['Four shades · 8 px',8,2],
 ['Four shades · 6 px',6,2]
];
const levels=[[0,255],[0,85,255,170]];
const palette = [1,2,3].map(bits=>Array.from({length:1<<bits},(_,i)=>{
 const rgb=bits===3?[i&1?240:15,i&2?240:15,i&4?240:15]:Array(3).fill(levels[bits-1][i]);
 return (255<<24)|(rgb[2]<<16)|(rgb[1]<<8)|rgb[0];
}));
// Use independent, repeatable binary test values for each logical cell.
function advance(x){x^=x<<13;x^=x>>>17;x^=x<<5;return x|0}
function seed(id,tile){return (Math.imul(id+1,0x9e3779b1)^Math.imul(tile+17,0x735a2d97))|1}
function crc(id){
 let n=id;
 for(let i=0;i<19;i++)n=(n>>>1)^((n&1)?0x8c:0);
 // Separate the new sweep from the earlier 2–8 px format.
 return (n^(transfer?0xcd:0x73))&255;
}
const starts=[103,903,1703], rates=[10,15,20,30,60];
let scratch;
function draw(canvas,mode,id,fps=10,payload){
 if(transfer&&(mode!==2||payload?.length!==8640))throw Error('Invalid optical payload');
 const [,p,bits]=modes[mode], nx=Math.floor(216/p),ny=Math.floor(192/p);
 if(canvas.width!==W||canvas.height!==H){canvas.width=W;canvas.height=H;}
 const c=canvas.getContext('2d',{alpha:false});
 c.imageSmoothingEnabled=false;
 c.fillStyle='#151515';c.fillRect(0,0,W,H);
 scratch??=document.createElement('canvas');
 if(scratch.width!==nx*cols||scratch.height!==ny*rows){
  scratch.width=nx*cols;scratch.height=ny*rows;
 }
 const s=scratch.getContext('2d'),frame=s.createImageData(scratch.width,scratch.height);
 const words=new Uint32Array(frame.data.buffer),colors=palette[bits-1];
 for(let ty=0;ty<rows;ty++)for(let tx=0;tx<cols;tx++){
  let r=seed(id,ty*cols+tx);
  for(let y=0;y<ny;y++){
   let k=(ty*ny+y)*scratch.width+tx*nx;
   for(let x=0;x<nx;x++){
    r=advance(r);
    const bit=((ty*cols+tx)*ny+y)*nx+x;
    const data=payload?(payload[bit>>>3]>>>(bit&7))&1:0;
    words[k++]=colors[(r>>>(32-bits))^data];
   }
  }
 }
 s.putImageData(frame,0,0);
 for(let ty=0;ty<rows;ty++)for(let tx=0;tx<cols;tx++){
  const x=80+240*tx,y=96+224*ty;
  c.drawImage(scratch,tx*nx,ty*ny,nx,ny,x+12,y+16,nx*p,ny*p);
  for(let i=0;i<4;i++){
   const v=i*85;
   c.fillStyle='rgb('+v+','+v+','+v+')';c.fillRect(x+24+48*i,y+2,46,12);
  }
 }
 c.fillStyle='#00ff73';
 for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++)c.fillRect(80+i*240-7,96+j*224-7,14,14);
 for(const x of [40,W-40])for(const y of [40,H-40])c.fillRect(x-26,y-26,52,52);
 // Three independent labels on each edge. Store the rate in each label
 // so runs are comparable even if the sender setting was not recorded.
 const value=(mode<<16)|(Math.max(0,rates.indexOf(fps))<<13)|(id&8191);
 const header=(value<<8)|crc(value);
 for(const y of [40,H-40])for(const x of starts){
  for(let i=0;i<29;i++){
   c.fillStyle=(i===0||(i>1&&((header>>>(28-i))&1)))?'white':'black';
   c.fillRect(x+i*26,y-24,26,48);
  }
 }
}
function homography([a,b,c,d]){
 const dx=b.x-c.x,dy=b.y-c.y,ex=d.x-c.x,ey=d.y-c.y,
 sx=a.x-b.x+c.x-d.x,sy=a.y-b.y+c.y-d.y,det=dx*ey-dy*ex;
 if(Math.abs(det)<1000)return null;
 const g=(sx*ey-sy*ex)/det,h=(sy*dx-sx*dy)/det;
 return (x,y)=>{
  const u=(x-40)/(W-80),v=(y-40)/(H-80),z=1+g*u+h*v;
  return {x:(a.x+(b.x*(1+g)-a.x)*u+(d.x*(1+h)-a.x)*v)/z,
   y:(a.y+(b.y*(1+g)-a.y)*u+(d.y*(1+h)-a.y)*v)/z};
 };
}
function analyze({data:pix,width:w,height:h,yuv},seen){
 // For planar frames the stride and visible rectangle were normalized
 // by VideoFrame.copyTo. Luminance already contains all payload data.
 const lum=yuv?i=>pix[yuv.y.offset+Math.floor(i/w)*yuv.y.stride+i%w]:i=>pix[4*i+1];
 function chromaMarker(i){
  const x=(i%w)>>1,y=Math.floor(i/w)>>1;
  const u=pix[yuv.u.offset+y*yuv.u.stride+x*yuv.step]-128;
  const v=pix[yuv.v.offset+y*yuv.v.stride+x*yuv.step]-128;
  return lum(i)>65&&v< -24&&u<15&&u>v+7;
 }
 // The green markers have a distinctive blue component, unlike the eight RGB symbols.
 function green(i){if(yuv)return chromaMarker(i/4);return pix[i+1]>72 && pix[i+1]-pix[i]>42 && pix[i+1]-pix[i+2]>22 && pix[i+2]-pix[i]>9}
 function centroid(cx,cy,r){
  let ax=0,ay=0,n=0;
  const xmin=Math.max(0,Math.round(cx-r)),xmax=Math.min(w-1,Math.round(cx+r));
  for(let y=Math.max(0,Math.round(cy-r));y<=Math.min(h-1,cy+r);y++)for(let x=xmin;x<=xmax;x++){
   if(green(4*(y*w+x))){ax+=x;ay+=y;n++;}
  }
  return n>=3?{x:ax/n,y:ay/n,n}:null;
 }
 const stride=Math.max(2,Math.floor(Math.min(w,h)/280));
 const corners=Array(4).fill(null);
 // Pick the largest solid marker in each quadrant. Score multiple scanlines
 // to reject small interior markers and accidental greens in the payload.
 for(let y=stride;y<h-stride;y+=stride){
  let first=-1;
  for(let x=0;x<w;x+=stride){
   if(green(4*(y*w+x))){if(first<0)first=x;continue;}
   if(first<0)continue;
   const len=x-first,m=Math.round((x+first-stride)/2);first=-1;
   if(len<stride*3||len>Math.min(w,h)*.09)continue;
   const q=y<h/2?(m<w/2?0:1):(m<w/2?3:2);
   if(corners[q]?.n>len*len*1.4)continue;
   const a=centroid(m,y,len*.85);
   if(a&&a.n>len*len*.45&&a.n>(corners[q]?.n||0))corners[q]=a;
  }
 }
 if(corners.some(o=>!o))return {reason:'corners',error:'Fit all four green corners in the camera.'};
 const points=corners.map(o=>centroid(o.x,o.y,Math.sqrt(o.n)*.85)||o);
 function gray(pt){
  return lum(Math.round(pt.y)*w+Math.round(pt.x));
 }
 // Sample a patch instead of relying on one potentially clipped pixel.
 function patch(map,x,y){
  const a=gray(map(x-4,y-7)),b=gray(map(x+4,y+7)),c=gray(map(x,y));
  return a+b+c-Math.min(a,b,c)-Math.max(a,b,c);
 }
 function header(map,x,y){
  const hi=patch(map,x+13,y),lo=patch(map,x+39,y);
  if(!(hi-lo>45))return -1;
  let v=0;
  for(let i=2;i<29;i++)v=v*2+(patch(map,x+13+i*26,y)>(lo+hi)/2?1:0);
  const value=v>>>8;
  return crc(value)===(v&255)&&(value>>>16)<modes.length&&((value>>>13)&7)<rates.length?value:-1;
 }
 let map,value=-1,split=false,copies=0;
 for(let k=0;k<4;k++){
  map=homography(points);
  if(map){
   const votes=new Map();
   for(const y of [40,H-40])for(const x of starts){
    const label=header(map,x,y);
    if(label>=0)votes.set(label,1+(votes.get(label)||0));
   }
   if(votes.size>1)split=true;
   // Don't merge two genuine frames. One damaged edge can be bypassed
   // if two independently checksummed copies agree elsewhere.
   if(votes.size===1){
    const [label,n]=votes.entries().next().value;
    if(n>=2){value=label;copies=n;break;}
   }
  }
  points.push(points.shift());
 }
 if(value<0)return split?{reason:'mixed',error:'Different frame numbers at the two edges.'}:
  {reason:'header',error:'Hold steady and keep the pattern centered.'};
 const id=value&8191,mode=value>>>16,[,p,bits]=modes[mode], nx=Math.floor(216/p),ny=Math.floor(192/p);
 if(transfer&&mode!==2)return {reason:'header',error:'Use the Burst sender on your laptop.'};
 const payload=transfer?new Uint8Array(8640):null;
 const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
 const pitch=Math.min(distance(points[0],points[1])/2480,distance(points[3],points[2])/2480,
  distance(points[0],points[3])/1456,distance(points[1],points[2])/1456);
 const coverage=(distance(points[0],points[1])+distance(points[2],points[3]))/(2*Math.max(w,h));
 const info={id,mode,copies,fps:rates[(value>>>13)&7],coverage,pixelsPerCell:p*pitch};
 // Same ID is never credited twice. Skip the costly full-resolution loop.
 if(seen?.(mode,id))return {...info,repeat:true};
 const grid=[];let anchors=0;
 for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++){
  const pt=map(80+i*240,96+j*224);
  const r=Math.max(4,Math.sqrt(points[0].n)*.35);
  const center=centroid(pt.x,pt.y,r);
  const found=center&&center.n>r*r*.12&&center.n<r*r*1.7;
  if(found)anchors++;
  grid.push(found?center:pt);
 }
 const errors=[0,0,0],clean=[0,0,0],tested=[0,0,0];
 let valid=0;
 for(let ty=0;ty<rows;ty++)for(let tx=0;tx<cols;tx++){
  const k=ty*(cols+1)+tx,A=grid[k],B=grid[k+1],C=grid[k+cols+2],D=grid[k+cols+1];
  // Carry the global perspective into each tile. Interpolating four
  // camera points linearly shifts the tile center under perspective.
  const base=map(80+tx*240+120,96+ty*224+112);
  const corners=[map(80+tx*240,96+ty*224),map(320+tx*240,96+ty*224),
   map(320+tx*240,320+ty*224),map(80+tx*240,320+ty*224)];
  const shiftX=base.x-corners.reduce((n,v)=>n+v.x,0)/4;
  const shiftY=base.y-corners.reduce((n,v)=>n+v.y,0)/4;
  const refs=[];
  for(let i=0;i<4;i++){
   let sum=0;
   for(const off of [-10,0,10])sum+=gray({x:A.x+(B.x-A.x)*(47+48*i+off)/240+(D.x-A.x)*8/224,y:A.y+(B.y-A.y)*(47+48*i+off)/240+(D.y-A.y)*8/224});
   refs.push(sum/3);
  }
  // Fall back to local black/white thresholds if a narrow calibration strip is lost.
  if(!(refs[3]-refs[0]>60)){refs[0]=12;refs[3]=243;}
  if(!(refs[1]>refs[0]+5&&refs[2]>refs[1]+5&&refs[3]>refs[2]+5)){
   refs[1]=(2*refs[0]+refs[3])/3;refs[2]=(refs[0]+2*refs[3])/3;
  }
  const low=(refs[0]+refs[1])/2,mid=(refs[1]+refs[2])/2,high=(refs[2]+refs[3])/2;
  let rnd=seed(id,ty*cols+tx),mask=0,n=0;
  for(let j=0;j<ny;j++){
   const v=(16+(j+.5)*p)/224, leftX=A.x+(D.x-A.x)*v,leftY=A.y+(D.y-A.y)*v,
   dx=(B.x+(C.x-B.x)*v-leftX)/240,dy=(B.y+(C.y-B.y)*v-leftY)/240;
   for(let i=0;i<nx;i++){
    const u=12+(i+.5)*p,fx=u/240;
    const x=leftX+u*dx+shiftX*4*fx*(1-fx),y=leftY+u*dy+shiftY*4*v*(1-v);
    const ix=Math.floor(x),iy=Math.floor(y),r=x-ix,t=y-iy;
    const row=yuv?yuv.y.stride:w*4,step=yuv?1:4;
    const idx=yuv?yuv.y.offset+iy*row+ix:4*(iy*w+ix)+1;
    const g=(1-t)*((1-r)*pix[idx]+r*pix[idx+step])+t*((1-r)*pix[idx+row]+r*pix[idx+row+step]);
    let decoded=g>mid?1:0;
    if(bits===2)decoded=(decoded<<1)|Number(g>=low&&g<high);
    rnd=advance(rnd);
    const diff=decoded^(rnd>>>(32-bits));
    if(payload){
     const bit=((ty*cols+tx)*ny+j)*nx+i;
     payload[bit>>>3]|=diff<<(bit&7);continue;
    }
    mask|=diff;n++;
    errors[0]+=diff&1;errors[1]+=(diff>>1)&1;errors[2]+=(diff>>2)&1;
    if(n===256||(j===ny-1&&i===nx-1)){
     for(let b=0;b<bits;b++){tested[b]+=n;if(!(mask&(1<<b)))clean[b]+=n}
     n=mask=0;
    }
   }
  }
  valid++;
 }
 return {...info,anchors,payload,clean:clean.slice(0,bits),tested:tested.slice(0,bits),errors:errors.slice(0,bits),corners:points,tiles:valid};
}
globalThis.Probe={modes,draw,analyze};
})();
