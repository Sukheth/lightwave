const fs=require('node:fs'), http=require('node:http'), crypto=require('node:crypto');
const {spawn}=require('node:child_process');
const key='/'+crypto.randomBytes(24).toString('hex');
const burst=process.argv.includes('--burst');
const speed=burst||process.argv.includes('--speed');
const page=speed ? fs.readFileSync(__dirname+(burst?'/Burst.html':'/Speed.html'),'utf8') : fs.readFileSync(__dirname+'/Lightwave.html','utf8').replace('</body>',"<script>document.getElementById('receive').click()</script></body>");
const server=http.createServer((req,res)=>{
 if(req.url!==key || !['HEAD','GET'].includes(req.method))return res.writeHead(404).end();
 res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Frame-Options':'DENY','Permissions-Policy':'camera=(self), microphone=(self)','X-Robots-Tag':'noindex, nofollow'});
 res.end(page);
});
server.listen(0,'127.0.0.1',()=>{
 const origin='http://127.0.0.1:'+server.address().port;
 const tunnel=spawn('cloudflared',['tunnel','--no-autoupdate','--protocol','http2','--url',origin],{stdio:['ignore','pipe','pipe']});
 let shown=false;
 function log(data){
  const line=String(data);
  const match=line.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
  if(match&&!shown){shown=true;console.log('Camera URL '+match[0]+key+(speed?'#scan':''));}
  if(/ERR |Registered tunnel connection|failed to request/i.test(line))console.log(line.slice(0,420));
 }
 tunnel.stderr.on('data',log);tunnel.stdout.on('data',log);
 const stop=()=>{tunnel.kill();server.close();};
 process.on('SIGTERM',stop);process.on('SIGINT',stop);
 const timer=setTimeout(stop,3600000);
 tunnel.on('exit',code=>{clearTimeout(timer);server.close();process.exitCode=code||0;});
});
