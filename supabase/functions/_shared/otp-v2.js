import {leerJsonLimitado} from './solicitud-v2.js'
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
export const leerSolicitudOTP=req=>leerJsonLimitado(req,1024)
