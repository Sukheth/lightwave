(() => {
'use strict';
const $=id=>document.getElementById(id);
const text=(id,t)=>$(id).textContent=t;
const show=(id,on)=>$(id).hidden=!on;
let active,raf,source,file,revision=0,url,stats;
function stopTx(){
 cancelAnimationFrame(raf);raf=0;show('stage',false);
 $('pattern').width=1;
 if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});
}
function stopRx(){
 const s=active;active=null;
 if(s){
  s.stream?.getTracks().forEach(t=>t.stop());
  if(s.cb)$('view').cancelVideoFrameCallback?.(s.cb);
  cancelAnimationFrame(s.raf);
 }
 $('view').srcObject=null;show('live',false);show('options',!url);document.body.classList.remove('active');
}
function reset(){
 if(url)URL.revokeObjectURL(url);
 url=null;stats=null;$('save').removeAttribute('href');show('complete',false);
 stopRx();text('problem','');
}
function mode(scan){
 stopTx();reset();show('display',!scan);show('scan',scan);
 $('sender').setAttribute('aria-pressed',String(!scan));$('phone').setAttribute('aria-pressed',String(scan));
}
$('sender').onclick=()=>{if($('display').hidden)mode(false)};
$('phone').onclick=()=>{if($('scan').hidden)mode(true)};
$('again').onclick=reset;
$('end').onclick=stopRx;
$('stage').onclick=stopTx;
addEventListener('keydown',e=>{if(e.key==='Escape')stopTx()});
addEventListener('pagehide',()=>{stopTx();reset()});
document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement&&raf)stopTx()});
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){
  stopTx();
  if(active){stopRx();text('problem','Camera stopped while the tab was hidden. Start again.');}
 }
});
async function prepare(f){
 if(!f)return;
 const token=++revision;
 $('play').disabled=true;text('name',f.name);text('size','Preparing…');text('problem','');
 try{
  const prepared=await Burst.create(f);
  if(token!==revision)return;
  source=prepared;file=f;text('size',file.size.toLocaleString()+' BYTES');$('play').disabled=false;
 }catch(e){if(token===revision){text('problem',e.message);text('size','Select another file');}}
}
$('choose').onclick=()=>$('file').click();
$('file').onchange=e=>{prepare(e.target.files[0]);e.target.value=''};
$('sample').onclick=()=>{
 const bytes=new Uint8Array(1000000);
 for(let i=0;i<bytes.length;i+=65536)crypto.getRandomValues(bytes.subarray(i,i+65536));
 prepare(new File([bytes],'lightwave-1MB.bin'));
};
$('play').onclick=async()=>{
 show('stage',true);
 try{await $('stage').requestFullscreen()}catch{}
 if($('stage').hidden)return;
 const fps=Number($('rate').value);
 let next=0,id=0;
 text('label',file.name+' · '+fps+' fps target · Click to stop');
 function tick(now){
  if(now>=next-1){
   Probe.draw($('pattern'),2,id,fps,source.frame(id));id=(id+1)&8191;
   next=next?Math.max(next+1000/fps,now+500/fps):now+1000/fps;
  }
  raf=requestAnimationFrame(tick);
 }
 tick(performance.now());
};
async function finish(s){
 text('status','Verifying…');
 const output=await s.rx.verify();
 if(active!==s)return;
 const seconds=(performance.now()-s.first)/1000;
 const bytes=output.bytes.byteLength;
 stats={version:'burst-01',bytes,seconds:+seconds.toFixed(3),verified:true,
  bps:Math.round(bytes*8/seconds),capture:s.path,camera:s.resolution,senderFps:s.fps,
  firstToLastFrameMs:Math.round(s.last-s.first),scans:s.scans,framesWithData:s.frames,
  acceptedPackets:s.rx.valid,checkedPackets:s.rx.checked,independentPackets:s.rx.received};
 url=URL.createObjectURL(new Blob([output.bytes],{type:'application/octet-stream'}));
 stopRx();show('complete',true);show('options',false);
 $('save').href=url;$('save').download=output.name;
 text('filename',output.name);text('hash',output.hash);
 const speed=stats.bps>=1e6?(stats.bps/1e6).toFixed(2)+' Mbps':(stats.bps/1000).toFixed(1)+' kbps';
 text('score',s.frames===1?'Single capture':speed);
 text('detail',bytes.toLocaleString()+' bytes · '+seconds.toFixed(2)+' s from first readable frame through verification. '+s.frames+' frames contributed.');
 if(s.frames===1)stats.bps=null;
}
$('copy').onclick=async()=>{
 try{await navigator.clipboard.writeText(JSON.stringify(stats));text('copy','Copied');setTimeout(()=>text('copy','Copy stats'),1800);}
 catch{text('problem',JSON.stringify(stats))}
};
$('start').onclick=async()=>{
 reset();show('live',true);show('options',false);document.body.classList.add('active');
 text('actual','');text('status','Waiting for camera…');text('info','');$('progress').value=0;
 const video=$('view'),s={rx:new Burst.Receiver(),frames:0,scans:0};active=s;
 function fail(e){if(active===s){stopRx();text('problem',e.message);}}
 try{
  if(!navigator.mediaDevices?.getUserMedia||!crypto.subtle)throw Error('Use a trusted HTTPS page or localhost.');
  const stream=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:1920},height:{ideal:1080},frameRate:{ideal:30}}});
  if(active!==s){stream.getTracks().forEach(t=>t.stop());return}
  s.stream=stream;video.srcObject=stream;await video.play();
  if(active!==s)return;
  stream.getVideoTracks()[0].onended=()=>fail(Error('Camera stopped.'));
  s.resolution=video.videoWidth+' × '+video.videoHeight;text('actual',s.resolution);
  const read=captureOpticalFrame(video,s);
  function next(){
   if(video.requestVideoFrameCallback)s.cb=video.requestVideoFrameCallback(scan);
   else s.raf=requestAnimationFrame(scan);
  }
  let lastTime=-1;
  async function scan(){
   if(active!==s)return;
   try{
    if(lastTime===video.currentTime){next();return}
    lastTime=video.currentTime;
    const began=performance.now(),image=await read();
    if(active!==s)return;
    const r=Probe.analyze(image);
    s.scans++;
    if(r.payload){
     const before=s.rx.received;
     s.rx.accept(r.id,r.payload);
     if(s.rx.received>before){
      s.first??=began;s.frames++;s.last=began;s.fps=r.fps;
     }
     if(s.rx.done){await finish(s);return}
    }
    if(s.first!==undefined){
     const progress=s.rx.received/s.rx.total;
     $('progress').value=progress;
     text('status',Math.floor(100*progress)+'% received');
     text('info',began-s.last>1800?'Hold steady. Check that the same file is still playing.':s.frames+' useful frames · '+((began-s.first)/1000).toFixed(1)+' s');
    }else{
     text('status',r.error||'Looking for data…');text('info','Show the Burst pattern with all four corners visible.');
    }
    next();
   }catch(e){fail(e)}
  }
  next();
 }catch(e){fail(e)}
};
mode(location.hash==='#scan');
})();
