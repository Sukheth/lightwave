const {test}=require('node:test'),assert=require('node:assert/strict'),{randomBytes}=require('node:crypto');
require('./burst-code.js');
test('late join, missing frames, fixed blind spots, bit damage and duplicate packets',async()=>{
 for(const n of [0,1,959,1920,57033,1000000]){
  const data=randomBytes(n),src=await Burst.create(new File([data],'पहला.png'));
  const rx=new Burst.Receiver();
  for(let i=17;i<650&&!rx.done;i++){
   if(i%5===1)continue;
   const frame=src.frame(i);
   frame.fill(0,0,20*72);
   for(let j=21;j<120;j+=13)frame[72*j+22]^=4;
   rx.accept(i,frame);rx.accept(i,frame);
  }
  const output=await rx.verify();
  assert.equal(output.name,'पहला.png');assert.deepEqual(Buffer.from(output.bytes),data);
  if(n){rx.data[rx.length-1]^=1;await assert.rejects(rx.verify(),/Verification failed/);}
 }
});
test('unrelated and corrupted data cannot fill a transfer',async()=>{
 const rx=new Burst.Receiver(),a=await Burst.create(new File([randomBytes(10000)],'a')),
 b=await Burst.create(new File([randomBytes(10000)],'b'));
 rx.accept(0,a.frame(0));const n=rx.received;
 rx.accept(1,b.frame(1));rx.accept(2,new Uint8Array(8640));assert.equal(n,rx.received);
 await assert.rejects(rx.verify(),/Incomplete/);
 rx.accept(1,a.frame(1));assert.equal((await rx.verify()).name,'a');
});
