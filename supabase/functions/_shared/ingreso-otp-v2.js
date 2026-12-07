// Signed, short-lived pseudonymous IP bucket from our trusted ingress. No raw IP stored.
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('')
const bytes=h=>Uint8Array.from(h.match(/../g)||[],v=>parseInt(v,16))
const utf=v=>new TextEncoder().encode(v)
async function key(secret){return crypto.subtle.importKey('raw',utf(secret),{name:'HMAC',hash:'SHA-256'},false,['sign','verify'])}
const sign=async(k,value)=>hex(await crypto.subtle.sign('HMAC',k,utf(value)))
const payload=(slug,bucket,ts,body)=>JSON.stringify(['terreno-ingress-v2',slug,bucket,ts,body])
export function normalizarIP(ip){
 if(typeof ip!=='string'||ip.length>64||ip.trim()!==ip)return null
 if(/^[0-9.]+$/.test(ip)){const p=ip.split('.');return p.length===4&&p.every(x=>/^(0|[1-9][0-9]{0,2})$/.test(x)&&Number(x)<=255)?p.join('.'):null}
 if(!/^[a-f0-9:.]+$/i.test(ip)||!ip.includes(':'))return null
 try{return new URL('http://['+ip+']/').hostname.toLowerCase()}catch{return null}
}
export async function firmarIngreso(secret,ip,slug,body,now=Date.now()){
 const normalized=normalizarIP(ip)
 if(typeof secret!=='string'||secret.length<32||!normalized)throw Error('Ingreso no configurado')
 const k=await key(secret),bucket=await sign(k,JSON.stringify(['terreno-ip-v2',normalized])),ts=String(Math.floor(now/1000))
 return {'X-Terreno-Bucket':bucket,'X-Terreno-Time':ts,'X-Terreno-Signature':await sign(k,payload(slug,bucket,ts,body))}
}
export async function verificarIngreso(req,{required,secret,slug,body,now=Date.now()}){
 if(!required)return {ok:true,bucket:null}
 if(typeof secret!=='string'||secret.length<32)return {ok:false,status:503}
 const b=req.headers.get('X-Terreno-Bucket')||'',t=req.headers.get('X-Terreno-Time')||'',s=req.headers.get('X-Terreno-Signature')||''
 if(!/^[a-f0-9]{64}$/.test(b)||!/^\d{10}$/.test(t)||!/^[a-f0-9]{64}$/.test(s)||Math.abs(Math.floor(now/1000)-Number(t))>60)return {ok:false,status:403}
 try{return await crypto.subtle.verify('HMAC',await key(secret),bytes(s),utf(payload(slug,b,t,body)))?{ok:true,bucket:b}:{ok:false,status:403}}catch{return {ok:false,status:403}}
}
