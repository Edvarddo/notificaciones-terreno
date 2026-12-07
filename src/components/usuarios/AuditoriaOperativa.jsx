import {evaluarAlertasOperativas} from '../../utils/alertasOperativas.js'
import {useEffect,useRef,useState} from 'react'
import {consultarAdministracion} from '../../services/usuariosService'
const fechaChile=()=>new Intl.DateTimeFormat('en-CA',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date())
const metrics=[['sesiones_activas','Sesiones activas'],['cargas_activas','Cargas activas'],['reportes_pendientes','Reportes pendientes'],['reportes_en_revision','Reportes en revisión'],['reportes_en_proceso','Reportes en proceso'],['reportes_aceptados_24h','Aceptados por proveedor (24 h)']]
const labels={insertar:'Registro creado',actualizar:'Registro modificado',eliminar:'Registro eliminado',create:'Usuario creado',set_active:'Cambio de estado',set_role:'Cambio de rol'}
const fechaHora=v=>v?new Date(v).toLocaleString('es-CL',{timeZone:'America/Santiago'}):'—'
export default function AuditoriaOperativa(){
 const [filtro,setFiltro]=useState(()=>({inicio:fechaChile(),fin:fechaChile(),tipo:'registros'}))
 const [aplicado,setAplicado]=useState(filtro),[datos,setDatos]=useState([]),[cursor,setCursor]=useState(null),[diag,setDiag]=useState(null)
 const [error,setError]=useState(''),[diagError,setDiagError]=useState(''),[busy,setBusy]=useState(false),[diagBusy,setDiagBusy]=useState(false)
 const seq=useRef(0),ds=useRef(0),diagEnCurso=useRef(false)
 const alertas=evaluarAlertasOperativas(diag)
 const errorTexto=r=>[r.error||'No se pudo consultar',r.requestId?'Referencia: '+r.requestId:null].filter(Boolean).join(' · ')
 async function cargar(f,antes=null){
  const id=++seq.current;setBusy(true);setError('')
  if(antes===null){setDatos([]);setCursor(null);setAplicado(f)}
  const r=await consultarAdministracion('auditoria',{...f,limit:25,antes_id:antes})
  if(id!==seq.current)return
  if(r.ok&&Array.isArray(r.eventos)){setDatos(v=>antes===null?r.eventos:[...v,...r.eventos]);setCursor(r.siguiente??null)}
  else {setDatos([]);setCursor(null);setError(errorTexto(r))}
  setBusy(false)
 }
 async function diagnostico(){
  if(diagEnCurso.current)return
  diagEnCurso.current=true
  const id=++ds.current;setDiagBusy(true);setDiagError('')
  const r=await consultarAdministracion('diagnostico')
  diagEnCurso.current=false
  if(id!==ds.current)return
  if(r.ok&&r.diagnostico)setDiag(r.diagnostico);else{setDiag(null);setDiagError(errorTexto(r))}
  setDiagBusy(false)
 }
 useEffect(()=>{
  void cargar(filtro);void diagnostico()
  const refresh=()=>{if(document.visibilityState==='visible'&&navigator.onLine)void diagnostico()}
  const interval=setInterval(refresh,60000)
  window.addEventListener('focus',refresh);window.addEventListener('online',refresh);document.addEventListener('visibilitychange',refresh)
  return()=>{clearInterval(interval);window.removeEventListener('focus',refresh);window.removeEventListener('online',refresh);document.removeEventListener('visibilitychange',refresh);seq.current++;ds.current++;diagEnCurso.current=false}
 },[])
 return <>
  <section className="usuarios-panel auditoria-panel">
   <div className="auditoria-cabecera"><div><h3>Estado operativo</h3><p>Contadores actualizados cada minuto mientras esta pestaña está visible. No comprueba la disponibilidad del proveedor de correo.</p></div><button className="usuarios-actualizar" disabled={diagBusy} onClick={diagnostico}>Actualizar estado</button></div>
   {diagError&&<p role="alert" className="usuarios-error">{diagError}</p>}
   {diagBusy&&<p role="status">Consultando estado…</p>}
   {diag&&<>{alertas.length>0?<aside role="status" className="auditoria-alertas"><strong>Alertas operativas</strong>{alertas.map(a=><p key={a.id}>{a.nivel==='alta'?'Atención: ':'Aviso: '}{a.texto}</p>)}</aside>:<p role="status">Sin alertas según los indicadores consultados.</p>}<div className="auditoria-metricas">{metrics.map(([k,label])=><div key={k}><span>{label}</span><strong>{diag[k]??'—'}</strong></div>)}</div><p>Bloqueos globales activos: {diag.bloqueos_globales?.length?diag.bloqueos_globales.join(', '):'Ninguno'}. Consulta: {fechaHora(diag.consultado_en)}</p></>}
  </section>
  <section className="usuarios-panel auditoria-panel">
   <h3>Auditoría de operaciones</h3><p>Eventos de seguridad v2. Se muestran campos modificados, no valores de registros ni datos personales de terceros.</p>
   <form className="auditoria-filtros" onSubmit={e=>{e.preventDefault();void cargar({...filtro})}}>
    <label>Tipo<select aria-label="Tipo" value={filtro.tipo} onChange={e=>setFiltro(v=>({...v,tipo:e.target.value}))}><option value="registros">Registros</option><option value="usuarios">Usuarios</option></select></label>
    <label>Desde<input type="date" required value={filtro.inicio} max={filtro.fin} onChange={e=>setFiltro(v=>({...v,inicio:e.target.value}))}/></label>
    <label>Hasta<input type="date" required value={filtro.fin} min={filtro.inicio} onChange={e=>setFiltro(v=>({...v,fin:e.target.value}))}/></label>
    <button className="usuarios-actualizar" disabled={busy}>Consultar auditoría</button>
   </form>
   {error&&<p role="alert" className="usuarios-error">{error}</p>}
   {busy&&<p role="status">Cargando eventos…</p>}
   <div className="usuarios-tabla-scroll"><table className="auditoria-tabla"><thead><tr><th>Fecha y hora (Chile)</th><th>Actor</th><th>Acción</th><th>Referencia</th><th>Detalle</th></tr></thead><tbody>{datos.map(r=><tr key={r.id}><td>{fechaHora(r.creado_en)}</td><td>{r.actor||'—'}</td><td>{labels[r.accion]||r.accion}</td><td>{aplicado.tipo==='registros'?'#'+r.registro_id:r.objetivo}</td><td>{aplicado.tipo==='registros'?(r.campos?.join(', ')||'—'):[r.rol_anterior&&r.rol_nuevo&&r.rol_anterior!==r.rol_nuevo?r.rol_anterior+' → '+r.rol_nuevo:null,typeof r.activo_nuevo==='boolean'?'Estado: '+(r.activo_nuevo?'activo':'inactivo'):null].filter(Boolean).join(' · ')||'—'}</td></tr>)}</tbody></table></div>
   {!busy&&!error&&!datos.length&&<p className="usuarios-info">No hay eventos v2 en el periodo seleccionado.</p>}
   {cursor!==null&&<button className="usuarios-actualizar" disabled={busy} onClick={()=>cargar(aplicado,cursor)}>Cargar más eventos</button>}
  </section>
 </>
}
