import {useEffect,useState} from 'react'
import {mutacionSegura} from '../services/terrenoSeguro.js'
const labels={pendiente:'Pendiente de envío',enviando:'En proceso',enviado:'Aceptado por proveedor',revision:'Requiere revisión'}
export default function ReportesPendientes({fecha,sessionUserId}){
 const [items,setItems]=useState([]),[busy,setBusy]=useState(false),[error,setError]=useState(''),[open,setOpen]=useState(false)
 async function cargar(){
  setBusy(true);setError('')
  try{const r=await mutacionSegura('listar_reportes',{fecha});setItems(Array.isArray(r)?r:[])}catch(e){setItems([]);setError(e.message||'No se pudo consultar reportes')}finally{setBusy(false)}
 }
 useEffect(()=>{setItems([]);setOpen(false);setError('')},[fecha,sessionUserId])
 async function recuperar(carga_id){
  setBusy(true);setError('')
  try{await mutacionSegura('recuperar_reporte',{carga_id});await cargar()}catch(e){setError(e.message||'No se pudo procesar el reporte')}finally{setBusy(false)}
 }
 return <section className="pendientes-panel" aria-label="Reportes de cierre">
  <button type="button" onClick={()=>{const next=!open;setOpen(next);if(next)cargar()}} aria-expanded={open}>Estado de reportes de cierre</button>
  {open&&<><div><button type="button" disabled={busy} onClick={cargar}>Actualizar reportes</button></div>
   {error&&<p role="alert">{error}</p>}
   {busy&&<p role="status">Consultando reportes…</p>}
   {!busy&&!error&&items.length===0&&<p>No hay reportes de cierre para esta fecha.</p>}
   {items.map(r=><div key={r.carga_id} className="pendiente-item"><strong>Bitácora {r.carga_id.slice(0,8).toUpperCase()}</strong><p>{labels[r.estado]||'Estado desconocido'}</p>
    {r.estado==='pendiente'&&<button type="button" disabled={busy} onClick={()=>recuperar(r.carga_id)}>Procesar reporte pendiente</button>}
    {r.estado==='revision'&&<p>Consultar al administrador antes de reenviar. No se realizará un reenvío automático.</p>}
   </div>)}
  </>}
 </section>
}
