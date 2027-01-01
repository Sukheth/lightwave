(() => {
'use strict';
const $=id=>document.getElementById(id);
const text=(id,s)=>$(id).textContent=s;
const show=(id,on)=>$(id).hidden=!on;
const {modes,draw,analyze}=Probe;
const span=modes.length*3000;
let active=null, report=null, timer=0;
function tab(scan){
 stop();show('display',!scan);show('scan',scan);
 $('sender').setAttribute('aria-pressed',String(!scan));
 $('phone').setAttribute('aria-pressed',String(scan));
}
$('sender').onclick=()=>tab(false);$('phone').onclick=()=>tab(true);
function endPattern(){
 cancelAnimationFrame(timer);timer=0;show('stage',false);
 if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});
}
$('stage').onclick=endPattern;
addEventListener('keydown',e=>{if(e.key==='Escape')endPattern()});
document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement&&timer)endPattern();});
$('play').onclick=async()=>{
 show('stage',true);
 try{await $('stage').requestFullscreen()}catch{}
 if($('stage').hidden)return;
 const t0=performance.now(),fps=Number($('rate').value);
 let last=-1;
 function tick(t){
  const id=Math.floor(Math.max(0,t-t0)*fps/1000), mode=Math.floor(id/(3*fps))%modes.length;
  if(last!==id){
   draw($('pattern'),mode,id&8191,fps);last=id;
   text('label',modes[mode][0]+'  /  '+fps+' fps target  ·  Click to end');
  }
  timer=requestAnimationFrame(tick);
 }
 tick(t0);
};
function stop(){
 const s=active;active=null;
 if(s){
  s.stream?.getTracks().forEach(t=>t.stop());clearTimeout(s.limit);
  cancelAnimationFrame(s.raf);if(s.cb)$('view').cancelVideoFrameCallback?.(s.cb);
 }
 $('view').srcObject=null;show('options',true);show('live',false);
 document.body.classList.remove('active');
}
function fail(message){stop();text('warn',message)}
$('end').onclick=stop;
addEventListener('pagehide',()=>{stop();endPattern()});
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){
  if(active)fail('Scan stopped while the page was hidden. Start again.');
  if(timer)endPattern();
 }
});
const rate=b=>b>=1e6?(b/1e6).toFixed(2)+' Mbps':(b/1e3).toFixed(1)+' kbps';
const sum=arr=>arr.reduce((a,b)=>a+b,0);
const percent=n=>(n*100).toFixed(2)+'%';
function finish(s){
 if(active!==s)return;
 stop();
 const mean=(total,n)=>n?Number((total/n).toFixed(2)):null;
 const results=s.stats.map((item,i)=>({
  mode:modes[i][0],uniqueFrames:item.frames,
  pixelsPerCell:mean(item.pitch,item.frames),meanAnchorsOf77:mean(item.anchors,item.frames),
  cleanBitsPerFrame:mean(sum(item.clean),item.frames),cleanBits:sum(item.clean),bitsRead:sum(item.tested),
  wrongBits:sum(item.errors),cleanBps:sum(item.clean)/3,
  bitErrorRate:item.frames?sum(item.errors)/sum(item.tested):null,
  layers:item.clean.map((clean,j)=>({channel:['', 'binary',['fine','coarse'][j],['red','green','blue'][j]][modes[i][2]],clean,tested:item.tested[j],errors:item.errors[j]}))
 })).sort((a,b)=>b.cleanBps-a.cleanBps);
 const best=results[0];
 const meta=s.camera+' · '+s.samples+' scans · '+s.rejected+' unreadable · '+s.repeats+' repeats';
 report={version:3,senderFps:s.fps,capture:s.path,
  readMs:mean(s.readMs,s.samples),decodeMs:mean(s.compute-s.readMs,s.samples),
  matchingHeadersHistogram:s.copyCount,camera:s.camera,geometry:s.geometry,failures:s.failures,
  meanPatternWidthPercent:mean(100*s.coverage,s.readable),meanScanMs:mean(s.compute,s.samples),
  scansPerSecond:mean(s.samples,span/1000),seconds:span/1000,scans:s.samples,unreadable:s.rejected,repeats:s.repeats,results};
 const lost=s.failures;
 text('diagnosis',lost.corners+' missing corners · '+lost.header+' unreadable headers · '+lost.mixed+' mixed frames');
 text('detail',report.scansPerSecond+' scans/s · '+(report.meanPatternWidthPercent??'—')+'% pattern width · '+report.meanScanMs+' ms/scan');
 show('summary',true);text('speed',rate(best.cleanBps));
 text('winner',best.cleanBps?best.mode+' · test data only':'No clean blocks. Move closer or lower the rate.');
 text('meta',meta);$('results').replaceChildren();
 for(const result of results){
  const box=document.createElement('article');
  box.innerHTML='<div class="line"><b></b><b></b></div><div class="bar"><div></div></div><small></small>';
  box.querySelector('b').textContent=result.mode;
  box.querySelector('b+b').textContent=rate(result.cleanBps);
  box.querySelector('.bar div').style.width=100*result.cleanBps/(best.cleanBps||1)+'%';
  box.querySelector('small').textContent=result.uniqueFrames?result.uniqueFrames+' frames · '+percent(result.bitErrorRate)+' bit errors · '+result.pixelsPerCell+' camera px/cell':'No readable frames';
  $('results').append(box);
 }
 $('method').open=true;
}
function record(s,r,now,cost,readMs){
 if(!s.start){
  if(r.error){text('status',r.error);text('info','Use Optical Lab 03 on both devices.');return;}
  // Portrait metadata alone does not tell us which way the phone is held.
  // Check the projected pattern itself before spending the timed scan.
  const wide=Math.abs(r.corners[1].x-r.corners[0].x)>Math.abs(r.corners[1].y-r.corners[0].y);
  const aligned=wide===(s.width>s.height);
  if(!aligned||r.coverage<.57){
   text('status',aligned?'Move closer to the screen.':'Turn the phone sideways.');
   text('info',Math.round(r.coverage*100)+'% width · Aim for 75–90%');return;
  }
  s.geometry=wide?'horizontal in sensor':'vertical in sensor';
  s.start=now;s.fps=r.fps;
  s.limit=setTimeout(()=>finish(s),span);
  // Lock on a valid frame, then start the clock. Never count that initial
  // partial display interval again if the sender cycles back to this mode.
  s.stats[r.mode].seen.add(r.id);
  return;
 }
 if(now-s.start>=span){finish(s);return;}
 s.samples++;s.compute+=cost;s.readMs+=readMs;$('elapsed').value=(now-s.start)/1000;
 if(r.error){
  s.rejected++;s.failures[r.reason]++;
  if(++s.misses>=3)text('status',r.error);
 }
 else{
  if(r.fps!==s.fps){fail('Sender rate changed. Restart with a fixed rate.');return}
  s.copyCount[r.copies]++;
  s.misses=0;s.coverage+=r.coverage;s.readable++;
  text('status',modes[r.mode][0]+' · '+Math.round(r.coverage*100)+'% width');
  const item=s.stats[r.mode];
  if(item.seen.has(r.id))s.repeats++;
  else{
   item.seen.add(r.id);item.frames++;item.pitch+=r.pixelsPerCell;item.anchors+=r.anchors;
   for(const key of ['clean','tested','errors'])r[key].forEach((v,j)=>item[key][j]+=v);
  }
 }
 text('info',Math.ceil((span-now+s.start)/1000)+' s left · '+(s.samples-s.repeats-s.rejected)+' unique frames');
}
$('start').onclick=async()=>{
 stop();show('summary',false);show('options',false);show('live',true);document.body.classList.add('active');
 text('status','Waiting for camera…');text('info','Keep all four corners visible.');text('warn','');text('actual','');$('elapsed').value=0;
 const video=$('view'),s={readMs:0,copyCount:Array(7).fill(0),compute:0,coverage:0,readable:0,misses:0,failures:{corners:0,header:0,mixed:0},samples:0,rejected:0,repeats:0,stats:modes.map(m=>({
  seen:new Set(),pitch:0,anchors:0,frames:0,clean:Array(m[2]).fill(0),tested:Array(m[2]).fill(0),errors:Array(m[2]).fill(0)
 }))};
 active=s;
 try{
  if(!navigator.mediaDevices?.getUserMedia)throw Error('Open this page in Chrome over trusted HTTPS or localhost.');
  const q=$('quality').value,h=q==='fast'?1080:+q;
  const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{
   facingMode:{ideal:'environment'},width:{ideal:h*16/9},height:{ideal:h},frameRate:{ideal:q==='fast'?60:30}
  }});
  if(active!==s){stream.getTracks().forEach(t=>t.stop());return;}
  s.stream=stream;video.srcObject=stream;await video.play();if(active!==s)return;
  const track=stream.getVideoTracks()[0],settings=track.getSettings();
  track.onended=()=>{if(active===s)fail('Camera stopped. Reopen it to run a full scan.')};
  s.camera=video.videoWidth+' × '+video.videoHeight+(settings.frameRate?' · '+Math.round(settings.frameRate)+' fps camera':'');
  text('actual',s.camera);text('status','Looking for the pattern…');
  const read=captureOpticalFrame(video,s);
  let previous=-1;
  function next(){
   if(video.requestVideoFrameCallback)s.cb=video.requestVideoFrameCallback(scan);
   else s.raf=requestAnimationFrame(scan);
  }
  async function scan(){
   if(active!==s)return;
   try{
    if(video.readyState>=2&&video.currentTime!==previous){
     previous=video.currentTime;
     const began=performance.now(),frame=await read();
     if(active!==s)return;
     const captured=performance.now();
     s.width=frame.width;s.height=frame.height;
     const result=analyze(frame,(m,id)=>s.stats[m].seen.has(id));
     const now=performance.now();record(s,result,now,now-began,captured-began);
    }
    if(active===s)next();
   }catch(e){if(active===s)fail(e.message)}
  }
  next();
 }catch(e){if(active===s)fail(e.message);}
};
$('export').onclick=()=>{
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));
 a.download='lightwave-measurements.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000);
};
$('copy').onclick=async()=>{
 try{await navigator.clipboard.writeText(JSON.stringify(report));text('copy','Copied');setTimeout(()=>text('copy','Copy results'),2000);}
 catch{text('warn','Clipboard unavailable. Use Save measurements.');}
};
if(location.hash==='#scan'||location.hash==='#receiver')tab(true);
else tab(false);
draw($('example'),0,5);
})();
