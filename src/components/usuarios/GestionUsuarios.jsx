import AuditoriaOperativa from './AuditoriaOperativa.jsx'
import {backendSeguro} from '../../services/terrenoSeguro.js'
import {useCallback,useEffect,useMemo,useState} from 'react'
import {Users,UserRoundPlus,Search,RefreshCw,Mail,ShieldCheck,UserRound,Power,CheckCircle2,XCircle,Crown,ArrowLeft} from 'lucide-react'
import {consultarAdministracion} from '../../services/usuariosService'
import '../../styles/usuarios/gestionUsuarios.css'
export default function GestionUsuarios({onVolver}) {
  const [vista,setVista]=useState('usuarios')
  const [usuarios,setUsuarios]=useState([])
  const [error,setError]=useState('')
  const [cargando,setCargando]=useState(true)
  const [ocupado,setOcupado]=useState(false)
  const [busqueda,setBusqueda]=useState('')
  const [nuevo,setNuevo]=useState({initials:'',email:''})
  const cargar=useCallback(async()=>{setCargando(true);const r=await consultarAdministracion('list');if(r.ok){setUsuarios(r.users||[]);setError('')}else{setError(r.error||'No se pudo verificar la sesión de administrador');setUsuarios([])}setCargando(false)},[])
  useEffect(()=>{cargar()},[cargar])
  async function ejecutar(action,data){setOcupado(true);setError('');const r=await consultarAdministracion(action,data);if(!r.ok)setError(r.error||'Operación rechazada');else await cargar();setOcupado(false);return r.ok}
  async function crear(e){e.preventDefault();const ok=await ejecutar('create',{initials:nuevo.initials.trim().toUpperCase(),email:nuevo.email.trim().toLowerCase()});if(ok)setNuevo({initials:'',email:''})}
  const filtrados=useMemo(()=>usuarios.filter(u=>`${u.initials} ${u.email}`.toLowerCase().includes(busqueda.trim().toLowerCase())),[usuarios,busqueda])
  function fechaRegistro(value){if(!value)return '—';const d=new Date(value);return Number.isNaN(d.getTime())?'—':<><span>{d.toLocaleDateString('es-CL')}</span><small>{d.toLocaleTimeString('es-CL',{hour:'2-digit',minute:'2-digit'})}</small></>}
  return <section className="gestion-usuarios">
    <header className="usuarios-cabecera"><div><h2>Gestión de usuarios</h2><p>Accesos mediante códigos individuales por correo.</p></div><button type="button" className="usuarios-volver" onClick={onVolver}><ArrowLeft size={17}/>Volver al formulario</button></header>
    {backendSeguro&&<nav className="auditoria-nav" aria-label="Administración"><button type="button" className="usuarios-actualizar" aria-pressed={vista==='usuarios'} onClick={()=>setVista('usuarios')}>Usuarios</button><button type="button" className="usuarios-actualizar" aria-pressed={vista==='auditoria'} onClick={()=>setVista('auditoria')}>Auditoría y diagnóstico</button></nav>}
    {backendSeguro&&vista==='auditoria'?<AuditoriaOperativa/>:<>
    {error&&<p role="alert" className="usuarios-error">{error}</p>}
    <form className="usuarios-crear usuarios-panel" onSubmit={crear}>
      <div className="usuarios-seccion-encabezado"><span className="usuarios-seccion-icono"><UserRoundPlus size={24}/></span><div><h3>Nuevo usuario</h3><p>Registra un nuevo usuario para el sistema de notificaciones.</p></div></div>
      <div className="usuarios-crear-campos"><label>Iniciales<div className="usuarios-input"><UserRound size={18}/><input required maxLength={12} value={nuevo.initials} onChange={e=>setNuevo(v=>({...v,initials:e.target.value}))} placeholder="Ej: ABC"/></div></label><label>Correo electrónico<div className="usuarios-input"><Mail size={18}/><input required type="email" value={nuevo.email} onChange={e=>setNuevo(v=>({...v,email:e.target.value}))} placeholder="usuario@correo.com"/></div></label><button className="usuarios-crear-boton" disabled={ocupado||cargando}><UserRoundPlus size={18}/>Crear usuario</button></div>
    </form>
    <section className="usuarios-listado usuarios-panel"><div className="usuarios-listado-titulo"><div className="usuarios-seccion-encabezado"><span className="usuarios-seccion-icono"><Users size={24}/></span><div><h3>Usuarios registrados</h3><p>Administra los accesos, roles y estado de los usuarios del sistema.</p></div></div><div className="usuarios-herramientas"><label className="usuarios-buscador"><Search size={18}/><input aria-label="Buscar usuarios" value={busqueda} onChange={e=>setBusqueda(e.target.value)} placeholder="Buscar por iniciales o correo..."/></label><button className="usuarios-actualizar" type="button" onClick={cargar} disabled={ocupado||cargando}><RefreshCw size={17}/>Actualizar</button></div></div>
      {cargando?<p className="usuarios-info">Cargando usuarios…</p>:<div className="usuarios-tabla-scroll"><table><thead><tr><th>Iniciales</th><th>Correo electrónico</th><th>Rol</th><th>Estado</th><th>Fecha de registro</th><th>Acciones</th></tr></thead><tbody>{filtrados.map(u=><tr key={u.id}><td><div className="usuarios-identidad"><span className="usuarios-avatar">{String(u.initials||'?').slice(0,2).toUpperCase()}</span><strong>{u.initials}</strong></div></td><td className="usuarios-correo">{u.email}</td><td><span className={`usuarios-rol ${u.role==='admin'?'usuarios-rol-admin':''}`}>{u.role==='admin'?<Crown size={15}/>:<UserRound size={15}/ >}{u.role==='admin'?'Administrador':'Usuario'}</span></td><td><span className={`usuarios-estado ${u.active?'usuarios-activo':'usuarios-inactivo'}`}>{u.active?<CheckCircle2 size={15}/>:<XCircle size={15}/ >}{u.active?'Activo':'Inactivo'}</span></td><td className="usuarios-fecha">{fechaRegistro(u.created_at)}</td><td><div className="usuarios-acciones"><button className={u.active?'usuarios-desactivar':'usuarios-activar'} disabled={ocupado} type="button" onClick={()=>{if(window.confirm(`¿${u.active?'Desactivar':'Activar'} a ${u.initials}?`))ejecutar('set_active',{id:u.id,active:!u.active})}}><Power size={15}/>{u.active?'Desactivar':'Activar'}</button><button className="usuarios-cambiar-rol" disabled={ocupado} type="button" onClick={()=>{if(window.confirm(`¿${u.role==='admin'?'Quitar permisos administrativos de':'Dar permisos administrativos a'} ${u.initials}?`))ejecutar('set_role',{id:u.id,role:u.role==='admin'?'user':'admin'})}}>{u.role==='admin'?<ShieldCheck size={15}/>:<Crown size={15}/ >}{u.role==='admin'?'Quitar admin':'Hacer admin'}</button></div></td></tr>)}</tbody></table>{!filtrados.length&&<p className="usuarios-info">{usuarios.length?'No hay usuarios que coincidan con la búsqueda.':'No hay usuarios registrados.'}</p>}</div>}
    </section>
    </>}
  </section>
}
