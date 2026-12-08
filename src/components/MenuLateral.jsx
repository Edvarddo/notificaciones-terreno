import { ClipboardList, History, Radio, UsersRound, CalendarDays, BookOpen } from 'lucide-react'

export default function MenuLateral({ vistaManuales, onIrManuales, vistaConsulta, onIrConsulta, onIrFormulario, onIrMonitoreo, vistaMonitoreo, vistaUsuarios, vistaResumenMensual, onIrResumenMensual, esAdmin, estadoAdmin, onIrUsuarios }) {
  return (
    <aside className="app-nav-sidebar" aria-label="Navegación principal">
      <div className="app-nav-brand"><div className="app-nav-logo">N</div><div><strong>Notificaciones</strong><span>Panel de gestión</span></div></div>
      <div className="app-nav-section">MENÚ PRINCIPAL</div>
      <nav className="app-nav-items" aria-label="Secciones">
        <button type="button" className={`app-nav-link ${!vistaManuales && !vistaConsulta && !vistaMonitoreo && !vistaUsuarios && !vistaResumenMensual ? 'activo' : ''}`} aria-current={!vistaManuales && !vistaConsulta && !vistaMonitoreo && !vistaUsuarios && !vistaResumenMensual ? 'page' : undefined} onClick={onIrFormulario}><ClipboardList size={19}/><span>Formulario principal</span></button>
        <button type="button" className={`app-nav-link ${vistaConsulta ? 'activo' : ''}`} aria-current={vistaConsulta ? 'page' : undefined} onClick={onIrConsulta}><History size={19}/><span>Consulta de notificaciones</span></button>
        <button type="button" className={`app-nav-link ${vistaResumenMensual ? 'activo' : ''}`} aria-current={vistaResumenMensual ? 'page' : undefined} onClick={onIrResumenMensual}><CalendarDays size={19}/><span>Resumen mensual</span></button>
        <button type="button" className={`app-nav-link ${vistaMonitoreo ? 'activo' : ''}`} aria-current={vistaMonitoreo ? 'page' : undefined} onClick={onIrMonitoreo}><Radio size={19}/><span>Monitoreo en vivo</span></button>
        <button type="button" className={`app-nav-link ${vistaManuales ? 'activo' : ''}`} aria-current={vistaManuales ? 'page' : undefined} onClick={onIrManuales}><BookOpen size={19}/><span>Manuales y documentación</span></button>
        {esAdmin && <button type="button" className={`app-nav-link ${vistaUsuarios ? 'activo' : ''}`} onClick={onIrUsuarios} aria-current={vistaUsuarios ? 'page' : undefined}><UsersRound size={19}/><span>Gestión de usuarios</span></button>}
      </nav>
      <div className="app-nav-footer">Sistema de notificaciones<br/>Acceso rápido a las secciones{estadoAdmin && <span title={estadoAdmin} style={{display:"block",marginTop:8,overflowWrap:"anywhere"}}>Administración: {estadoAdmin}</span>}</div>
    </aside>
  )
}
