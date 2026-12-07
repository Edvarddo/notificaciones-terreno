// Logs contain only server-generated correlation ID, fixed endpoint, status and duration.
// Never log request/response bodies, raw exceptions, tokens, URLs or headers.
export function observarV2(endpoint,handler,emit=event=>console.log(JSON.stringify(event))){
 return async req=>{
  const id=crypto.randomUUID(),started=performance.now()
  let response
  try{response=await handler(req)}catch{response=new Response(JSON.stringify({ok:false,error:'Servicio no disponible'}),{status:503,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}})}
  const headers=new Headers(response.headers)
  headers.set('X-Request-Id',id)
  headers.set('Access-Control-Expose-Headers','X-Request-Id, Retry-After')
  const status=response.status
  const event={event:'terreno.request.v2',endpoint,request_id:id,status,duration_ms:Math.max(0,Math.round(performance.now()-started)),level:status>=500?'error':status>=400?'warn':'info'}
  try{emit(event)}catch{/* Logging must never break the request. */}
  return new Response(response.body,{status,statusText:response.statusText,headers})
 }
}
