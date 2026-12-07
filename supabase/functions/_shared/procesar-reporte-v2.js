// Internal worker building block. Never call from a public route.
// No automatic resend on ambiguous delivery: reconcile with the provider first.
export function createReportProcessor({reserve,render,send,finish}) {
  return async cargaId=>{
    let job
    try {job=await reserve(cargaId)}catch{return {status:'unavailable'}}
    if(!job)return {status:'not_reserved'}
    let providerId=null
    try{
      const report=await render(job.snapshot)
      const response=await send(report,{idempotencyKey:'terreno-cierre-'+cargaId})
      if(typeof response?.id!=='string'||!response.id.trim())throw Error('Unconfirmed delivery')
      providerId=response.id
    }catch{
      try{if(await finish(cargaId,job.intento_id,'revision',null))return {status:'revision'}}catch{}
      return {status:'reconcile'}
    }
    try{
      if(await finish(cargaId,job.intento_id,'enviado',providerId))return {status:'sent',providerId}
    }catch{}
    // A mail may have been accepted. Do not release the reservation or send again.
    return {status:'reconcile',providerId}
  }
}
