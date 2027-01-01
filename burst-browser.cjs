const {chromium}=require('playwright-core');
const fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const {pathToFileURL}=require('node:url'), assert=require('node:assert/strict');
const url=pathToFileURL(path.join(__dirname,'Burst.html')).href;
(async()=>{
 const cache=path.join(os.homedir(),'Library/Caches/ms-playwright');
 const installed=fs.existsSync(cache) && fs.readdirSync(cache).filter(n=>n.startsWith('chromium_headless_shell-')).sort().reverse()
 .map(n=>path.join(cache,n,'chrome-headless-shell-mac-'+(process.arch==='arm64'?'arm64':'x64'),'chrome-headless-shell')).find(p=>fs.existsSync(p));
 const executablePath=process.env.CHROME_PATH||installed||undefined;
 const browser=await chromium.launch({executablePath,headless:true,args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']});
 try{
  const a=await browser.newPage({viewport:{width:1440,height:900}});
  const b=await browser.newPage({viewport:{width:844,height:390}});
  const errors=[];
  for(const page of [a,b]){
   page.on('pageerror',e=>{errors.push(e.message);console.error(e)});
   page.on('request',r=>{if(r.url().startsWith('http'))errors.push(r.url())});
  }
  await a.goto(url);await b.goto(url+'#scan');
  await a.click('#sample');await a.waitForFunction(()=>!document.querySelector('#play').disabled);
  const data=require('node:crypto').randomBytes(1000000);
  await a.setInputFiles('#file',{name:'image-π.bin',mimeType:'application/octet-stream',buffer:data});
  await a.waitForFunction(()=>!document.querySelector('#play').disabled);
  // Capture a series of real rendered sender canvases and transport their
  // pixels as a video stream. Deliberately lose frames and obscure some cells.
  await a.evaluate(()=>{
   const draw=Probe.draw;
   window.snapshots=[];
   const tiny=document.createElement('canvas');tiny.width=1280;tiny.height=768;
   const ctx=tiny.getContext('2d');
   Probe.draw=(canvas,mode,id,...rest)=>{
    draw(canvas,mode,id,...rest);
    if(id%7===0||id<9||snapshots.length>=250)return;
    ctx.drawImage(canvas,0,0,1280,768);
    ctx.fillStyle='#333';ctx.fillRect(50,58,210,90);
    snapshots.push(tiny.toDataURL('image/png'));
   };
  });
  await b.evaluate(()=>{
   const d=document.createElement('canvas');d.width=1280;d.height=768;
   const ctx=d.getContext('2d');
   navigator.mediaDevices.getUserMedia=async()=>window.feed=d.captureStream(30);
   window.display=async png=>{
    const data=Uint8Array.from(atob(png.split(',')[1]),c=>c.charCodeAt(0));
    const img=await createImageBitmap(new Blob([data],{type:'image/png'}));ctx.drawImage(img,0,0);img.close();
   };
  });
  await b.click('#start');await a.click('#play');
  await a.waitForFunction(()=>snapshots.length>0);
  for(let i=0;i<245;i++){
   if(await b.isVisible('#save'))break;
   await a.waitForFunction(i=>snapshots.length>i,i,{timeout:10000});
   const png=await a.evaluate(i=>snapshots[i],i);
   await b.evaluate(png=>display(png),png);
   await b.waitForTimeout(50);
  }
  console.log(await b.innerText('body'));
  assert(await b.isVisible('#save'));
  const dl=b.waitForEvent('download');await b.click('#save');
  const file=await dl;
  assert.equal(file.suggestedFilename(),'image-π.bin');
  assert.deepEqual(fs.readFileSync(await file.path()),data);
  assert.equal(await b.evaluate(()=>feed.getVideoTracks()[0].readyState),'ended');
  await a.keyboard.press('Escape');
  assert.deepEqual(errors,[]);
  console.log('PASS: 1 MB file verified byte-for-byte through optical frames');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
