import { observarV2 } from '../_shared/observabilidad-v2.js'
import { verificarSesionV2 } from '../_shared/sesion-v2.js'
import {zipSync,strToU8} from 'npm:fflate@0.8.3'
import {crearClaseWorkbook} from '../_shared/xlsx-export-v2.js'
const Workbook=crearClaseWorkbook(zipSync,strToU8)
import { renderReporteV2 } from '../_shared/render-reporte-v2.ts'
import { createReportProcessor } from '../_shared/procesar-reporte-v2.js'
import { createResendSender } from '../_shared/resend-v2.js'
import { createClient } from 'npm:@supabase/supabase-js@2.104.0'
import { createHandler, rpcForAction } from './handler.js'

const url = Deno.env.get('SUPABASE_URL')!
const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } })
const origins = (Deno.env.get('TERRENO_V2_ALLOWED_ORIGINS') || '').split(',').map(x => x.trim()).filter(Boolean)

const from = Deno.env.get('ACCESS_CODE_FROM_EMAIL') || ''
const to = (Deno.env.get('ACCESS_CODE_RECIPIENT_EMAILS')||'').split(/[;,\n]+/).map(x=>x.trim()).filter(Boolean)
const apiKey = Deno.env.get('RESEND_API_KEY') || ''
async function rpc(name:string,args:Record<string,unknown>){
  const {data,error}=await db.rpc(name,args)
  if(error)throw new Error('RPC failed')
  return data
}
const processReport = createReportProcessor({
  reserve: (id:string)=>rpc('terreno_reservar_reporte_v2',{p_carga:id}),
  render: (snapshot:unknown)=>renderReporteV2(snapshot,{Workbook,from,to}),
  send:createResendSender({apiKey}),
  finish:(id:string,attempt:string,state:string,provider:string|null)=>rpc('terreno_resultado_reporte_v2',{p_carga:id,p_intento:attempt,p_estado:state,p_proveedor:provider})
})

Deno.serve(observarV2('terreno-seguro-v2',createHandler({
  origins,
  verifySession: (bearer:string)=>verificarSesionV2(db,bearer.replace(/^Bearer /i,'')),
  execute: async (actor: string, action: string, payload: any) => {
    if(action==='obtener_manual'){
      const names: Record<string,string>={terreno:'REBAJAR-TERRENOF',carabineros:'REBAJA-CARABINEROS',celular:'MANUAL-INSTALACION-CELULAR-PJUD'}
      const filename=names[payload.id]+'.'+payload.formato
      const {data,error}=await db.storage.from('manuales-privados').createSignedUrl(filename,120,(payload.formato==='docx'||payload.descargar===true)?{download:filename}:{})
      return error?{error:{code:'P0002'}}:{data:{url:data.signedUrl},error:null}
    }
    const enviar=['cerrar_carga','recuperar_reporte'].includes(action)
    if(enviar && (!apiKey||!from||!to.length))return {error:{code:'XX000'}}
    const result=await db.rpc(rpcForAction(action), {p_actor:actor,p_action:action,p_payload:payload})
    if(result.error||!enviar||result.data?.estado!=='pendiente')return result
    const report=await processReport(result.data.carga_id)
    return {...result,data:{...result.data,estado:report.status==='sent'?'enviado':report.status==='revision'||report.status==='reconcile'?'revision':'pendiente'}}
  },
})))
