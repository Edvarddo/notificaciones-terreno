import {useEffect,useId,useState} from 'react'
import {mutacionSegura} from '../services/terrenoSeguro.js'
import IconReload from './IconReload.jsx'
import './ReportesPendientes.css'
const labels={pendiente:'Pendiente de envío',enviando:'En proceso',enviado:'Aceptado por proveedor',revision:'Requiere revisión'}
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
    <svg className="reportes-cierre-icono" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M8 13h8M8 17h6"/></svg>
    <span>Estado de reportes de cierre</span>
    <svg className="reportes-cierre-chevron" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 18 6-6-6-6"/></svg>
   </button>
   {open&&<button className="reportes-cierre-actualizar" type="button" disabled={busy} onClick={cargar} aria-label="Actualizar reportes" title="Actualizar reportes"><IconReload/><span>Actualizar</span></button>}
  </div>
  <div id={contentId} hidden={!open} className="reportes-cierre-contenido" aria-busy={busy}>
   {error&&<p role="alert" className="reportes-cierre-error">{error}</p>}
   {busy&&<p role="status" className="reportes-cierre-nota">Consultando reportes…</p>}
   {!busy&&!error&&items.length===0&&<p className="reportes-cierre-nota">No hay reportes de cierre para esta fecha.</p>}
   {items.map(r=><div key={r.carga_id} className="reportes-cierre-fila">
    <div className="reportes-cierre-resumen">
     <strong>Bitácora {r.carga_id.slice(0,8).toUpperCase()}</strong>
     <span className={'reportes-cierre-estado estado-'+(Object.hasOwn(labels,r.estado)?r.estado:'desconocido')}><i aria-hidden="true"/>{labels[r.estado]||'Estado desconocido'}</span>
    </div>
    {r.estado==='pendiente'&&<button className="reportes-cierre-procesar" type="button" disabled={busy} onClick={()=>recuperar(r.carga_id)}>Procesar reporte pendiente</button>}
    {r.estado==='revision'&&<p className="reportes-cierre-nota">Consultar al administrador antes de reenviar. No se realizará un reenvío automático.</p>}
   </div>)}
  </div>
 </section>
}
