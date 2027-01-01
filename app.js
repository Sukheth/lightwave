(() => {
'use strict';
const $ = id => document.getElementById(id);
const txt = (id,value) => $(id).textContent=value;
const show = (id,visible) => $(id).hidden=!visible;
const icons = {
 up:'M12 20V4m-7 7 7-7 7 7', down:'M12 4v16m-7-7 7 7 7-7',
 upload:'M12 15V3m-5 5 5-5 5 5M4 14v5q0 2 2 2h12q2 0 2-2v-5',
 camera:'M3 7h4l2-3h6l2 3h4v13H3z M16 13a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
 expand:'M4 10V4h6M14 4h6v6M20 14v6h-6M10 20H4v-6',
 shield:'M12 2l8 3v6q0 7-8 11-8-4-8-11V5zM8 11l3 3 5-5'
};
document.querySelectorAll('[data-icon]').forEach(i=>{
 const n=i.dataset.icon, d=n==='upload'?33:18;
 i.innerHTML='<svg aria-hidden="true" width="'+d+'" height="'+d+'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[n]+'"/></svg>';
});
// Draw the idle signal locally so the app has no external assets.
const pen=$('art').getContext('2d');
pen.translate(480,480);
pen.rotate(-0.46);
for(let j=0;j<94;j++){
 const a=j*Math.PI*2/94;
 pen.beginPath();
 for(let i=0;i<=220;i++){
  const t=i*Math.PI/110;
  const radius=259+104*Math.cos(a+2*t)+20*Math.sin(3*t);
  const x=radius*Math.cos(t), y=radius*Math.sin(t)*.73+100*Math.sin(a+2*t);
  pen.lineTo(x,y);
 }
 pen.strokeStyle='hsla('+(14+10*Math.cos(a))+',100%,'+(60+8*Math.sin(a))+'%,.84)';
 pen.lineWidth=2;
 pen.stroke();
}
let mode='send', version=0, job=null, index=0, fps=4, paused=false, raf=0, last=0, shift=false;
let automatic=false, pace;
let reader, scanning=false, saved='', mic=false, started=0;
const notice = msg=>txt('warning',msg);
function screen(view,state,meter='00 / 00'){
 for(const id of ['code','art','video'])show(id,id===view);
 show('expand',view==='code');
 document.body.classList.toggle('busy',view!=='art');
 txt('state',state);txt('meter',meter);
}
function enlarge(on){
 $('screen').classList.toggle('large',on);
 document.body.classList.toggle('large',on);
 $('expand').setAttribute('aria-label',on?'Exit expanded view':'Enlarge code');
}
$('expand').onclick=()=>enlarge(true);
$('screen').onclick=e=>{if(e.target===$('code'))enlarge(!$('screen').classList.contains('large'));};
addEventListener('keydown',e=>{if(e.key==='Escape')enlarge(false);});
function stopCamera(){
 disableAuto();scanning=false; Optics.stop(); txt('camera','Start camera');
}
function closeMic(){
 mic=false; SoundLink.close(); $('mic').setAttribute('aria-checked','false');
 txt('micText','Listen for timing cues from the receiver');
}
function reset(next=mode){
 version++; cancelAnimationFrame(raf); stopCamera(); closeMic(); enlarge(false);
 job=null;mode=next;reader=new Wire.Receiver();started=0;paused=false;shift=false;
 URL.revokeObjectURL(saved);saved='';$('save').removeAttribute('href');
 for(const id of ['send','receive'])$(id).setAttribute('aria-pressed',String(mode===id));
 show('tx',mode==='send');show('rx',mode==='receive');
 for(const id of ['outgoing','incoming','save'])show(id,false);
 for(const id of ['cues','drop','scanControls'])show(id,true);
 $('import').disabled=false;$('camera').disabled=false;$('mic').disabled=false;
 $('code').width=1;
 txt('pause','Pause');txt('cueText','');notice('');
 screen('art',mode==='send'?'Ready to send':'Ready to scan');
}
$('send').onclick=()=>{if(mode!=='send')reset('send')};
$('receive').onclick=()=>{if(mode!=='receive')reset('receive')};
$('stop').onclick=$('reset').onclick=()=>reset();
window.addEventListener('pagehide',()=>reset());
function rate(change=0){
 fps=Math.max(1,Math.min(10,fps+change));
 txt('fps',fps+' fps');$('minus').disabled=fps===1;$('plus').disabled=fps===10;
 if(job)txt('estimate',job.count+' frames · '+(job.count/fps).toFixed(1)+' s per pass at target speed');
}
$('minus').onclick=()=>rate(-1);$('plus').onclick=()=>rate(1);
$('mic').onclick=async()=>{
 if(mic){closeMic();return;}
 const v=version;notice('');$('mic').disabled=true;
 try{
  await SoundLink.listen(command=>{
   if(v!==version||!mic)return;
   if(command==='shift')shift=true;
   else rate(command==='slower'?-1:1);
   txt('micText','Listening · Last cue was '+command);
  });
  if(v!==version)return;
  mic=true;$('mic').setAttribute('aria-checked','true');txt('micText','Listening for cues');
 }catch(e){if(v===version){closeMic();notice('Microphone unavailable. Check browser permissions. '+e.message);}}
 finally{if(v===version)$('mic').disabled=false;}
};
function draw(){
 Wire.draw($('code'),job.frame(index));
 txt('meter',(index+1)+' / '+job.count);
}
function tick(now){
 if(!job||paused||job.count===1)return;
 if(now-last>=1000/fps-1){
  if(shift){shift=false;}
  else{
   index=(index+1)%job.count;
   draw();last=now;
  }
 }
 raf=requestAnimationFrame(tick);
}
async function sendFile(file){
 if(!file||mode!=='send'||job)return;
 const v=version;
 notice('');txt('state','Preparing file…');
 try{
  const created=await Wire.create(file);
  if(v!==version||job)return;
  job=created;index=0;rate();draw();
  txt('filename',file.name);show('drop',false);show('outgoing',true);
  show('pause',job.count>1);
  screen('code',job.count===1?'Ready to scan':'Sending on repeat','1 / '+job.count);
  last=performance.now();raf=requestAnimationFrame(tick);
 }catch(e){if(v===version){reset();notice(e.message||String(e));}}
}
$('demo').onclick=()=>{
 const lines=Array.from({length:12},(_,i)=>'  '+String(i+1).padStart(2,'0')+'  '+(' '.repeat(Math.round(8+8*Math.sin(i/2))))+'• • • • • • • • • • •');
 const note=['LIGHTWAVE   /   First transmission','',
 'You just sent this note through light. The screen displayed a sequence of QR codes,',
 'the camera collected their bytes, and the receiver verified the complete file.','',
 ...lines,'','End of transmission.'].join('\n');
 sendFile(new File([note],'lightwave-note.txt',{type:'text/plain'}));
};
$('choose').onclick=()=>$('file').click();
$('file').onchange=e=>{sendFile(e.target.files[0]);e.target.value='';};
$('drop').ondragover=e=>{e.preventDefault();$('drop').classList.add('drag');};
$('drop').ondragleave=()=>$('drop').classList.remove('drag');
$('drop').ondrop=e=>{e.preventDefault();$('drop').ondragleave();sendFile(e.dataTransfer.files[0]);};
$('pause').onclick=()=>{
 paused=!paused;cancelAnimationFrame(raf);txt('pause',paused?'Resume':'Pause');
 txt('state',paused?'Paused':'Sending on repeat');
 if(!paused){last=performance.now();raf=requestAnimationFrame(tick);}
};
async function accept(text, live=false){
 const v=version;
 if(saved||mode!=='receive')return;
 let part;
 try{part=await reader.accept(text);}
 catch(e){if(v===version){reset();notice('Verification failed. Scan again.');}return;}
 if(v!==version||!part||saved)return;
 if(!started)started=performance.now();
 if(live&&automatic&&!part.bytes)observe(Number(text.split(':')[4]),part.count);
 notice('');show('incoming',true);txt('name',part.name);
 $('progress').max=part.count;$('progress').value=part.received;
 const label=part.received+' / '+part.count;
 txt('meter',label);txt('summary',label+' frames received');
 txt('state','Collecting frames');
 if(part.bytes){
  stopCamera();SoundLink.close();
  saved=URL.createObjectURL(new Blob([part.bytes],{type:'application/octet-stream'}));
  $('save').href=saved;$('save').download=part.name;
  show('save',true);show('scanControls',false);show('cues',false);
  screen('art','File verified',label);
  txt('summary','SHA-256 verified · '+part.size.toLocaleString()+' bytes · '+((performance.now()-started)/1000).toFixed(1)+' s since first frame');
 }
}
$('camera').onclick=async()=>{
 if(scanning){stopCamera();screen('art','Camera stopped',$('meter').textContent);return;}
 const v=version;
 const fail=e=>{
  if(v!==version||!scanning)return;
  stopCamera();screen('art','Camera unavailable');
  notice(e.message+' Try a trusted HTTPS page or localhost, or import QR images.');
 };
 notice('');scanning=true;txt('camera','Stop camera');
 screen('video','Looking for a code…',$('meter').textContent);
 try{await Optics.start($('video'),text=>accept(text,true),fail);}catch(e){fail(e);}
};
$('import').onclick=()=>$('photos').click();
$('photos').onchange=async e=>{
 const files=[...e.target.files], v=version;e.target.value='';
 $('import').disabled=true;notice('');
 let missed=0;
 for(const file of files){
  if(v!==version||saved)break;
  let bitmap;
  try{
   bitmap=await createImageBitmap(file);
   const text=await Optics.read(bitmap);
   if(v!==version)break;
   if(text?.startsWith('LW1:'))await accept(text);
   else missed++;
  }catch{missed++;}finally{bitmap?.close();}
 }
 if(v===version){$('import').disabled=false;if(missed&&!saved)notice('Unreadable QR images: '+missed+'. Try a clearer capture.');}
};
// Forward sequence gaps estimate loss even after a wrap. Samples from image
// imports don't represent elapsed camera time, so only observe live frames.
function disableAuto(){
 automatic=false;$('auto').setAttribute('aria-checked','false');
 txt('cueText','');
}
function windowStart(now){return {time:now,prev:null,seen:0,slots:0};}
$('auto').onclick=async()=>{
 if(automatic){disableAuto();return;}
 const v=version;
 try{
  await SoundLink.enable();
  if(v!==version)return;
  automatic=true;pace=windowStart(performance.now());
  $('auto').setAttribute('aria-checked','true');
  txt('cueText','Auto pace enabled for live transfers of 8+ frames.');
 }catch(e){if(v===version)txt('cueText',e.message);}
};
function observe(i,count){
 if(count<8||pace.prev===i)return;
 if(pace.prev!==null){
  pace.slots+=(i-pace.prev+count)%count;
  pace.seen++;
 }
 pace.prev=i;
 const now=performance.now();
 if(now-pace.time<4000||pace.seen<4)return;
 const loss=1-pace.seen/pace.slots;
 const command=loss>=.15?'slower':loss===0&&pace.seen>=8&&pace.seen*1000/(now-pace.time)<8?'faster':null;
 if(command)document.querySelector('[data-cue='+command+']').click();
 pace=windowStart(now);
 pace.prev=i;
}
const cues=[...document.querySelectorAll('[data-cue]')];
for(const btn of cues)btn.onclick=async()=>{
 if(automatic)pace=windowStart(performance.now());
 const v=version;cues.forEach(b=>b.disabled=true);
 try{
  await SoundLink.enable();if(v!==version)return;
  txt('cueText','Playing cue…');await SoundLink.send(btn.dataset.cue);
  if(v===version&&!saved)txt('cueText','Played '+btn.textContent+'. Check the sender for confirmation.');
 }catch(e){if(v===version)txt('cueText',e.message);}
 finally{cues.forEach(b=>b.disabled=false);}
};
$('help').onclick=()=>$('guide').showModal();
let testId=0;
$('report').onclose=()=>testId++;
$('test').onclick=async()=>{
 const run=++testId;
 $('report').showModal();txt('result','Encoding…');
 try{
  const bytes=crypto.getRandomValues(new Uint8Array(750));
  const src=await Wire.create(new File([bytes],'sample.bin')), dst=new Wire.Receiver();
  let result;
  for(const i of [2,0,2,3,1]){
   if(run!==testId)return;
   Wire.draw($('sample'),src.frame(i));
   const decoded=await Optics.read($('sample'));
   result=await dst.accept(decoded);
   if(run!==testId)return;
   if(!result)throw Error('Could not decode frame '+(i+1));
   txt('result',result.received+' of 4 unique frames recovered');
   await new Promise(resolve=>setTimeout(resolve,130));
  }
  if(run!==testId)return;
  if(!result.bytes||!bytes.every((n,i)=>result.bytes[i]===n))throw Error('Byte mismatch');
  txt('result','Passed · All 750 bytes verified after reordering and one duplicate.');
 }catch(e){if(run===testId)txt('result','Test failed · '+e.message);}
};
})();
