import {createInterface} from 'node:readline'
import {pathToFileURL} from 'node:url'
const endpoints=new Set(['get-access-users-v2','request-daily-code-v2','verify-daily-code-v2','validate-access-session-v2','admin-users-v2','terreno-seguro-v2'])
export function resumirEventos(lines){
 const groups=new Map(),seen=new Set()
 for(const line of lines){
  let e;try{e=typeof line==='string'?JSON.parse(line):line}catch{continue}
  if(e?.event!=='terreno.request.v2'||!endpoints.has(e.endpoint)||!Number.isInteger(e.status)||e.status<100||e.status>599||!Number.isFinite(e.duration_ms)||e.duration_ms<0||typeof e.request_id!=='string'||! /^[a-f0-9-]{36}$/.test(e.request_id)||seen.has(e.request_id))continue
  seen.add(e.request_id)
  const v=groups.get(e.endpoint)||{endpoint:e.endpoint,total:0,errores5xx:0,limitados:0,lentos:0}
  v.total++;if(e.status>=500)v.errores5xx++;if(e.status===429)v.limitados++;if(e.duration_ms>=5000)v.lentos++
  groups.set(e.endpoint,v)
 }
 const resumen=[...groups.values()],alertas=[]
 for(const v of resumen){
  if(v.errores5xx>=3&&v.errores5xx/v.total>=.05)alertas.push({endpoint:v.endpoint,tipo:'errores5xx'})
  if(v.limitados>=10)alertas.push({endpoint:v.endpoint,tipo:'limites'})
  if(v.lentos>=5&&v.lentos/v.total>=.1)alertas.push({endpoint:v.endpoint,tipo:'latencia'})
 }
 return {estado:!resumen.length?'sin_datos':alertas.length?'alerta':'sin_alertas',resumen,alertas}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 // Input must be an externally selected recent window (e.g. last 15 minutes), not entire history.
 const lines=[];for await(const line of createInterface({input:process.stdin}))if(lines.length<100000)lines.push(line)
 const result=resumirEventos(lines)
 console.log(JSON.stringify(result))
 process.exitCode=result.estado==='alerta'?2:result.estado==='sin_datos'?3:0
}
