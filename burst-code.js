// Systematic erasure coding. Each group contains up to 32 source packets.
// Extra packets are Cauchy matrix rows over GF(256), interleaved across groups.
(() => {
'use strict';
const DATA=60, PACKET=72, COUNT=120, GROUP=32, LIMIT=8_000_000;
const mul=new Uint8Array(65536),inv=new Uint8Array(256),crcTable=new Uint32Array(256);
for(let a=0;a<256;a++){
 let c=a;
 for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);
 crcTable[a]=c;
 for(let b=0;b<256;b++){
  let x=a,y=b,z=0;
  while(y){if(y&1)z^=x;x=(x<<1)^((x&128)?0x11d:0);y>>>=1;}
  mul[a*256+b]=z;if(z===1)inv[a]=b;
 }
}
function crc(buf,start){
 let c=-1;
 for(let i=start;i<start+68;i++)c=(c>>>8)^crcTable[(c^buf[i])&255];
 return (~c)>>>0;
}
function add(dst,src,f){
 const off=f*256;
 for(let j=0;j<dst.length;j++)dst[j]^=mul[off+src[j]];
}
function address(id,slot,length){
 const packets=Math.ceil(length/DATA),groups=Math.ceil(packets/GROUP);
 // Rotate the mapping between screen and data. A bad corner shouldn't
 // consistently erase the same group, even when groups divides 120.
 const seq=id*COUNT+(slot+id*37)%COUNT;
 const g=seq%groups,k=Math.min(GROUP,packets-g*GROUP);
 const r=Math.floor(seq/groups)%256;
 const coeff=new Uint8Array(k);
 if(r<k)coeff[r]=1;
 else for(let i=0;i<k;i++)coeff[i]=inv[r^i];
 return {g,k,coeff};
}
function filenameOK(name){
 return name&&name!=='.'&&name!=='..'&&!/[\\/\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(name);
}
const digest=async b=>new Uint8Array(await crypto.subtle.digest('SHA-256',b));
async function create(file){
 if(file.size>LIMIT)throw Error('Choose a file up to 8 MB.');
 const name=new TextEncoder().encode(file.name);
 if(!filenameOK(file.name)||name.length>255)throw Error('Rename this file to a shorter, simpler name.');
 const length=33+name.length+file.size;
 const data=new Uint8Array(Math.ceil(length/DATA)*DATA);
 data[32]=name.length;data.set(name,33);
 data.set(new Uint8Array(await file.arrayBuffer()),33+name.length);
 data.set(await digest(data.subarray(32,length)));
 const tag=new DataView(data.buffer).getUint32(0);
 return {length,tag,frame(id){
  const bytes=new Uint8Array(PACKET*COUNT),view=new DataView(bytes.buffer);
  for(let slot=0;slot<COUNT;slot++){
   const pos=slot*PACKET,{g,k,coeff}=address(id,slot,length);
   view.setUint32(pos,tag);view.setUint32(pos+4,length);
   const dst=bytes.subarray(pos+8,pos+68);
   for(let j=0;j<k;j++)if(coeff[j]){
    const from=(g*GROUP+j)*DATA;
    add(dst,data.subarray(from,from+DATA),coeff[j]);
   }
   view.setUint32(pos+68,crc(bytes,pos));
  }
  return bytes;
 }};
}
class Receiver{
 constructor(){this.groups=new Map();this.received=0;this.total=0;this.checked=0;this.valid=0;}
 accept(id,bytes){
  if(this.done||bytes.length!==PACKET*COUNT)return;
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  for(let slot=0;slot<COUNT;slot++){
   const pos=slot*PACKET;this.checked++;
   if(view.getUint32(pos+68)!==crc(bytes,pos))continue;
   const tag=view.getUint32(pos),length=view.getUint32(pos+4);
   if(length<34||length>LIMIT+288)continue;
   if(!this.total){
    this.length=length;this.tag=tag;this.total=Math.ceil(length/DATA);
    this.data=new Uint8Array(this.total*DATA);
   }
   if(this.tag!==tag||this.length!==length)continue;
   this.valid++;
   const {g,k,coeff}=address(id,slot,length);
   if(this.groups.get(g)===true)continue;
   let group=this.groups.get(g);
   if(!group){group={rows:new Array(k),rank:0};this.groups.set(g,group);}
   const row=bytes.slice(pos+8,pos+68);
   let pivot=-1;
   for(let i=0;i<k;i++)if(coeff[i]){
    const basis=group.rows[i];
    if(basis){const f=coeff[i];add(coeff,basis.coeff,f);add(row,basis.row,f);}
    else if(pivot<0)pivot=i;
   }
   if(pivot<0)continue;
   const offset=inv[coeff[pivot]]*256;
   for(let j=0;j<k;j++)coeff[j]=mul[offset+coeff[j]];
   for(let j=0;j<DATA;j++)row[j]=mul[offset+row[j]];
   for(const other of group.rows)if(other&&other.coeff[pivot]){
    const f=other.coeff[pivot];add(other.coeff,coeff,f);add(other.row,row,f);
   }
   group.rows[pivot]={coeff,row};group.rank++;this.received++;
   if(group.rank===k){
    for(let j=0;j<k;j++)this.data.set(group.rows[j].row,(g*GROUP+j)*DATA);
    this.groups.set(g,true);
   }
   if(this.received===this.total){this.done=true;return;}
  }
 }
 async verify(){
  if(!this.done)throw Error('Incomplete transfer.');
  const data=this.data.subarray(0,this.length),hash=await digest(data.subarray(32));
  if(!hash.every((b,i)=>data[i]===b)||new DataView(hash.buffer).getUint32(0)!==this.tag)
   throw Error('Verification failed. Restart the scan.');
  const start=33+data[32],name=new TextDecoder('utf-8',{fatal:true}).decode(data.subarray(33,start));
  if(!filenameOK(name)||start>data.length||data.length-start>LIMIT)throw Error('Invalid file metadata.');
  return {name,bytes:data.subarray(start),hash:Array.from(hash,x=>x.toString(16).padStart(2,'0')).join('')};
 }
}
globalThis.Burst={create,Receiver,LIMIT};
})();
