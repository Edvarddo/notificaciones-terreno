// Bounded streaming JSON parser. No unbounded request.text() allocation.
export async function leerJsonLimitado(req,maxBytes,{allowEmpty=false}={}){
 const type=(req.headers.get('content-type')||'').split(';')[0].trim().toLowerCase()
 if(type!=='application/json')return {status:415}
 const declared=req.headers.get('content-length')
 if(declared!==null&&/^\d+$/.test(declared)&&Number(declared)>maxBytes)return {status:413}
 const reader=req.body?.getReader()
 if(!reader)return allowEmpty?{status:200,body:{}}:{status:400}
 let total=0,text=''
 const decoder=new TextDecoder('utf-8',{fatal:true})
 try{
  while(true){
   const {done,value}=await reader.read()
   if(done)break
   total+=value.byteLength
   if(total>maxBytes){await reader.cancel().catch(()=>{});return {status:413}}
   text+=decoder.decode(value,{stream:true})
  }
  text+=decoder.decode()
  const body=allowEmpty&&!text?{}:JSON.parse(text)
  return body&&typeof body==='object'&&!Array.isArray(body)?{status:200,body}:{status:400}
 }catch{return {status:400}}
 finally{reader.releaseLock()}
}
