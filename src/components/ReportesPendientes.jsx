import {useEffect,useId,useState} from 'react'
import {mutacionSegura} from '../services/terrenoSeguro.js'
import IconReload from './IconReload.jsx'
import './ReportesPendientes.css'
const labels={pendiente:'Pendiente de envío',enviando:'Enviando correo',enviado:'Enviado',revision:'Revisar envío'}
const fechaHora=v=>v&&Number.isFinite(Date.parse(v))?new Intl.DateTimeFormat('es-CL',{timeZone:'America/Santiago',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(v)):null
export default function ReportesPendientes({fecha,sessionUserId}){
 const [items,setItems]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[open,setOpen]=useState(false)
 const contentId=useId()
 async function cargar(){
  setBusy(true);setError('')
  try{const r=await mutacionSegura('listar_reportes',{fecha});setItems(Array.isArray(r)?r:[])}catch(e){setItems([]);setError(e.message||'No se pudo consultar reportes')}finally{setBusy(false)}
 }
 useEffect(()=>{setItems([]);setOpen(false);setError('')},[fecha,sessionUserId])
 async function recuperar(carga_id){
  setBusy(true);setError('')
  try{await mutacionSegura('recuperar_reporte',{carga_id});await cargar()}catch(e){setError(e.message||'No se pudo procesar el reporte')}finally{setBusy(false)}
 }
 return <section className="reportes-cierre" aria-label="Reportes de cierre">
  <div className="reportes-cierre-cabecera">
   <button className="reportes-cierre-toggle" type="button" onClick={()=>{const next=!open;setOpen(next);if(next)cargar()}} aria-expanded={open} aria-controls={contentId}>
    <svg className="reportes-cierre-icono" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m2 6 10 7L22 6"/></svg>
    <span className="reportes-cierre-titulo">Reportes enviados por correo<small>Historial de cargas finalizadas</small></span>
    <svg className="reportes-cierre-chevron" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6"/></svg>
   </button>
   {open&&<button className="reportes-cierre-actualizar" type="button" disabled={busy} onClick={cargar} aria-label="Actualizar reportes" title="Actualizar reportes"><IconReload/><span>Actualizar</span></button>}
  </div>
  <div id={contentId} hidden={!open} className="reportes-cierre-contenido" aria-busy={busy}>
   {error&&<p role="alert" className="reportes-cierre-error">{error}</p>}
   {busy&&<p role="status" className="reportes-cierre-nota">Consultando reportes…</p>}
   {items.some(r=>r.estado==='enviado')&&<p className="reportes-cierre-nota">Enviado significa que el servicio de correo aceptó el reporte.</p>}
   {!busy&&!error&&items.length===0&&<p className="reportes-cierre-nota">No hay reportes de cierre para esta fecha.</p>}
   {items.map(r=><div key={r.carga_id} className="reportes-cierre-fila">
    <div className="reportes-cierre-resumen">
     <div className="reportes-cierre-datos">
      <strong>{Number.isSafeInteger(r.numero_carga)&&r.numero_carga>0?'Carga N.º '+r.numero_carga:'Carga finalizada'}{r.usuario?' · '+r.usuario:''}</strong>
      {fechaHora(r.cerrada_en)&&<span>Cierre: {fechaHora(r.cerrada_en)}</span>}
      {Number.isSafeInteger(r.notificaciones)&&r.notificaciones>=0&&<span>{r.notificaciones} {r.notificaciones===1?'notificación':'notificaciones'} · Archivo Excel</span>}
      {r.estado==='enviado'&&fechaHora(r.enviado_en)&&<span>Correo enviado: {fechaHora(r.enviado_en)}</span>}
     </div>
     <span className={'reportes-cierre-estado estado-'+(Object.hasOwn(labels,r.estado)?r.estado:'desconocido')}><i aria-hidden="true"/>{labels[r.estado]||'Estado desconocido'}</span>
    </div>
    {r.estado==='pendiente'&&<button className="reportes-cierre-procesar" type="button" disabled={busy} onClick={()=>recuperar(r.carga_id)}>Procesar reporte pendiente</button>}
    {r.estado==='revision'&&<p className="reportes-cierre-nota">Consultar al administrador antes de reenviar. No se realizará un reenvío automático.</p>}
   </div>)}
  </div>
 </section>
}
