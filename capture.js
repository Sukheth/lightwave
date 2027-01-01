(() => {
'use strict';
// Read native video planes when available. Avoid converting 2 or 8 million
// pixels to RGBA just to sample a fraction of the luminance values.
function capture(video,s){
 let buffer,ctx,forceCanvas=false;
 function fallback(){
  ctx??=document.createElement('canvas').getContext('2d',{willReadFrequently:true,alpha:false});
  const w=video.videoWidth,h=video.videoHeight;
  if(ctx.canvas.width!==w||ctx.canvas.height!==h){ctx.canvas.width=w;ctx.canvas.height=h;}
  ctx.drawImage(video,0,0,w,h);
  s.path='canvas';
  return ctx.getImageData(0,0,w,h);
 }
 return async function read(){
  if(forceCanvas||!globalThis.VideoFrame)return fallback();
  let frame;
  try{
   frame=new VideoFrame(video);
   if(frame.format==='I420'||frame.format==='NV12'){
    const width=frame.visibleRect.width,height=frame.visibleRect.height;
    const n=frame.allocationSize();
    if(!buffer||buffer.length!==n)buffer=new Uint8Array(n);
    const [y,u,v]=await frame.copyTo(buffer);
    s.path=frame.format;
    return {width,height,data:buffer,yuv:{y,u,v:v||{offset:u.offset+1,stride:u.stride},step:v?1:2}};
   }
  }catch{/* Unsupported copy or format. Use the canvas for this stream. */}
  finally{frame?.close()}
  forceCanvas=true;
  return fallback();
 };
}
globalThis.captureOpticalFrame=capture;
})();
