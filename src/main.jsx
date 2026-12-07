import { backendSeguro } from './services/terrenoSeguro.js'
import { lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import './App.css'
import { SOLO_LECTURA } from './utils/soloLectura.js'
const App = lazy(() => import('./App.jsx'))
const AuthGate = lazy(() => import('./components/AuthGate'))
const MonitoreoLive = lazy(() => import('./pages/MonitoreoLive'))
import { ToastProvider } from './context/ToastContext'

const ResumenMensual = lazy(() => import('./pages/ResumenMensual.jsx'))

const esMonitoreoPublico = /^\/monitoreo-publico\/?$/i.test(window.location.pathname)
const esResumenMensual = /^\/resumen-mensual\/?$/i.test(window.location.pathname)

function PublicMonitorApp() {
  const hoy = new Date()
  const y = hoy.getFullYear()
  const m = String(hoy.getMonth() + 1).padStart(2, '0')
  const d = String(hoy.getDate()).padStart(2, '0')
  const fechaCertificacion = `${y}-${m}-${d}`

  return (
    <MonitoreoLive
      fechaCertificacion={fechaCertificacion}
      cargaId={null}
      soloLectura
      esperandoCargaActiva={false}
    />
  )
}

const rootElement = document.getElementById('root')
const root =
  globalThis.__NOTIFICACIONES_APP_ROOT__ || createRoot(rootElement)

globalThis.__NOTIFICACIONES_APP_ROOT__ = root
root.render(
  <>
  {(SOLO_LECTURA || import.meta.env.VITE_PREVIEW_ENV === "true") && <div role="status" style={{background:"#fff3cd",color:"#654c00",padding:"8px 16px",textAlign:"center",fontSize:13}}>{backendSeguro ? "Candidato v2 · Entorno independiente" : "Desarrollo · Datos de producción"} · {SOLO_LECTURA ? "Solo consulta" : backendSeguro ? "Validación aislada" : "Los cambios afectan registros reales"}</div>}
  <Suspense fallback={<p role="status">Cargando…</p>}>
  {esMonitoreoPublico ? (
    backendSeguro ? <ToastProvider><AuthGate><PublicMonitorApp /></AuthGate></ToastProvider> : <PublicMonitorApp />
  ) : esResumenMensual ? (
    backendSeguro ? <ToastProvider><AuthGate><ResumenMensual /></AuthGate></ToastProvider> : <ResumenMensual />
  ) : (
    <ToastProvider>
      <AuthGate>
        <App />
      </AuthGate>
    </ToastProvider>
  )}
  </Suspense>
  </>,
)

if (import.meta.hot) {
  import.meta.hot.dispose(() => {
    root.unmount()
    delete globalThis.__NOTIFICACIONES_APP_ROOT__
  })
}

// // Register service worker (basic)
// if ('serviceWorker' in navigator) {
//   window.addEventListener('load', () => {
//     navigator.serviceWorker
//       .register('/sw.js')
//       .catch(() => {})
//   })
// }
