// Integrate inside both existing auth handlers at cutover, not a bypassable public wrapper.
export function createAccessGuard({consume}) {
  return async (userId,operation,bucket=/** @type {string|null} */ (null))=>{
    if (!['solicitar','verificar'].includes(operation) || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(userId))) return {allowed:false,status:400}
    try {
      const {data,error}=await consume(userId,operation,bucket)
      if(error || typeof data?.allowed!=='boolean') return {allowed:false,status:503}
      if(!data.allowed) return {allowed:false,status:429,retryAfter:Math.max(1,Number(data.retry_after)||120)}
      return {allowed:true,status:200}
    }catch{return {allowed:false,status:503}}
  }
}
