const {chromium}=require('playwright-core');
const fs=require('node:fs'), path=require('node:path'), os=require('node:os');
const {pathToFileURL}=require('node:url'), assert=require('node:assert/strict');
const url=pathToFileURL(path.join(__dirname,'Lightwave.html')).href;
(async()=>{
 const cache=path.join(os.homedir(),'Library/Caches/ms-playwright');
 const installed=fs.existsSync(cache) && fs.readdirSync(cache).filter(n=>n.startsWith('chromium_headless_shell-')).sort().reverse()
 .map(n=>path.join(cache,n,'chrome-headless-shell-mac-'+(process.arch==='arm64'?'arm64':'x64'),'chrome-headless-shell')).find(p=>fs.existsSync(p));
 const executablePath=process.env.CHROME_PATH||installed||undefined;
 const browser=await chromium.launch({executablePath,headless:true,args:['--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']});
 try{
  const a=await browser.newPage({viewport:{width:1280,height:840}});
  const b=await browser.newPage({viewport:{width:390,height:824}});
  let errors=[];
  for(const page of [a,b]){
   page.setDefaultTimeout(10000);
   page.on('pageerror',e=>{console.error(e);errors.push(e.message)});
   page.on('request',req=>{if(req.url().startsWith('http'))errors.push('network access')});
   await page.goto(url);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
  if(process.env.SHOTS)for(const [i,page] of [a,b].entries())await page.screenshot({path:path.join(os.tmpdir(),'lw'+i+'.png'),fullPage:true});
  await a.click('#test');
  await a.waitForFunction(()=>document.querySelector('#result').innerText.includes('Passed'));
  await a.keyboard.press('Escape');
  const buffer=Buffer.from(Array.from({length:957},(_,i)=>i*137%256));
  const file={name:'photo-π.bin',mimeType:'application/octet-stream',buffer};
  await a.setInputFiles('#file',file);
  await a.click('#pause');await a.click('#expand');await a.keyboard.press('Escape');
  await a.click('#plus');assert.equal(await a.innerText('#fps'),'5 fps');
  await b.click('#receive');
  // Route actual phone cue PCM into the laptop's simulated microphone.
  await a.evaluate(()=>{
   navigator.mediaDevices.getUserMedia=async()=>{
    window.speaker=new AudioContext();await speaker.resume();
    window.line=speaker.createMediaStreamDestination();return line.stream;
   };
  });
  await a.click('#mic');
  await a.locator('#mic[aria-checked=true]').waitFor();
  await b.evaluate(()=>{
   const start=AudioBufferSourceNode.prototype.start;
   AudioBufferSourceNode.prototype.start=function(...args){
    window.pcm={data:Array.from(this.buffer.getChannelData(0)),rate:this.buffer.sampleRate};
    this.disconnect();return start.apply(this,args);
   };
  });
  for(const command of ['slower','shift','faster']){
   await b.click('[data-cue='+command+']');
   await b.waitForFunction(()=>!!window.pcm);
   const pcm=await b.evaluate(()=>{const x=window.pcm;window.pcm=null;return x;});
   await a.evaluate(({data,rate})=>{
    const src=speaker.createBufferSource();
    src.buffer=speaker.createBuffer(1,data.length,rate);
    src.buffer.copyToChannel(Float32Array.from(data),0);
    src.connect(line);src.start(speaker.currentTime+.1);
   },pcm);
   await a.waitForFunction(cmd=>document.querySelector('#micText').textContent.endsWith(cmd),command);
   assert.equal(await a.innerText('#fps'),command==='faster'?'5 fps':'4 fps');
  }
  await a.click('#mic');
  assert.equal(await a.evaluate(()=>line.stream.getTracks()[0].readyState),'ended');
  console.log('PASS: all three audio commands routed through Web Audio');

  // Feed screenshots of the actual rendered sender into a live camera track.
  await b.evaluate(()=>{
   window.sensor=document.createElement('canvas');
   sensor.width=960;sensor.height=720;
   const ctx=sensor.getContext('2d');
   ctx.fillStyle='#777';ctx.fillRect(0,0,960,720);
   window.feed=async url=>{
    const im=new Image();im.src=url;await im.decode();ctx.drawImage(im,210,90,540,540);
   };
   navigator.mediaDevices.getUserMedia=async()=>window.simStream=sensor.captureStream(15);
  });
  await b.click('#camera');
  await a.click('#pause');
  for(let n=0;n<55&&!await b.isVisible('#save');n++){
   const snap=await a.locator('#screen').screenshot();
   await b.evaluate(url=>feed(url),'data:image/png;base64,'+snap.toString('base64'));
   await b.waitForTimeout(120);
  }
  assert.ok(await b.isVisible('#save'),await b.innerText('body'));
  assert.equal(await b.evaluate(()=>simStream.getTracks()[0].readyState),'ended');
  const dl=b.waitForEvent('download');await b.click('#save');
  const downloaded=await dl;
  assert.equal(downloaded.suggestedFilename(),file.name);
  assert.deepEqual(fs.readFileSync(await downloaded.path()),buffer);
  await b.click('#reset');await a.click('#stop');
  await a.setInputFiles('#file',{...file,buffer:Buffer.alloc(1000001)});
  await a.locator('#warning').filter({hasText:'1,000,000'}).waitFor();
  await a.click('#demo');
  await a.locator('#outgoing').waitFor();
  assert.equal(await a.innerText('#filename'),'lightwave-note.txt');
  await a.click('#stop');
  // Run auto pace with a controlled sequence of camera reads and one gap.
  await b.evaluate(()=>{
   Optics.start=async(_video,cb)=>{window.ingest=cb;};
   window.signals=[];SoundLink.send=async command=>signals.push(command);
   const origin=performance.now();window.advance=0;
   performance.now=()=>origin+advance;
  });
  await b.click('#camera');await b.click('#auto');
  await b.waitForFunction(()=>document.getElementById('auto').getAttribute('aria-checked')==='true');
  const signals=await b.evaluate(async()=>{
   const tx=await Wire.create(new File([new Uint8Array(9000)],'auto.bin'));
   for(const i of [0,1,3,5,7,8,9,10,11,12,13,14,15,16,17,18]){
    advance+=500;
    await ingest(tx.frame(i));
   }
   return window.signals;
  });
  assert.deepEqual(signals,['slower','faster']);
  console.log('PASS: demo note and auto pace after dropped and consecutive frames');
  assert.deepEqual(errors,[]);
  console.log('PASS: offline self-test, two pages, simulated camera, file download, track release and size limit');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
