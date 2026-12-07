// Candidate OTPs are domain-separated, user-bound HMACs, not legacy hashes.
export async function hashCodigoV2(secret,userId,fecha,code){
 if(typeof secret!=='string'||!secret||!userId||!fecha||!code)throw Error('Configuración OTP inválida')
 const encoder=new TextEncoder()
 const key=await crypto.subtle.importKey('raw',encoder.encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign'])
 const raw=await crypto.subtle.sign('HMAC',key,encoder.encode(JSON.stringify(['terreno-otp-v2',userId.toLowerCase(),fecha,code])))
 return Array.from(new Uint8Array(raw),b=>b.toString(16).padStart(2,'0')).join('')
}
export function codigoAleatorioV2(random=bytes=>crypto.getRandomValues(bytes)){
 const bytes=new Uint32Array(1)
 const limit=4294000000 // Largest multiple of 1,000,000 below 2^32.
 do{random(bytes)}while(bytes[0]>=limit)
 return String(bytes[0]%1000000).padStart(6,'0')
}
export async function leerSolicitudOTP(req){
 if(!req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))return {status:415}
 const reader=req.body?.getReader()
 if(!reader)return {status:400}
 let total=0
 const decoder=new TextDecoder()
 let text=''
 try{
  while(true){
   const {done,value}=await reader.read()
   if(done)break
   total+=value.byteLength
   if(total>1024){await reader.cancel();return {status:413}}
   text+=decoder.decode(value,{stream:true})
  }
  text+=decoder.decode()
  const body=JSON.parse(text)
  return body&&typeof body==='object'&&!Array.isArray(body)?{status:200,body}:{status:400}
 }catch{return {status:400}}
 finally{reader.releaseLock()}
}
