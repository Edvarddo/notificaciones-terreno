import { consultarCargasPrivadas, consultarRegistrosPrivados } from './terrenoConsultasSeguras.js'
import { backendSeguro, mutacionSegura } from './terrenoSeguro.js'
import { calcularEstadisticas } from '../utils/estadisticas.js'
import { leerPaginas } from '../utils/paginacion.js'
import { supabase } from '../lib/supabase'
export async function obtenerCargaActiva(fechaCertificacion, userId) {
  if (backendSeguro) return (await consultarCargasPrivadas(fechaCertificacion,fechaCertificacion)).find(c=>c.user_id===userId && c.estado==='activa')||null
  const { data, error } = await supabase
    .from('cargas_terreno')
    .select('*')
    .eq('fecha_certificacion', fechaCertificacion)
    .eq('user_id', userId)
    .eq('estado', 'activa')
    .order('creada_en', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (import.meta.env.DEV) console.log('[obtenerCargaActiva]', {
    fechaCertificacion,
    userId,
    data,
    error,
  })

  if (error) throw error

  return data || null
}

export async function obtenerUltimaCargaFinalizada(fechaCertificacion) {
  if (backendSeguro) return (await consultarCargasPrivadas(fechaCertificacion,fechaCertificacion)).filter(c=>c.estado==='cerrada').sort((a,b)=>String(b.cerrada_en||'').localeCompare(String(a.cerrada_en||'')) || String(b.creada_en).localeCompare(String(a.creada_en)))[0]||null
  const { data, error } = await supabase
    .from('cargas_terreno')
    .select('id, creada_en, cerrada_en, estado, fecha_certificacion')
    .eq('fecha_certificacion', fechaCertificacion)
    .eq('estado', 'cerrada')
    .order('cerrada_en', { ascending: false, nullsFirst: false })
    .order('creada_en', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error) throw error
  return data || null
}

export async function crearCargaActiva(fechaCertificacion, userId) {
  if (backendSeguro) return mutacionSegura("crear_carga",{fecha:fechaCertificacion})
  const res = await supabase.functions.invoke('finalizar-carga', {
    body: JSON.stringify({
      action: 'crear_carga',
      fecha: fechaCertificacion,
      user_id: userId,
    }),
    method: 'POST',
  })

  let json = null

  if (res && typeof res.json === 'function') {
    json = await res.json()
    if (!res.ok) throw new Error(json?.error || 'Error creando carga')
  } else {
    if (res?.error) throw res.error
    const payload = res?.data ?? res

    try {
      if (payload instanceof Uint8Array) {
        json = JSON.parse(new TextDecoder().decode(payload))
      } else if (typeof payload === 'string') {
        json = JSON.parse(payload)
      } else {
        json = payload
      }
    } catch (e) {
      json = payload
    }

    if (json?.error) throw new Error(json.error)
  }

  return json?.nueva_carga ?? json
}

export async function obtenerOCrearCargaActiva(fechaCertificacion, userId) {
  const activa = await obtenerCargaActiva(fechaCertificacion, userId)

  if (activa) return activa

  try {
    return await crearCargaActiva(fechaCertificacion, userId)
  } catch (error) {
    const codigo = String(error?.code || '')
    const mensaje = String(error?.message || '')

    if (codigo === '23505' || /duplicate|unique/i.test(mensaje)) {
      const existente = await obtenerCargaActiva(fechaCertificacion, userId)
      if (existente) return existente
    }

    throw error
  }
}

export async function obtenerRegistrosRango(inicio, fin, cargaId = null) {
  if (backendSeguro) return consultarRegistrosPrivados(inicio,fin,cargaId)
  return leerPaginas(async (desde, hasta) => {
    let query = supabase.from('notificaciones_terreno').select('*', { count: 'exact' })
      .gte('fecha_certificacion', inicio).lte('fecha_certificacion', fin)
    if (cargaId) query = query.eq('carga_id', cargaId)
    return query.order('id', { ascending: false }).range(desde, hasta)
  })
}

export async function obtenerRegistros(fechaCertificacion, cargaId = null) {
  return obtenerRegistrosRango(fechaCertificacion, fechaCertificacion, cargaId)
}

export async function insertarRegistro(fila) {
  if (backendSeguro) return mutacionSegura("insertar",{filas:[fila]})
  const { error } = await supabase.from('notificaciones_terreno').insert([fila])
  if (error) throw error
}

export async function insertarLote(filas) {
  if (backendSeguro) return mutacionSegura("insertar",{filas:filas.map(f=>({...f,codigo_lote:f.codigo_lote??null}))})
  const { error } = await supabase
    .from('notificaciones_terreno')
    .insert(
      filas.map((f) => ({
        ...f,
        codigo_lote: f.codigo_lote ?? null,
      }))
    )
  if (error) throw error
}

export async function eliminarRegistroPorId(id) {
  if (backendSeguro) return mutacionSegura("eliminar",{id,motivo:"Eliminar último registro"})
  const { error } = await supabase
    .from('notificaciones_terreno')
    .delete()
    .eq('id', id)

  if (error) throw error
}

export async function existeIdNotificacionEnFecha(idNotificacion, fechaCertificacion) {
  if (backendSeguro) return (await mutacionSegura('existe_notificacion',{id_notificacion:String(idNotificacion),fecha:fechaCertificacion})).existe===true
  const { data, error } = await supabase
    .from('notificaciones_terreno')
    .select('id')
    .eq('id_notificacion', idNotificacion)
    .eq('fecha_certificacion', fechaCertificacion)
    .limit(1)

  if (error) throw error
  return (data?.length || 0) > 0
}

export async function actualizarRegistroPorId(id, cambios) {
  if (backendSeguro) return mutacionSegura("actualizar",{id,cambios})
  const { error } = await supabase
    .from('notificaciones_terreno')
    .update(cambios)
    .eq('id', id)

  if (error) throw error
}

export async function obtenerEstadisticas(fechaCertificacion, cargaId = null) {
  return calcularEstadisticas(await obtenerRegistros(fechaCertificacion, cargaId))
}

export async function obtenerTodasLasCargasDeUnDia(fechaCertificacion) {
  if (backendSeguro) return (await consultarCargasPrivadas(fechaCertificacion,fechaCertificacion)).sort((a,b)=>String(a.creada_en).localeCompare(String(b.creada_en)) || String(a.id).localeCompare(String(b.id)))
  const { data, error } = await supabase
    .from('cargas_terreno')
    .select('id, creada_en, cerrada_en, estado, fecha_certificacion, user_id')
    .eq('fecha_certificacion', fechaCertificacion)
    .order('creada_en', { ascending: true })
    .order('id', { ascending: true })

  if (import.meta.env.DEV) console.log('[CARGAS] fecha', fechaCertificacion)
  if (import.meta.env.DEV) console.log('[CARGAS] resultado', data)
  if (error) throw error
  return data || []
}

export async function obtenerCargaPorId(cargaId) {
  if (backendSeguro) return mutacionSegura('consultar_carga_id',{carga_id:cargaId})
  const { data, error } = await supabase
    .from('cargas_terreno')
    .select('id, estado, cerrada_en')
    .eq('id', cargaId)
    .maybeSingle()

  if (error) throw error
  return data || null
}

// 

export async function obtenerResumenNotificaciones({ año, mes, dia = '' }) {
  const inicio = dia
    ? `${año}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
    : `${año}-${String(mes).padStart(2, '0')}-01`

  const fin = dia
    ? inicio
    : new Date(Number(año), Number(mes), 0).toISOString().slice(0, 10)

  // Trae todos los registros, incluso cuando el mes supera el límite de 1.000 filas de Supabase.
  // Las páginas se solicitan secuencialmente con un orden estable para evitar saltos.
  const registros = backendSeguro ? (await consultarRegistrosPrivados(inicio,fin)).sort((a,b)=>Number(a.id)-Number(b.id)) : await leerPaginas((desde, hasta) => supabase
    .from('notificaciones_terreno')
    .select('id, id_notificacion, fecha_certificacion, codigo_lote, codigo, hora, observacion, es_no_urbana', { count: 'exact' })
    .gte('fecha_certificacion', inicio)
    .lte('fecha_certificacion', fin)
    .order('id', { ascending: true })
    .range(desde, hasta))
  const porDia = new Map()

  for (const r of registros) {
    const fecha = r.fecha_certificacion
    if (!porDia.has(fecha)) {
      porDia.set(fecha, {
        fecha,
        cargaTotal: 0,
        lotes: new Map(),
      })
    }

    const item = porDia.get(fecha)
    item.cargaTotal += 1

    const lote = String(r.codigo_lote || '').trim()
    if (lote && !item.lotes.has(lote)) {
      item.lotes.set(lote, Boolean(r.es_no_urbana))
    }
  }

  const dias = [...porDia.values()].map((item) => {
    const puntos = item.lotes.size
    const rurales = [...item.lotes.values()].filter(Boolean).length
    const urbanas = Math.max(puntos - rurales, 0)

    return {
      fecha: item.fecha,
      cargaTotal: item.cargaTotal,
      puntos,
      urbanas,
      rurales,
    }
  })

  const total = dias.reduce(
    (acc, d) => {
      acc.cargaTotal += d.cargaTotal
      acc.puntos += d.puntos
      acc.urbanas += d.urbanas
      acc.rurales += d.rurales
      return acc
    },
    { cargaTotal: 0, puntos: 0, urbanas: 0, rurales: 0 }
  )

  const porCodigo = new Map()
  for (const r of registros) {
    const codigo = String(r.codigo || '').trim().toUpperCase() || 'SIN CÓDIGO'
    porCodigo.set(codigo, (porCodigo.get(codigo) || 0) + 1)
  }
  const codigos = [...porCodigo.entries()].map(([codigo, cantidad]) => ({codigo, cantidad, porcentaje: registros.length ? cantidad / registros.length : 0})).sort((a,b) => b.cantidad - a.cantidad || a.codigo.localeCompare(b.codigo))
  return {
    inicio, fin, total, codigos,
    registros: registros.map(r => ({id:r.id,id_notificacion:r.id_notificacion,fecha_certificacion:r.fecha_certificacion,codigo_lote:r.codigo_lote,codigo:r.codigo,hora:r.hora,observacion:r.observacion,es_no_urbana:r.es_no_urbana})),
    dias: dias.sort((a, b) => a.fecha.localeCompare(b.fecha)),
  }
}

export async function eliminarRegistroAuditado({
  id,
  motivo,
  usuarioId,
}) {
  const motivoLimpio = String(motivo ?? '').trim()

  if (!id) {
    throw new Error('No se recibió el ID interno del registro')
  }

  if (!motivoLimpio) {
    throw new Error('El motivo de eliminación es obligatorio')
  }

  if (!usuarioId) {
    throw new Error('No se pudo identificar al usuario de la sesión')
  }

  if (backendSeguro) return mutacionSegura('eliminar',{id,motivo:motivoLimpio})

  const { data, error } = await supabase.rpc(
    'eliminar_notificacion_auditada',
    {
      p_id: id,
      p_motivo: motivoLimpio,
      p_usuario_id: usuarioId,
    }
  )

  if (error) {
    throw error
  }

  return data
}