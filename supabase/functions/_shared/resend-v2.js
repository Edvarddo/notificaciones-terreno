export function createResendSender({apiKey,fetchImpl=fetch}){
  return async (report,{idempotencyKey})=>{
    if(!apiKey || !idempotencyKey)throw Error('Proveedor no configurado')
    const r=await fetchImpl('https://api.resend.com/emails',{
      method:'POST',headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json','Idempotency-Key':idempotencyKey},
      body:JSON.stringify(report),signal:AbortSignal.timeout(20000),
    })
    if(!r.ok)throw Error('Proveedor no confirmó la solicitud')
    const body=await r.json()
    if(typeof body?.id!=='string'||!body.id)throw Error('Confirmación incompleta')
    return {id:body.id}
  }
}
