import booleanPointInPolygon from '@turf/boolean-point-in-polygon'
import { point, polygon } from '@turf/helpers'
import { POLIGONO_URBANO } from '../data/poligonoCalama.js'

const MARGEN_POLIGONO_METROS = 25
const MARGEN_PRECISO_METROS = 10
const MARGEN_INTERMEDIO_METROS = 15
const MARGEN_BAJA_PRECISION_METROS = 20
const UMBRAL_PRECISION_ALTA_METROS = 10
const UMBRAL_PRECISION_MEDIA_METROS = 20
const UMBRAL_PRECISION_BAJA_METROS = 30


const poligonoUrbano = polygon([POLIGONO_URBANO])

let watchIdGps = null
let ultimaPosicionWatch = null

export function iniciarWatchGps() {
  if (!navigator.geolocation || watchIdGps !== null) return

  watchIdGps = navigator.geolocation.watchPosition(
    (posicion) => {
      ultimaPosicionWatch = posicion

      if (import.meta.env?.DEV) console.log('[GPS WATCH]', {
        timestamp: posicion.timestamp,
        edadMs: Date.now() - posicion.timestamp,
        accuracy: posicion.coords.accuracy,
        latitud: posicion.coords.latitude,
        longitud: posicion.coords.longitude,
      })
    },
    (error) => {
      console.warn('[GPS WATCH ERROR]', error?.message || error)
    },
    {
      enableHighAccuracy: true,
      maximumAge: 0,
      timeout: 20000,
    }
  )
}

export function detenerWatchGps() {
  if (watchIdGps !== null && navigator.geolocation) {
    navigator.geolocation.clearWatch(watchIdGps)
  }

  watchIdGps = null
  ultimaPosicionWatch = null
}

function obtenerPosicionWatchValida() {
  if (!ultimaPosicionWatch) return null

  const edadMs = Date.now() - ultimaPosicionWatch.timestamp
  const precision = ultimaPosicionWatch.coords.accuracy

  if (import.meta.env?.DEV) console.log('[GPS WATCH VALIDACION]', {
    edadMs,
    precision,
  })

  if (precision > 80) return null

  return ultimaPosicionWatch
}

export function solicitarPermisoUbicacionInicial() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocalización no soportada'))
      return
    }

    navigator.geolocation.getCurrentPosition(
      (posicion) => {
        if (import.meta.env?.DEV) console.log('[GPS PERMISO INICIAL OK]', {
          accuracy: posicion.coords.accuracy,
          latitud: posicion.coords.latitude,
          longitud: posicion.coords.longitude,
        })

        iniciarWatchGps()
        resolve(posicion)
      },
      (error) => {
        console.warn('[GPS PERMISO INICIAL ERROR]', error?.message || error)
        reject(error)
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 15000,
      }
    )
  })
}

function calcularMargenSegunPrecision(precisionGpsMetros) {
  if (!Number.isFinite(precisionGpsMetros)) {
    return MARGEN_POLIGONO_METROS
  }

  if (precisionGpsMetros <= UMBRAL_PRECISION_ALTA_METROS) {
    return MARGEN_PRECISO_METROS
  }

  if (precisionGpsMetros <= UMBRAL_PRECISION_MEDIA_METROS) {
    return MARGEN_INTERMEDIO_METROS
  }

  if (precisionGpsMetros <= UMBRAL_PRECISION_BAJA_METROS) {
    return MARGEN_BAJA_PRECISION_METROS
  }

  return MARGEN_POLIGONO_METROS
}

export function puntoEnPoligono([lng, lat], poligono = poligonoUrbano) {
  const turfPoint = point([lng, lat])
  const dentro = booleanPointInPolygon(turfPoint, poligono, { ignoreBoundary: false })

  if (import.meta.env?.DEV) console.log('[geo] comparacion Turf', {
    punto: [lng, lat],
    dentro,
    modo: dentro ? 'urbano' : 'rural',
    margenMetros: MARGEN_POLIGONO_METROS,
  })

  return dentro
}


function obtenerPosicionActual(options = { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }) {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Geolocalización no soportada por este navegador'))
      return
    }

    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((permiso) => {
          if (import.meta.env?.DEV) console.log('[PERMISO UBICACION]', permiso.state)
        })
        .catch(() => { })
    }

    navigator.geolocation.getCurrentPosition(resolve, reject, options)
  })
}

async function obtenerPosicionConReintentos() {
  const posicionWatch = obtenerPosicionWatchValida()

  if (posicionWatch) {
    if (import.meta.env?.DEV) console.log('[GPS] usando posicion watch activa', {
      edadMs: Date.now() - posicionWatch.timestamp,
      accuracy: posicionWatch.coords.accuracy,
      latitud: posicionWatch.coords.latitude,
      longitud: posicionWatch.coords.longitude,
    })

    return posicionWatch
  }
  const intentos = [
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
    { enableHighAccuracy: false, timeout: 15000, maximumAge: 0 },
  ]

  let ultimoError = null
  let ultimaPosicionValida = null

  for (let i = 0; i < intentos.length; i += 1) {
    const opciones = intentos[i]

    try {
      const posicion = await obtenerPosicionActual(opciones)

      const edadMs = Date.now() - posicion.timestamp
      const precision = posicion.coords.accuracy

      if (import.meta.env?.DEV) console.log('[GPS intento]', {
        intento: i + 1,
        edadMs,
        precision,
        latitud: posicion.coords.latitude,
        longitud: posicion.coords.longitude,
      })

      if (edadMs <= 10000 && precision <= 50) {
        return posicion
      }

      ultimaPosicionValida = posicion

      await new Promise((resolve) => setTimeout(resolve, 2000))
    } catch (error) {
      ultimoError = error
      console.warn('[geo] intento GPS fallido', {
        opciones,
        error: error?.message || error,
      })
    }
  }

  if (ultimaPosicionValida) {
    console.warn('[geo] usando posicion no reciente como ultimo recurso', {
      edadMs: Date.now() - ultimaPosicionValida.timestamp,
      precision: ultimaPosicionValida.coords.accuracy,
      latitud: ultimaPosicionValida.coords.latitude,
      longitud: ultimaPosicionValida.coords.longitude,
    })

    return ultimaPosicionValida
  }

  throw ultimoError || new Error('No fue posible obtener la geolocalización')
}

export async function determinarSiEsNoUrbanaDesdeGPS(esNoUrbanaManual = false) {
  try {
    const posicion = await obtenerPosicionConReintentos()
    if (import.meta.env?.DEV) console.log('[GPS RAW]', {
      timestamp: posicion.timestamp,
      edadMs: Date.now() - posicion.timestamp,
      accuracy: posicion.coords.accuracy,
      latitud: posicion.coords.latitude,
      longitud: posicion.coords.longitude,
    })
    const lng = posicion.coords.longitude
    const lat = posicion.coords.latitude
    const precisionGps = posicion.coords.accuracy

    const margenAplicado = calcularMargenSegunPrecision(precisionGps)

    const esUrbana = puntoEnPoligono([lng, lat], poligonoUrbano)


    if (import.meta.env?.DEV) console.log('[geo] ubicacion GPS', {
      latitud: lat,
      longitud: lng,
      precision: precisionGps,
      esUrbana,
      esNoUrbana: !esUrbana,
      poligono: 'POLIGONO_URBANO',
      margenMetros: margenAplicado,
    })

    return {
      latitud: lat,
      longitud: lng,
      es_no_urbana: !esUrbana,
      fuente: 'gps',
    }
  } catch (error) {
    console.error('[geo] GPS actual falló. No se usará última ubicación en esta prueba.', error?.message || error)

    return await clasificarPorFallbackManual(esNoUrbanaManual)
  }
}

export async function clasificarPorFallbackManual(esNoUrbanaManual) {
  console.warn('[geo] fallback manual: último intento GPS antes de null', {
    esNoUrbanaManual: Boolean(esNoUrbanaManual),
  })

  try {
    const posicionWatch = obtenerPosicionWatchValida()

    if (posicionWatch) {
      const lng = posicionWatch.coords.longitude
      const lat = posicionWatch.coords.latitude

      const esUrbana = puntoEnPoligono([lng, lat], poligonoUrbano)

      return {
        latitud: lat,
        longitud: lng,
        es_no_urbana: !esUrbana,
        fuente: 'gps-watch-fallback',
      }
    }

    const posicion = await obtenerPosicionActual({
      enableHighAccuracy: true,
      timeout: 5000,
      maximumAge: 0,
    })

    const lng = posicion.coords.longitude
    const lat = posicion.coords.latitude

    const esUrbana = puntoEnPoligono([lng, lat], poligonoUrbano)

    return {
      latitud: lat,
      longitud: lng,
      es_no_urbana: !esUrbana,
      fuente: 'gps-current-fallback',
    }
  } catch (error) {
    console.warn('[geo] fallback final sin GPS, usando manual/null', error?.message || error)

    return {
      latitud: null,
      longitud: null,
      es_no_urbana: Boolean(esNoUrbanaManual),
      fuente: 'manual',
    }
  }
}
export async function determinarZonaHeaderRapida() {
  try {
    const posicion = await obtenerPosicionActual({
      enableHighAccuracy: false,
      timeout: 3000,
      maximumAge: 30000,
    })

    const lng = posicion.coords.longitude
    const lat = posicion.coords.latitude

    const esUrbana = puntoEnPoligono([lng, lat], poligonoUrbano)

    return {
      es_no_urbana: !esUrbana,
      fuente: 'header',
    }
  } catch {
    return {
      es_no_urbana: false,
      fuente: 'header-fallback',
    }
  }
}