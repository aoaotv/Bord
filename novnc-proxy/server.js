const http=require('http'),https=require('https'),tls=require('tls');
const TARGET_HOST=process.env.TARGET_HOST||'suica-1.tailce8348.ts.net';
const TARGET_PREFIX=process.env.TARGET_PREFIX||'/novnc';
const PORT=process.env.PORT||10000;
function mapPath(u){ if(u==='/'||u==='')return TARGET_PREFIX+'/vnc.html'; if(u.startsWith(TARGET_PREFIX+'/')||u===TARGET_PREFIX)return u; return TARGET_PREFIX+u; }
const server=http.createServer((req,res)=>{
  const path=mapPath(req.url);
  const headers={...req.headers,host:TARGET_HOST}; delete headers['accept-encoding'];
  const up=https.request({host:TARGET_HOST,port:443,path,method:req.method,headers},r=>{
    res.writeHead(r.statusCode,r.headers); r.pipe(res);
  });
  up.on('error',e=>{res.writeHead(502,{'content-type':'text/plain'});res.end('proxy error: '+e.message);});
  req.pipe(up);
});
server.on('upgrade',(req,socket,head)=>{
  const path=mapPath(req.url);
  const up=tls.connect(443,TARGET_HOST,{servername:TARGET_HOST},()=>{
    let lines=[req.method+' '+path+' HTTP/1.1'];
    for(const [k,v] of Object.entries(req.headers)) lines.push(k+': '+(k.toLowerCase()==='host'?TARGET_HOST:v));
    up.write(lines.join('\r\n')+'\r\n\r\n');
    if(head&&head.length)up.write(head);
    up.pipe(socket); socket.pipe(up);
  });
  up.on('error',()=>socket.destroy()); socket.on('error',()=>up.destroy());
});
server.listen(PORT,()=>console.log('listening',PORT,'->',TARGET_HOST+TARGET_PREFIX));
