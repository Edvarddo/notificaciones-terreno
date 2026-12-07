// Test-only loopback server. No production network calls.
import {createServer} from 'node:http'
import {createReadStream} from 'node:fs'
import {stat} from 'node:fs/promises'
import {resolve,extname,sep} from 'node:path'
const root=resolve('dist'),port=Number(process.argv[2]||4179)
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.ico':'image/x-icon'}
createServer(async(req,res)=>{
 try{
  if(!['GET','HEAD'].includes(req.method)){res.writeHead(405);res.end();return}
  const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname)
  let file=resolve(root,'.'+pathname)
  if(file!==root&&!file.startsWith(root+sep)){res.writeHead(403);res.end();return}
  try{if(!(await stat(file)).isFile())file=resolve(root,'index.html')}catch{if(extname(file)){res.writeHead(404);res.end();return}file=resolve(root,'index.html')}
  res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream','Cache-Control':'no-store'})
  if(req.method==='HEAD')res.end();else createReadStream(file).pipe(res)
 }catch{res.writeHead(500);res.end()}
}).listen(port,'127.0.0.1',()=>console.log('QA server listening '+port))
