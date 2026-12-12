import {backendSeguro} from './services/terrenoSeguro.js'
import ReportesPendientes from './components/ReportesPendientes.jsx'
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react'

import PermisoUbicacionGate from './components/PermisoUbicacionGate'

import { iniciarWatchGps, detenerWatchGps } from './utils/geolocalizacion'

import { MAPA_CODIGOS } from './constants/codigos'

import RegistroForm from './components/RegistroForm'

import RegistroTable from './components/RegistroTable'

import IconTrash from './components/IconTrash'

import MenuLateral from './components/MenuLateral'

const GestionUsuarios = lazy(() => import('./components/usuarios/GestionUsuarios'))

import { consultarAdministracion } from './services/usuariosService'

import ConfirmDialog from './components/ConfirmDialog'

import CodigoDialog from './features/CodigoDialog'

import LoteDialog from './features/LoteDialog'

import QrScannerModal from './components/QrScannerModal'

import useNotificaciones from './hooks/useNotificaciones'

import useLoteForm from './hooks/useLoteForm'

import useRegistroForm from './hooks/useRegistroForm'

import { extraerIdDesdeQr } from './utils/qr'

import { validarIdNotificacion } from './utils/validation'

const Manuales = lazy(() => import('./pages/Manuales'))
const ConsultaHistorico = lazy(() => import('./pages/ConsultaHistorico'))
const ResumenMensual = lazy(() => import('./pages/ResumenMensual'))

const MonitoreoLive = lazy(() => import('./pages/MonitoreoLive'))

import { determinarSiEsNoUrbanaDesdeGPS } from './utils/geolocalizacion'

import IconReload from './components/IconReload'

import { determinarZonaHeaderRapida } from './utils/geolocalizacion'

const ArbolCodigos = lazy(() => import('./pages/ArbolCodigos'))

import { useToast } from './context/ToastContext'

function App({ sessionUserId,

  sessionUserInitials,

  sessionRemainingLabel,

  onLogout, }) {

  const [dialogoCodigoAbierto, setDialogoCodigoAbierto] = useState(false)

  const [dialogoLoteAbierto, setDialogoLoteAbierto] = useState(false)

  const [dialogoCodigoLoteAbierto, setDialogoCodigoLoteAbierto] = useState(false)

  const [dialogoEliminarAbierto, setDialogoEliminarAbierto] = useState(false)

  const [confirmFinalizarAbierto, setConfirmFinalizarAbierto] = useState(false)

  const [confirmEliminarAbierto, setConfirmEliminarAbierto] = useState(false)

  const [scannerIndividualAbierto, setScannerIndividualAbierto] = useState(false)

  const [scannerLoteAbierto, setScannerLoteAbierto] = useState(false)

  const finalizarEnProcesoRef = useRef(false)

  const eliminarEnProcesoRef = useRef(false)

  const [finalizarEnProceso, setFinalizarEnProceso] = useState(false)

  const [eliminarEnProceso, setEliminarEnProceso] = useState(false)

  const inputIdRef = useRef(null)

  const [esVistaMovil, setEsVistaMovil] = useState(() => typeof window !== 'undefined' && window.matchMedia('(max-width: 899px)').matches)

  const [mostrarManuales, setMostrarManuales] = useState(false)
  const [mostrarConsulta, setMostrarConsulta] = useState(false)

  const [mostrarMonitoreo, setMostrarMonitoreo] = useState(false)

  const [mostrarUsuarios, setMostrarUsuarios] = useState(false)

  const [esAdmin, setEsAdmin] = useState(false)

  const [estadoAdmin, setEstadoAdmin] = useState('')

  const [menuAbierto, setMenuAbierto] = useState(false)

  const [mostrarResumenMensual, setMostrarResumenMensual] = useState(false)

  const hayModalAbierto =

    dialogoCodigoAbierto ||

    dialogoLoteAbierto ||

    dialogoCodigoLoteAbierto ||

    dialogoEliminarAbierto ||

    confirmFinalizarAbierto ||

    confirmEliminarAbierto ||

    scannerIndividualAbierto ||

    scannerLoteAbierto

  const [fechaCertificacion] = useState(() => {

    const hoy = new Date()

    const y = hoy.getFullYear()

    const m = String(hoy.getMonth() + 1).padStart(2, '0')

    const d = String(hoy.getDate()).padStart(2, '0')

    return `${y}-${m}-${d}`

  })

  const registro = useRegistroForm()

  const lote = useLoteForm()

  const codigoLimpioVista = registro.codigo.trim().toUpperCase()

  const descripcionCodigo = MAPA_CODIGOS[codigoLimpioVista] || ''

  const codigoLoteVista = lote.codigoLote.trim().toUpperCase()

  const descripcionCodigoLote = MAPA_CODIGOS[codigoLoteVista] || ''

  const enfocarId = () => {

    setTimeout(() => inputIdRef.current?.focus(), 50)

  }

  const obtenerHoraActual = () => {

    const ahora = new Date()

    const horas = String(ahora.getHours()).padStart(2, '0')

    const minutos = String(ahora.getMinutes()).padStart(2, '0')

    return `${horas}${minutos}`

  }

  const notificaciones = useNotificaciones({

    fechaCertificacion,

    enfocarId,

    sessionUserId,

  })

  const [ultimoIdAgregadoLote, setUltimoIdAgregadoLote] = useState('')

  const ultimoIdAgregadoLoteTimer = useRef(null)

  const irAConsulta = () => {
    setMostrarManuales(false)

    if (esVistaMovil) return

    setMostrarArbolCodigos(false)

    setMostrarUsuarios(false)

    setMostrarResumenMensual(false)
    setMostrarConsulta(true)

    setMostrarMonitoreo(false)

    setMenuAbierto(false)

    setScannerIndividualAbierto(false)

    setScannerLoteAbierto(false)

  }

  const irAFormulario = () => {
    setMostrarManuales(false)

    setMostrarUsuarios(false)

    setMostrarArbolCodigos(false)

    setMostrarConsulta(false)

    setMostrarResumenMensual(false)

    setMostrarMonitoreo(false)

    setMenuAbierto(false)

    setScannerIndividualAbierto(false)

    setScannerLoteAbierto(false)

  }

  const irAResumenMensual = () => {
    setMostrarManuales(false)
    if (esVistaMovil) return
    setMostrarResumenMensual(true)
    setMostrarConsulta(false)
    setMostrarMonitoreo(false)
    setMostrarUsuarios(false)
    setMostrarArbolCodigos(false)
    setMenuAbierto(false)
    setScannerIndividualAbierto(false)
    setScannerLoteAbierto(false)
  }

  const irAMonitoreo = () => {
    setMostrarManuales(false)

    setMostrarUsuarios(false)

    if (esVistaMovil) return

    setMostrarArbolCodigos(false)

    setMostrarResumenMensual(false)
    setMostrarMonitoreo(true)

    setMostrarConsulta(false)

    setMenuAbierto(false)

    setScannerIndividualAbierto(false)

    setScannerLoteAbierto(false)

  }

  useEffect(() => {

    const media = window.matchMedia('(max-width: 899px)')

    const actualizar = () => {

      setEsVistaMovil(media.matches)

      if (media.matches) {

        setMostrarConsulta(false)

        setMostrarResumenMensual(false)

        setMostrarMonitoreo(false)

        setMostrarUsuarios(false)

      }

    }

    actualizar()

    media.addEventListener('change', actualizar)

    return () => media.removeEventListener('change', actualizar)

  }, [])

  useEffect(() => {

    let cancelado = false

    const verificar = async () => {

      if (!sessionUserId) { setEsAdmin(false); setEstadoAdmin(''); return }

      const resultado = await consultarAdministracion('me')

      if (cancelado) return

      const autorizado = resultado.ok === true && resultado.isAdmin === true

      setEsAdmin(autorizado)

      setEstadoAdmin(autorizado ? '' : (resultado.error || 'La sesión no tiene permisos administrativos'))

      if (!autorizado) setMostrarUsuarios(false)

    }

    verificar()

    window.addEventListener('focus', verificar)

    return () => { cancelado = true; window.removeEventListener('focus', verificar) }

  }, [sessionUserId])

  const irAUsuarios = () => {
    setMostrarManuales(false)

    if (esVistaMovil || !esAdmin) return

    setMostrarResumenMensual(false)
    setMostrarUsuarios(true)

    setMostrarConsulta(false)

    setMostrarMonitoreo(false)

    setMostrarArbolCodigos(false)

  }

  const { showToast } = useToast()

  useEffect(() => {

    enfocarId()

  }, [])

  const [mostrarArbolCodigos, setMostrarArbolCodigos] = useState(false)

  useEffect(() => {

    const body = document.body

    if (hayModalAbierto) {

      body.classList.add('modal-abierto')

    } else {

      body.classList.remove('modal-abierto')

    }

    return () => {

      body.classList.remove('modal-abierto')

    }

  }, [hayModalAbierto])

  const toggleQrIndividual = () => {

    if (notificaciones.cargaFinalizada) {

      notificaciones.setErrorMsg('La carga se está cerrando. Espera un momento.')

      return

    }

    notificaciones.limpiarMensajes()

    setScannerIndividualAbierto((prev) => !prev)

  }

  const manejarQrIndividualDetectado = async (decodedText) => {

    if (notificaciones.cargaFinalizada) {

      notificaciones.setErrorMsg('La carga se está cerrando. Espera un momento.')

      return

    }

    const idExtraido = extraerIdDesdeQr(decodedText)

    const validacion = validarIdNotificacion(idExtraido)

    if (!validacion.ok) {

      notificaciones.setErrorMsg('QR inválido: la ID debe tener 8 o 9 dígitos numéricos')

      return

    }

    registro.setIdNotificacion(validacion.valor)

    showToast(`QR escaneado: ${validacion.valor}`, 'success')

    setScannerIndividualAbierto(false)

    enfocarId()

  }

  const toggleQrLote = () => {

    if (notificaciones.cargaFinalizada) {

      notificaciones.setErrorMsg('La carga se está cerrando. Espera un momento.')

      return

    }

    notificaciones.limpiarMensajes()

    if (!lote.horaLote) {

      lote.setHoraLote(obtenerHoraActual())

    }

    setDialogoLoteAbierto(true)

    setScannerLoteAbierto((prev) => !prev)

  }

  const manejarQrLoteDetectado = async (decodedText) => {

    if (notificaciones.cargaFinalizada) {

      notificaciones.setErrorMsg('La carga se está cerrando. Espera un momento.')

      return

    }

    const idExtraido = extraerIdDesdeQr(decodedText)

    const validacion = validarIdNotificacion(idExtraido)

    if (!validacion.ok) {

      notificaciones.setErrorMsg('QR inválido: la ID debe tener 8 o 9 dígitos numéricos')

      return

    }

    const resultado = lote.agregarIdTemporal(validacion.valor)

    if (resultado.agregado) {

      showToast(`ID agregada: ${resultado.id}`, 'success')

      setUltimoIdAgregadoLote(validacion.valor)

      if (ultimoIdAgregadoLoteTimer.current) {

        clearTimeout(ultimoIdAgregadoLoteTimer.current)

      }

      ultimoIdAgregadoLoteTimer.current = setTimeout(() => {

        setUltimoIdAgregadoLote('')

        ultimoIdAgregadoLoteTimer.current = null

      }, 2200)

    } else {

      showToast(`ID repetida omitida: ${resultado.id}`, 'warning')

    }

  }

  const abrirDialogoLote = () => {

    if (notificaciones.cargaFinalizada) {

      notificaciones.setErrorMsg('La carga se está cerrando. Espera un momento.')

      return

    }

    notificaciones.limpiarMensajes()

    if (!lote.horaLote) {

      lote.setHoraLote(obtenerHoraActual())

    }

    setDialogoLoteAbierto(true)

    setScannerLoteAbierto(false)

  }

  const cerrarDialogoLote = () => {

    setDialogoLoteAbierto(false)

    setScannerLoteAbierto(false)

  }

  const seleccionarCodigo = (codigoElegido) => {

    registro.setCodigo(codigoElegido)

    setDialogoCodigoAbierto(false)

  }

  const seleccionarCodigoLote = (codigoElegido) => {

    lote.setCodigoLote(codigoElegido)

    setDialogoCodigoLoteAbierto(false)

  }

  const toggleTribunal = async () => {

    registro.setMostraTribunal(!registro.mostraTribunal)

  }

  const guardandoRef = useRef(false)

  const guardar = async () => {

    if (guardandoRef.current) {

      console.log('[guardar] intento bloqueado')

      return

    }

    if (guardandoRef.current) {

      return

    }

    guardandoRef.current = true

    try {

      if (notificaciones.cargaFinalizada) {

        notificaciones.setErrorMsg(

          'La carga se está cerrando. Espera un momento.'

        )

        return

      }

      const ok = await notificaciones.guardarRegistro({

        idNotificacion: registro.idNotificacion,

        codigo: registro.codigo,

        observacion: registro.observacion,

        comentarios: registro.comentarios,

        esNoUrbana: registro.esNoUrbana,

        rit: registro.rit,

        año: registro.año,

      })

      if (ok?.ok) {

        registro.limpiarFormulario()

      }

    } finally {

      guardandoRef.current = false

    }

  }

  const guardarLote = async () => {

    if (notificaciones.cargaFinalizada) {

      notificaciones.setErrorMsg('La carga se está cerrando. Espera un momento.')

      return

    }

    await notificaciones.guardarLoteRegistros({

      idsTemporales: lote.idsTemporales,

      horaLote: lote.horaLote,

      codigoLote: lote.codigoLote,

      codigoPorId: lote.codigoPorId,

      observacionLote: lote.observacionLote,

      esNoUrbanaLote: lote.esNoUrbanaLote,

      ritLote: lote.ritLote,

      añoLote: lote.añoLote,

      mostraTribunalLote: lote.mostraTribunalLote,

      cantidadTribunalLote: lote.cantidadTribunalLote,

      tribunalesLote: lote.tribunalesLote,

      onSuccess: async () => {

        lote.limpiarLote()

        await cerrarDialogoLote()

      },

    })

  }

  const finalizarCarga = async () => {

    if (!notificaciones.cargaActivaId) {

      notificaciones.setErrorMsg('No hay una carga activa para finalizar')

      return

    }

    setConfirmFinalizarAbierto(true)

  }

  const confirmarFinalizarCarga = async () => {

    if (finalizarEnProcesoRef.current) return

    finalizarEnProcesoRef.current = true

    setFinalizarEnProceso(true)

    try {

      const resultado = await notificaciones.finalizarCarga()

      if (resultado?.ok) {

        setDialogoLoteAbierto(false)

        setScannerIndividualAbierto(false)

        setScannerLoteAbierto(false)

      }

      setConfirmFinalizarAbierto(false)

    } finally {

      finalizarEnProcesoRef.current = false

      setFinalizarEnProceso(false)

    }

  }

  const cancelarFinalizarCarga = () => {

    setConfirmFinalizarAbierto(false)

  }

  const abrirDialogoEliminarUltimo = () => {

    abrirConfirmEliminar()

  }

  const abrirConfirmEliminar = () => {

    if (!notificaciones.registros.length) {

      notificaciones.setErrorMsg('No hay registros para eliminar')

      return

    }

    setConfirmEliminarAbierto(true)

  }

  const confirmarEliminarUltimo = async () => {

    if (eliminarEnProcesoRef.current) return

    eliminarEnProcesoRef.current = true

    setEliminarEnProceso(true)

    try {

      await notificaciones.eliminarUltimoRegistro()

      setConfirmEliminarAbierto(false)

      setDialogoEliminarAbierto(false)

    } finally {

      eliminarEnProcesoRef.current = false

      setEliminarEnProceso(false)

    }

  }

  const cancelarEliminarUltimo = () => {

    setConfirmEliminarAbierto(false)

  }

  const recargarRegistros = () => {

    // Pasar cargaActivaId explícitamente para evitar desync con state asincrónico

    notificaciones.cargar(notificaciones.cargaActivaId)

  }

  const paginaRef = useRef(null)

  const cabeceraZonaRef = useRef(null)

  const estadoZonaRef = useRef('desconocido')

  useEffect(() => {

    let activo = true

    const aplicarZona = (zona) => {

      if (estadoZonaRef.current === zona) return

      const anterior = estadoZonaRef.current

      estadoZonaRef.current = zona

      paginaRef.current?.classList.remove(`fondo-zona-${anterior}`)

      paginaRef.current?.classList.add(`fondo-zona-${zona}`)

      cabeceraZonaRef.current?.classList.remove(`cabecera-zona-${anterior}`)

      cabeceraZonaRef.current?.classList.add(`cabecera-zona-${zona}`)

    }

    const verificarZona = async () => {

      const resultado = await determinarZonaHeaderRapida()

      if (!activo) return

      aplicarZona(resultado.es_no_urbana ? 'rural' : 'urbano')

    }

    verificarZona()

    const intervalo = setInterval(verificarZona, 30000)

    return () => {

      activo = false

      clearInterval(intervalo)

    }

  }, [])

  useEffect(() => {

    iniciarWatchGps()

    return () => {

      detenerWatchGps()

    }

  }, [])

  useEffect(() => {

    const abrir = () => {
      setMostrarManuales(false)
      setMostrarArbolCodigos(true)

      setMostrarConsulta(false)

      setMostrarResumenMensual(false)

      setMostrarMonitoreo(false)

      setScannerIndividualAbierto(false)

      setScannerLoteAbierto(false)

    }

    window.addEventListener('abrir-arbol-codigos', abrir)

    return () => {

      window.removeEventListener('abrir-arbol-codigos', abrir)

    }

  }, [])

  const irAManuales = useCallback(() => {
    setMostrarUsuarios(false)
    setMostrarArbolCodigos(false)
    setMostrarConsulta(false)
    setMostrarResumenMensual(false)
    setMostrarMonitoreo(false)
    setMenuAbierto(false)
    setScannerIndividualAbierto(false)
    setScannerLoteAbierto(false)
    setMostrarManuales(true)
  }, [])
  useEffect(() => {
    window.addEventListener('abrir-manuales', irAManuales)
    return () => window.removeEventListener('abrir-manuales', irAManuales)
  }, [irAManuales])

  return (

    // bg red-50

    <div

      ref={paginaRef} className="pagina fondo-zona-desconocido"

    >

      {!esVistaMovil && <MenuLateral

        vistaManuales={mostrarManuales}
        onIrManuales={irAManuales}
        vistaConsulta={mostrarConsulta}
        vistaResumenMensual={mostrarResumenMensual}
        onIrResumenMensual={irAResumenMensual}

        onIrConsulta={irAConsulta}

        onIrFormulario={irAFormulario}

        onIrMonitoreo={irAMonitoreo}

        vistaMonitoreo={mostrarMonitoreo}

        vistaUsuarios={mostrarUsuarios}

        esAdmin={esAdmin}

        estadoAdmin={estadoAdmin}

        onIrUsuarios={irAUsuarios}

      />}

      <div

        className={`contenedor ${!esVistaMovil && mostrarMonitoreo ? 'contenedor-monitoreo' : ''} ${!esVistaMovil && (mostrarConsulta || mostrarResumenMensual) ? 'contenedor-consulta' : ''

          }`}

      >

        {/* {dialogoEliminarAbierto ? (

          <div className="dialogo-overlay top" onClick={() => setDialogoEliminarAbierto(false)}>

            <div className="dialogo-codigos dialogo-confirmar" onClick={(e) => e.stopPropagation()}>

              <div className="dialogo-header">

                <h3 className="dialogo-titulo">Confirmar eliminacion</h3>

                <button

                  type="button"

                  className="dialogo-cerrar"

                  onClick={() => setDialogoEliminarAbierto(false)}

                >

                  Cerrar

                </button>

              </div>

              <div className="dialogo-contenido">

                <p className="dialogo-texto-eliminar">

                  Vas a eliminar el ultimo registro guardado.

                </p>

                <p className="dialogo-texto-eliminar">

                  <strong>ID:</strong> {notificaciones.registros[0]?.id_notificacion} |{' '}

                  <strong>Codigo:</strong> {notificaciones.registros[0]?.codigo}

                </p>

                <div className="acciones-confirmar-eliminar">

                  <button

                    type="button"

                    className="boton-secundario"

                    onClick={() => setDialogoEliminarAbierto(false)}

                  >

                    Cancelar

                  </button>

                  <button

                    type="button"

                    className="boton-peligro"

                    onClick={confirmarEliminarUltimo}

                  >

                    <span className="boton-con-icono">

                      <IconTrash />

                      Si, eliminar

                    </span>

                  </button>

                </div>

              </div>

            </div>

          </div>

        ) : null} */}

        {!mostrarManuales && !mostrarConsulta && !mostrarMonitoreo && !mostrarUsuarios && !mostrarArbolCodigos && !mostrarResumenMensual && (
         <>
       <button

          type="button"

          className="boton-debug-recargar"

          onClick={() => {

            // alert(

            //   localStorage.getItem('daily_session_expires_at') ||

            //   'NO HAY SESION'

            // )

            window.location.reload()

          }}

        >

          <span className="boton-con-icono">

            <IconReload />

            Recargar

          </span>

        </button>

        <div

          ref={cabeceraZonaRef}

          className="cabecera-carga cabecera-zona-desconocido fecha-box"

        >

          <div className={`fecha-box-principal`}>

            <div className="fecha-item fecha-item-principal">

              <span className="fecha-label">Fecha</span>

              <span className="fecha-valor">{fechaCertificacion}</span>

            </div>

            {notificaciones.cargaActivaId && (

              <div className="carga-item">

                <span className="fecha-label">Carga</span>

                <span className="carga-numero">Carga {notificaciones.numeroCarga}</span>

              </div>

            )}

          </div>

        </div>
         </>
       )}

       {notificaciones.sincronizandoPendientes || notificaciones.pendientesSync > 0 ? (

          <div className="pendientes-panel pendientes-panel-activo">

            <div className="pendientes-panel-header">

              <div>

                <span className="pendientes-kicker">Pendientes offline</span>

                <h3>Cola de sincronización</h3>

              </div>

              <div className="pendientes-total">{notificaciones.pendientesSync}</div>

            </div>

            {notificaciones.sincronizandoPendientes ? (

              <div className="pendientes-vacio">Sincronizando pendientes ahora mismo...</div>

            ) : (

              <>

                <div className="pendientes-resumen">

                  <span>Registro: {notificaciones.pendientesPorTipo.guardarRegistro}</span>

                  <span>Lote: {notificaciones.pendientesPorTipo.guardarLote}</span>

                </div>

                <div className="pendientes-lista">

                  {notificaciones.pendientesDetalle.map((pendiente) => (

                    <div key={pendiente.id} className={`pendiente-item pendiente-${pendiente.tipo}`}>

                      <div className="pendiente-item-top">

                        <strong>{pendiente.descripcion}</strong>

                        <span>{pendiente.tipo === 'guardarRegistro' ? 'Registro' : 'Lote'}</span>

                      </div>

                      <div className="pendiente-item-meta">

                        {pendiente.fecha ? <span>Fecha: {pendiente.fecha}</span> : null}

                        {pendiente.codigo ? <span>Codigo: {pendiente.codigo}</span> : null}

                        <span>Intentos: {pendiente.attempts}</span>

                      </div>

                      {pendiente.fechaAsignable && <button type="button" className="boton-secundario" onClick={()=>notificaciones.confirmarAsignacionPendiente(pendiente.id)}>Asignar carga de {pendiente.fechaAsignable}</button>}

                      {pendiente.conflicto && <button type="button" className="boton-secundario" onClick={()=>notificaciones.revisarConflictoPendiente(pendiente.id)}>Revisar registros ya guardados</button>}

                      {pendiente.lastError ? (

                        <p className="pendiente-item-error">Ultimo error: {pendiente.lastError}</p>

                      ) : null}

                    </div>

                  ))}

                </div>

              </>

            )}

          </div>

        ) : null}

        {backendSeguro && <ReportesPendientes key={sessionUserId} fecha={fechaCertificacion} sessionUserId={sessionUserId}/>}
        <QrScannerModal

          abierto={scannerIndividualAbierto}

          titulo="Escanear QR"

          descripcion="Escanea la notificación individual dentro de este modal."

          qrRegionId="qr-reader-individual"

          onClose={() => setScannerIndividualAbierto(false)}

          onDetected={manejarQrIndividualDetectado}

          onError={notificaciones.setErrorMsg}

        />

        <QrScannerModal

          abierto={scannerLoteAbierto}

          titulo="Escaneo multiple"

          descripcion="Escanea los IDs del lote dentro de este modal. Puedes seguir agregando varios códigos."

          qrRegionId="qr-reader-lote"

          onClose={() => setScannerLoteAbierto(false)}

          onDetected={manejarQrLoteDetectado}

          onError={notificaciones.setErrorMsg}

        />

        {mostrarManuales ? (
          <Suspense fallback={<p role="status">Cargando…</p>}><Manuales onVolver={irAFormulario} /></Suspense>
        ) : !esVistaMovil && mostrarUsuarios && esAdmin ? (

          <Suspense fallback={<p role="status">Cargando…</p>}><GestionUsuarios onVolver={irAFormulario} /></Suspense>

        ) : mostrarArbolCodigos ? (

          <Suspense fallback={<p role="status">Cargando…</p>}><ArbolCodigos onVolver={irAFormulario} /></Suspense>

        ) : !esVistaMovil && mostrarMonitoreo ? (

          <Suspense fallback={<p role="status">Cargando…</p>}><MonitoreoLive

            fechaCertificacion={fechaCertificacion}

            cargaId={notificaciones.cargaActivaId}

          /></Suspense>

        ) : !esVistaMovil && mostrarResumenMensual ? (

          <Suspense fallback={<p role="status">Cargando…</p>}><ResumenMensual /></Suspense>

        ) : !esVistaMovil && mostrarConsulta ? (

          <Suspense fallback={<p role="status">Cargando…</p>}><ConsultaHistorico onVolver={irAFormulario} /></Suspense>

        ) : (

          <>

            <RegistroForm

              inputIdRef={inputIdRef}

              idNotificacion={registro.idNotificacion}

              onIdChange={registro.setIdNotificacion}

              escaneando={scannerIndividualAbierto}

              onToggleEscaneo={toggleQrIndividual}

              onZoomOut={() => { }}

              onZoomIn={() => { }}

              onResetZoom={() => { }}

              zoom={1}

              codigo={registro.codigo}

              onCodigoChange={registro.handleCodigoManualChange}

              onAbrirCodigos={() => setDialogoCodigoAbierto(true)}

              descripcionCodigo={descripcionCodigo}

              codigoLimpioVista={codigoLimpioVista}

              observacion={registro.observacion}

              onObservacionChange={registro.setObservacion}

              a1Caso={registro.a1Caso}

              a1Valor1={registro.a1Valor1}

              a1Valor2={registro.a1Valor2}

              a1Casos={registro.a1Casos}

              onA1CasoChange={registro.handleA1CasoChange}

              onA1Valor1Change={registro.handleA1Valor1Change}

              onA1Valor2Change={registro.handleA1Valor2Change}

              a3Caso={registro.a3Caso}

              a3Casos={registro.a3Casos}

              onA3CasoChange={registro.handleA3CasoChange}

              comentarios={registro.comentarios}

              onComentariosChange={registro.setComentarios}

              esNoUrbana={registro.esNoUrbana}

              onEsNoUrbanaChange={registro.setEsNoUrbana}

              mostraTribunal={registro.mostraTribunal}

              onMostraTribunal={toggleTribunal}

              rit={registro.rit}

              onRitChange={registro.setRit}

              año={registro.año}

              onAñoChange={registro.setAño}

              cargando={notificaciones.cargando}

              onGuardar={guardar}

              onEliminarUltimo={abrirDialogoEliminarUltimo}

              onAbrirLote={abrirDialogoLote}

              dialogoLoteAbierto={dialogoLoteAbierto}

              cargaFinalizada={notificaciones.cargaFinalizada}

              finalizandoEnProceso={finalizarEnProceso}

              eliminandoEnProceso={eliminarEnProceso}

              sessionUserInitials={sessionUserInitials}

              totalRegistros={notificaciones.estadisticas.cargaTotal}

            />

            {notificaciones.mensaje ? (

              <div className="mensaje-ok">{notificaciones.mensaje}</div>

            ) : null}

            {notificaciones.errorMsg ? (

              <div className="mensaje-error">{notificaciones.errorMsg}</div>

            ) : null}

            <div className="mensajes-apilables">

              {notificaciones.mensajes.map((msg, index) => (

                <div

                  key={msg.id}

                  className={`mensaje-apilable mensaje-apilable-${msg.tipo}`}

                  style={{ bottom: `${20 + index * 80}px` }}

                >

                  {msg.texto}

                </div>

              ))}

            </div>

            <RegistroTable

              registros={notificaciones.registros}

              onRecargar={recargarRegistros}

              onActualizarRegistro={notificaciones.actualizarRegistro}
              onActualizarRegistrosLote={notificaciones.actualizarRegistrosLote}

              cargaFinalizada={notificaciones.cargaFinalizada}

              cargaTotal={notificaciones.estadisticas.cargaTotal}

              puntos={notificaciones.estadisticas.puntos}

              urbanas={notificaciones.estadisticas.urbanas}

              rurales={notificaciones.estadisticas.rurales}

              obtenerObservacionSugerida={lote.obtenerObservacionSugerida}

              onEliminarRegistro={notificaciones.eliminarRegistro}

            />

            {notificaciones.cargaActivaId &&

              notificaciones.estadisticas.cargaTotal > 0 ? (

              <div className="acciones-cierre-panel">

                <div className="acciones-cierre-texto">

                  <span className="acciones-cierre-kicker">Cierre de carga</span>

                  <h3>Finalizar la carga actual</h3>

                  <p>

                    Esta acción conviene tomarla al final,

                    después de revisar los registros cargados.

                  </p>

                </div>

                <button

                  type="button"

                  className="boton-peligro boton-cierre-carga"

                  onClick={finalizarCarga}

                  disabled={notificaciones.cargaFinalizada || finalizarEnProceso}

                >

                  {notificaciones.cargaFinalizada || finalizarEnProceso

                    ? 'Cerrando carga...'

                    : 'Finalizar carga'}

                </button>

              </div>

            ) : null}

            <ConfirmDialog

              abierto={confirmFinalizarAbierto}

              titulo="Finalizar carga del día"

              mensaje="¿Finalizar la carga actual? Se cerrará el grupo de notificaciones de hoy y se enviará un resumen por correo. No podrás agregar nuevos registros a esta carga."

              textoConfirmar="Finalizar"

              textoCancel="Cancelar"

              colorConfirmar="rojo"

              onConfirmar={confirmarFinalizarCarga}

              onCancelar={cancelarFinalizarCarga}

              cargando={notificaciones.cargaFinalizada || finalizarEnProceso}

            />

            {/* <ConfirmDialog

              abierto={confirmEliminarAbierto}

              titulo="Eliminar último registro"

              mensaje="¿Eliminar el último registro de la lista? Esta acción no se puede deshacer."

              textoConfirmar="Eliminar"

              textoCancel="Cancelar"

              colorConfirmar="naranja"

              onConfirmar={confirmarEliminarUltimo}

              onCancelar={cancelarEliminarUltimo}

              cargando={notificaciones.cargando || eliminarEnProceso}

            /> */}

            <CodigoDialog

              abierto={dialogoCodigoAbierto}

              titulo="Codigos frecuentes"

              valorActual={codigoLimpioVista}

              onClose={() => setDialogoCodigoAbierto(false)}

              onSelect={seleccionarCodigo}

            />

            <CodigoDialog

              abierto={dialogoCodigoLoteAbierto}

              titulo="Codigos frecuentes del lote"

              valorActual={codigoLoteVista}

              onClose={() => setDialogoCodigoLoteAbierto(false)}

              onSelect={seleccionarCodigoLote}

              top

            />

            <LoteDialog

              abierto={dialogoLoteAbierto}

              onClose={cerrarDialogoLote}

              escaneandoLote={scannerLoteAbierto}

              onToggleEscaneo={toggleQrLote}

              onZoomOut={() => { }}

              onZoomIn={() => { }}

              onResetZoom={() => { }}

              zoom={1}

              guardandoLote={notificaciones.guardandoLote}

              cargaFinalizada={notificaciones.cargaFinalizada}

              onLimpiarLote={lote.limpiarLote}

              idsTemporales={lote.idsTemporales}

              onQuitarId={lote.quitarIdTemporal}

              horaLote={lote.horaLote}

              onHoraChange={lote.handleHoraLoteChange}

              codigoLote={lote.codigoLote}

              onCodigoChange={lote.handleCodigoLoteManualChange}

              onAbrirCodigos={() => setDialogoCodigoLoteAbierto(true)}

              codigoPorId={lote.codigoPorId}

              onSetCodigoParaId={lote.setCodigoParaId}

              observacionPorId={lote.observacionPorId}

              onSetObservacionParaId={lote.setObservacionParaId}

              obtenerObservacionSugerida={lote.obtenerObservacionSugerida}

              codigoLoteVista={codigoLoteVista}

              descripcionCodigoLote={descripcionCodigoLote}

              observacionLote={lote.observacionLote}

              onObservacionChange={lote.setObservacionLote}

              esNoUrbanaLote={lote.esNoUrbanaLote}

              onEsNoUrbanaLoteChange={lote.setEsNoUrbanaLote}

              mostraTribunalLote={lote.mostraTribunalLote}

              onMostraTribunalLote={() =>

                lote.setMostraTribunalLote((prev) => !prev)

              }

              tribunalesLote={lote.tribunalesLote}

              onAgregarTribunalLote={lote.agregarTribunalLote}

              onCopiarUltimoTribunalLote={lote.copiarUltimoTribunalLote}

              onQuitarTribunalLote={lote.quitarTribunalLote}

              onActualizarTribunalLote={lote.actualizarTribunalLote}

              a1Caso={lote.a1Caso}

              a1Valor1={lote.a1Valor1}

              a1Valor2={lote.a1Valor2}

              a1Casos={lote.a1Casos}

              onA1CasoChange={lote.handleA1CasoChange}

              onA1Valor1Change={lote.handleA1Valor1Change}

              onA1Valor2Change={lote.handleA1Valor2Change}

              a3Caso={lote.a3Caso}

              a3Casos={lote.a3Casos}

              onA3CasoChange={lote.handleA3CasoChange}

              ultimoIdAgregadoLote={ultimoIdAgregadoLote}

              onGuardarLote={guardarLote}

            />

          </>

        )}

      </div>

    </div>

  )

}

export default App