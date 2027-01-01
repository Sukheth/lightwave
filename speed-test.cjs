const {chromium}=require('playwright-core');
const fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const {pathToFileURL}=require('node:url'), assert=require('node:assert/strict');
const url=pathToFileURL(path.join(__dirname,'Speed.html')).href;
(async()=>{
 const cache=path.join(os.homedir(),'Library/Caches/ms-playwright');
 const installed=fs.existsSync(cache) && fs.readdirSync(cache).filter(n=>n.startsWith('chromium_headless_shell-')).sort().reverse()
 .map(n=>path.join(cache,n,'chrome-headless-shell-mac-'+(process.arch==='arm64'?'arm64':'x64'),'chrome-headless-shell')).find(p=>fs.existsSync(p));
 const executablePath=process.env.CHROME_PATH||installed||undefined;
 const browser=await chromium.launch({executablePath,headless:true,args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']});
 try{
  const a=await browser.newPage({viewport:{width:1280,height:840}});
 const errors=[];a.on('pageerror',e=>errors.push(e.message));
 await a.goto(url);
 await a.click('#play');await a.waitForFunction(()=>document.getElementById('pattern').width===2560);
 const bounds=await a.locator('#pattern').boundingBox();
 assert(bounds.x>=-1&&bounds.y>=-1&&bounds.width>=1200&&bounds.height<=841,JSON.stringify(bounds));
 await a.keyboard.press('Escape');await a.locator('#stage').waitFor({state:'hidden'});
 const tests=await a.evaluate(()=>{
  const c=document.createElement('canvas'),d=document.createElement('canvas'),ctx=d.getContext('2d',{willReadFrequently:true}),out=[];
  for(let mode=0;mode<Probe.modes.length;mode++){
   Probe.draw(c,mode,mode*633+8);
   for(const [w,h,turn] of [[2560,1536,0],[1920,1080,0],[720,1280,1]]){
    d.width=w;d.height=h;ctx.fillStyle='#555';ctx.fillRect(0,0,w,h);
    ctx.save();ctx.translate(w/2,h/2);ctx.rotate(turn*Math.PI/2);
    const size=turn?1040:w===1920?1600:w;
    ctx.drawImage(c,-size/2,-size*.3,size,size*.6);ctx.restore();
    const time=performance.now(),r=Probe.analyze(ctx.getImageData(0,0,w,h));
    out.push([mode,w,r.id,r.mode,r.errors||r.error,Math.round(performance.now()-time)]);
   }
  }
  // A double exposure can carry two different clocks. Never score it.
  d.width=1280;d.height=768;
  Probe.draw(c,0,8);ctx.drawImage(c,0,0,1280,768);
  Probe.draw(c,0,9);ctx.drawImage(c,0,768,2560,768,0,384,1280,384);
  if(Probe.analyze(ctx.getImageData(0,0,1280,768)).reason!=='mixed')throw Error('accepted split frame');
  // Tilt and shrink the image to test the local registration mesh.
  d.width=1920;d.height=1080;
  ctx.setTransform(.60,.03,-.04,.59,225,37);
  ctx.drawImage(c,0,0);
  const tilted=Probe.analyze(ctx.getImageData(0,0,1920,1080));
  if(tilted.id!==9||tilted.errors[0]>100)throw Error('tilt '+JSON.stringify(tilted));
  const again=Probe.analyze(ctx.getImageData(0,0,1920,1080),(mode,id)=>mode===0&&id===9);
  if(!again.repeat||again.tested)throw Error('duplicate processing');
  ctx.resetTransform();
  ctx.fillStyle='black';ctx.fillRect(0,0,1920,1080);
  if(Probe.analyze(ctx.getImageData(0,0,1920,1080)).reason!=='corners')throw Error('missing corners');
  ctx.drawImage(c,0,0,1920,1080);ctx.fillRect(100,0,1650,54);
  const half=Probe.analyze(ctx.getImageData(0,0,1920,1080));
  if(half.id!==9||half.copies!==3)throw Error('lost one edge '+JSON.stringify(half));
  ctx.fillRect(100,1026,1650,54);
  if(Probe.analyze(ctx.getImageData(0,0,1920,1080)).reason!=='header')throw Error('covered headers');
  for(const format of ['I420','NV12']){
   d.width=1280;d.height=768;
   Probe.draw(c,2,8191,15);
   ctx.drawImage(c,0,0,1280,768);
   const f=ctx.getImageData(0,0,1280,768),n=f.width*f.height,buf=new Uint8Array(n*1.5),step=format==='I420'?1:2;
   const yuv={y:{offset:0,stride:f.width},u:{offset:n,stride:f.width/2*step},v:{offset:step===1?n+n/4:n+1,stride:f.width/2*step},step};
   for(let i=0;i<n;i++){
    const [r,g,b]=[f.data[4*i],f.data[4*i+1],f.data[4*i+2]];
    buf[i]=16+.257*r+.504*g+.098*b;
    if(i%2===0&&Math.floor(i/f.width)%2===0){
     const off=Math.floor(i/f.width/2)*yuv.u.stride+i%f.width/2*step;
     buf[yuv.u.offset+off]=128-.148*r-.291*g+.439*b;
     buf[yuv.v.offset+off]=128+.439*r-.368*g-.071*b;
    }
   }
   const result=Probe.analyze({width:f.width,height:f.height,data:buf,yuv});
   if(result.id!==8191||result.fps!==15||result.mode!==2||result.errors[0]>150)throw Error(format+JSON.stringify(result));
  }
  return out;
 });
 console.log(tests);
 for(const [mode,w,id,m,err] of tests){
  assert.equal(m,mode);assert.equal(id,mode*633+8);
  if(w===2560)assert.ok(err.every(x=>!x),'clean error '+mode+' '+err);
 }
 await a.goto(url+'#scan');await a.reload();
 await a.evaluate(()=>{
  const c=document.createElement('canvas'),d=document.createElement('canvas');
  d.width=1280;d.height=720;const ctx=d.getContext('2d');
  navigator.mediaDevices.getUserMedia=async()=>{
   const start=performance.now();
   window.interval=setInterval(()=>{
    const id=Math.floor((performance.now()-start)/100);
    Probe.draw(c,Math.floor(id/30)%7,id);
    ctx.drawImage(c,80,24,1120,672);
   },100);
   return window.stream=d.captureStream(15);
  };
 });
 await a.click('#start');
 await a.locator('#summary').waitFor({timeout:29000});
 console.log(await a.innerText('#summary'));
 assert.equal(await a.locator('#results article').count(),7);
 assert.equal(await a.evaluate(()=>stream.getVideoTracks()[0].readyState),'ended');
 assert.equal(await a.locator('#results article').filter({hasText:'No readable frames'}).count(),0);
 assert.deepEqual(errors,[]);
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
