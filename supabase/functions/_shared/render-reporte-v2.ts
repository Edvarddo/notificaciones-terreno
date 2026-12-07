// Derived from the deployed report template. No network or environment reads.
type ResumenCarga = {
  fecha_certificacion?: string
  carga_total?: number
  puntos?: number
  urbanas?: number
  rurales?: number
  total_notificaciones?: number
  exitosas?: number
  busqueda?: number
  negativas?: number
  otros?: number
}

type RegistroTerreno = {
  id?: number
  id_notificacion?: string
  rit?: string
  año?: number
  codigo?: string
  codigo_lote?: string
  hora?: string
  observacion?: string
  es_no_urbana?: boolean
  latitud?: number
  longitud?: number
  geolocalizacion_fuente?: string
  carga_id?: string | null
}

type CargaTerreno = {
  id: string
  fecha_certificacion: string
  estado: string
  creada_en?: string
  cerrada_en?: string | null
  user_id?: string | null
}

type UsuarioCarga = {
  id: string
  initials?: string | null
  email?: string | null
}

const escapeHtml = (value: unknown) =>
  String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')


const toBase64Bytes = (bytes: Uint8Array) => {
  let binary = ''
  const chunkSize = 0x8000

  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize)
    binary += String.fromCharCode(...chunk)
  }

  return btoa(binary)
}

const tieneIdNotificacionCinj = (registro: RegistroTerreno) =>
  Boolean(String(registro.id_notificacion || '').trim())

const crearExcelXlsxRegistros = async (registros: RegistroTerreno[], Workbook: any) => {
  const filas = registros.map((registro, index) => {
    const esCinj = tieneIdNotificacionCinj(registro)

    const idNotificacion = esCinj
      ? String(registro.id_notificacion || '').trim()
      : `${registro.rit || ''}-${registro.año || ''}`.trim()

    const latitud =
      typeof registro.latitud === 'number'
        ? registro.latitud
        : ''

    const longitud =
      typeof registro.longitud === 'number'
        ? registro.longitud
        : ''

    const tieneCoordenadas =
      typeof registro.latitud === 'number' &&
      typeof registro.longitud === 'number'

    const urlStreetView = tieneCoordenadas
      ? `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${registro.latitud},${registro.longitud}`
      : ''

    return {
      N: index + 1,
      ORIGEN: esCinj ? 'CINJ' : 'TRIBUNAL',
      ID_NOTIFICACION: idNotificacion,
      CODIGO: registro.codigo || '',
      HORA: registro.hora || '',
      OBSERVACION: registro.observacion || '',
      TIPO: registro.es_no_urbana ? 'Rural' : 'Urbana',
      GEO: registro.geolocalizacion_fuente || 'manual',
      LATITUD: latitud,
      LONGITUD: longitud,
      STREET_VIEW: urlStreetView,
    }
  })

  const workbook = new Workbook()
  const worksheet = workbook.addWorksheet('Registros')
  const headers=['N','ORIGEN','ID_NOTIFICACION','CODIGO','HORA','OBSERVACION','TIPO','GEO','LATITUD','LONGITUD','STREET_VIEW']
  const widths=[6,12,24,10,10,45,12,18,16,16,75]
  worksheet.columns=headers.map((header,i)=>({header,key:header,width:widths[i]}))
  for(const fila of filas) worksheet.addRow(fila)
  const bytes=await workbook.xlsx.writeBuffer()
  return new Uint8Array(bytes)
}

const formatNumber = (value: unknown) => Number(value ?? 0).toLocaleString('es-CL')

const formatFechaHora = (value?: string | null) => {
  if (!value) return '—'

  return new Intl.DateTimeFormat('es-CL', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/Santiago',
  }).format(new Date(value))
}

const formatDuracion = (inicio?: string | null, fin?: string | null) => {
  if (!inicio || !fin) return '—'

  const ms = new Date(fin).getTime() - new Date(inicio).getTime()
  if (!Number.isFinite(ms) || ms < 0) return '—'

  const totalMinutos = Math.round(ms / 60000)
  const horas = Math.floor(totalMinutos / 60)
  const minutos = totalMinutos % 60

  if (horas <= 0) return `${minutos} min`
  return `${horas}h ${minutos}m`
}

const formatPromedioPorHora = (total: unknown, inicio?: string | null, fin?: string | null) => {
  if (!inicio || !fin) return '—'

  const ms = new Date(fin).getTime() - new Date(inicio).getTime()
  if (!Number.isFinite(ms) || ms <= 0) return '—'

  const horas = ms / 1000 / 60 / 60
  const promedio = Number(total ?? 0) / horas

  return `${promedio.toFixed(1)} puntos/h`
}

const formatPromedioPorMinuto = (total: unknown, inicio?: string | null, fin?: string | null) => {
  if (!inicio || !fin) return '—'

  const ms = new Date(fin).getTime() - new Date(inicio).getTime()
  if (!Number.isFinite(ms) || ms <= 0) return '—'

  const minutos = ms / 1000 / 60
  const promedio = Number(total ?? 0) / minutos

  return `${promedio.toFixed(2)} puntos/min`
}


export const crearFechaHoraDesdeHoraRegistro = (fecha: string, hora: string) => {
  const horaLimpia = String(hora || '').trim()
  if (!/^\d{4}$/.test(horaLimpia)) return null

  const hh = horaLimpia.slice(0, 2)
  const mm = horaLimpia.slice(2, 4)
  const horas = Number(hh)
  const minutos = Number(mm)

  if (horas < 0 || horas > 23 || minutos < 0 || minutos > 59) return null

  if(!/^\d{4}-\d{2}-\d{2}$/.test(fecha))return null
  const target=fecha+' '+hh+':'+mm
  const utc=Date.parse(fecha+'T'+hh+':'+mm+':00Z')
  if(!Number.isFinite(utc))return null
  const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Santiago',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
  for(const offset of [3,4,5]){
   const candidate=new Date(utc+offset*3600000)
   if(fmt.format(candidate)===target)return candidate.toISOString()
  }
  return null
}

const obtenerRangoTerreno = (registros: RegistroTerreno[], fecha: string) => {
  const fechas = registros
    .map((registro) => crearFechaHoraDesdeHoraRegistro(fecha, String(registro.hora || '')))
    .filter((value): value is string => Boolean(value))
    .sort((a, b) => new Date(a).getTime() - new Date(b).getTime())

  return {
    inicioTerreno: fechas[0] || null,
    finTerreno: fechas.at(-1) || null,
  }
}

const calcularResumen = (registros: RegistroTerreno[], fecha: string): ResumenCarga => {
  const resumenPorCodigo = registros.reduce(
    (acc, registro) => {
      const codigo = String(registro?.codigo ?? '').trim().toUpperCase()
      acc.total += 1

      if (['D2', 'D4', 'E1'].includes(codigo)) acc.exitosas += 1
      else if (['B3', 'B7', 'B10'].includes(codigo)) acc.busqueda += 1
      else if (['A1', 'A2', 'A3', 'B5'].includes(codigo)) acc.negativas += 1
      else acc.otros += 1

      return acc
    },
    { total: 0, exitosas: 0, busqueda: 0, negativas: 0, otros: 0 }
  )

  // Contar urbanas/rurales y puntos (códigos_lote únicos)
  const lotesAgrupados = new Map<string, { esNoUrbana: boolean }>()
  for (const registro of registros) {
    const codigoLote = String(registro?.codigo_lote ?? '').trim().toUpperCase()
    if (codigoLote) {
      if (!lotesAgrupados.has(codigoLote)) {
        lotesAgrupados.set(codigoLote, { esNoUrbana: Boolean(registro?.es_no_urbana) })
      } else {
        const lote = lotesAgrupados.get(codigoLote)!
        lote.esNoUrbana = lote.esNoUrbana || Boolean(registro?.es_no_urbana)
      }
    }
  }

  const puntos = lotesAgrupados.size
  const rurales = [...lotesAgrupados.values()].filter((lote) => lote.esNoUrbana).length
  const urbanas = Math.max(puntos - rurales, 0)

  return {
    fecha_certificacion: fecha,
    carga_total: registros.length,
    puntos,
    urbanas,
    rurales,
    total_notificaciones: resumenPorCodigo.total,
    exitosas: resumenPorCodigo.exitosas,
    busqueda: resumenPorCodigo.busqueda,
    negativas: resumenPorCodigo.negativas,
    otros: resumenPorCodigo.otros,
  }
}

export async function renderReporteV2(snapshot: any, { Workbook, from, to }: any) {
 const cargaActiva: CargaTerreno = snapshot?.carga
 const registrosTerreno: RegistroTerreno[] = snapshot?.registros
 const usuarioCarga: UsuarioCarga | null = snapshot?.usuario || null
 if(!cargaActiva?.id || !cargaActiva.cerrada_en || !Array.isArray(registrosTerreno) || !from || !Array.isArray(to) || !to.length) throw new Error('Reporte incompleto')
 const fecha = cargaActiva.fecha_certificacion
 const cargaIdReal = cargaActiva.id
 const fechaFinalizacionCarga = cargaActiva.cerrada_en
        const calcularTiempoPromedioPorPunto = (
      totalPuntos: unknown,
      inicio?: string | null,
      fin?: string | null
    ) => {
      if (!inicio || !fin) return '—'

      const puntos = Number(totalPuntos ?? 0)

      if (!Number.isFinite(puntos) || puntos <= 0) {
        return '—'
      }

      const ms = new Date(fin).getTime() - new Date(inicio).getTime()

      if (!Number.isFinite(ms) || ms <= 0) {
        return '—'
      }

      const minutosTotales = ms / 1000 / 60
      const minutosPorPunto = minutosTotales / puntos

      return `${minutosPorPunto.toFixed(1)} min/punto`
    }

    const notificador = usuarioCarga?.initials || usuarioCarga?.email || 'No identificado'
    const correoResponsable = usuarioCarga?.email || '—'
    const fechaCreacionCarga = cargaActiva?.creada_en || null
    const { inicioTerreno, finTerreno } = obtenerRangoTerreno(registrosTerreno, fecha)
    const inicioJornada = inicioTerreno || fechaCreacionCarga
    const finJornada = finTerreno || fechaFinalizacionCarga
    const duracionJornada = formatDuracion(inicioJornada, finJornada)

    // Calcular resumen desde los datos
    const resumen = calcularResumen(registrosTerreno, fecha)
    const totalCinj = registrosTerreno.filter((registro) => tieneIdNotificacionCinj(registro)).length
    const totalTribunal = registrosTerreno.length - totalCinj

    const etiquetaCarga = cargaIdReal ? `Bitácora ${cargaIdReal.slice(0, 8).toUpperCase()}` : 'Bitácora del día'
    const promedioHora = formatPromedioPorHora(resumen.puntos, inicioJornada, finJornada)
    const promedioMinuto = formatPromedioPorMinuto(resumen.puntos, inicioJornada, finJornada)
    const tiempoPromedioPorPunto = calcularTiempoPromedioPorPunto(
      resumen.puntos,
      inicioJornada,
      finJornada
    )



    const subject = `Bitácora de Notificaciones - ${fecha} - ${etiquetaCarga}`
    const text = [
      `Bitácora de Notificaciones`,
      `Fecha: ${fecha}`,
      `Grupo: ${etiquetaCarga}`,
      `Notificador: ${notificador}`,
      `Correo notificador: ${correoResponsable}`,
      `Creación carga: ${formatFechaHora(fechaCreacionCarga)}`,
      `Finalización carga: ${formatFechaHora(fechaFinalizacionCarga)}`,
      `Primera notificación: ${formatFechaHora(inicioJornada)}`,
      `Última notificación: ${formatFechaHora(finJornada)}`,
      `Duración terreno: ${duracionJornada}`,
      `Productividad por punto: ${promedioMinuto} (${promedioHora})`,
      `Carga total: ${formatNumber(resumen.carga_total)}`,
      `CINJ: ${formatNumber(totalCinj)}`,
      `Tribunal: ${formatNumber(totalTribunal)}`,
      `Puntos (direcciones): ${formatNumber(resumen.puntos)}`,
      `Total notificaciones hechas: ${formatNumber(resumen.total_notificaciones)}`,
      `Exitosas / realizadas: ${formatNumber(resumen.exitosas)}`,
      `Búsqueda / pendientes: ${formatNumber(resumen.busqueda)}`,
      `Negativas / concluidas: ${formatNumber(resumen.negativas)}`,
      `Urbanas: ${formatNumber(resumen.urbanas)}`,
      `Rurales: ${formatNumber(resumen.rurales)}`,
      '',
      'Notificaciones sacadas a terreno:',
      ...registrosTerreno.map(r => `- ${r.id_notificacion || `${r.rit}-${r.año}`} [${r.codigo}] ${r.es_no_urbana ? 'Rural' : 'Urbana'}`),
    ].join('\n')

    const registrosHtml = registrosTerreno
      .map(
        (r, idx) => `
    <tr>
      <td style="padding: 14px; border-bottom: 1px solid #e5e7eb; color: #0b3c5d; font-weight: 600;">${escapeHtml(r.id_notificacion || `${r.rit}-${r.año}`)}</td>
      <td style="padding: 14px; border-bottom: 1px solid #e5e7eb; color: #1f6f8b; font-weight: 600;">${escapeHtml(r.codigo || '')}</td>
      <td style="padding: 14px; border-bottom: 1px solid #e5e7eb; color: #374151;">${escapeHtml(r.hora || '')}</td>
      <td style="padding: 14px; border-bottom: 1px solid #e5e7eb; color: #6b7280; font-size: 13px; max-width: 200px; overflow: hidden; text-overflow: ellipsis;">${escapeHtml(r.observacion || '—')}</td>
      <td style="padding: 14px; border-bottom: 1px solid #e5e7eb; text-align: center; font-weight: 600; color: ${r.es_no_urbana ? '#92400e' : '#047857'}; background: ${r.es_no_urbana ? '#fef3c7' : '#f0fdf4'};">${r.es_no_urbana ? 'Rural' : 'Urbana'}</td>
      <td style="padding: 14px; border-bottom: 1px solid #e5e7eb; text-align: center; color: #6b7280; font-size: 12px; background: #f3f4f6;">${escapeHtml(r.geolocalizacion_fuente || 'manual')}</td>
    </tr>
  `
      )
      .join('')

    const html = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; color: #0f172a; background: #f8fafc;">
      
      <!-- Header Band -->
      <div style="background: #ffffff; color: #111827; padding: 32px 24px; border-bottom: 1px solid #e5e7eb;">
        <div style="max-width: 900px; margin: 0 auto;">
          <div style="font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 1px; color: #0b3c5d; margin-bottom: 10px;">Bitácora de Notificaciones</div>
          <h1 style="margin: 0 0 10px; font-size: 30px; line-height: 1.15; font-weight: 800; color: #0f172a;">Bitácora de Notificaciones</h1>
          <div style="font-size: 15px; color: #334155;">Fecha: <strong style="color: #0f172a;">${escapeHtml(fecha)}</strong></div>
          <div style="font-size: 13px; color: #475569; margin-top: 6px;">Grupo: <strong style="color: #0f172a;">${escapeHtml(etiquetaCarga)}</strong></div>
          <div style="font-size: 13px; color: #475569; margin-top: 6px;">Notificador: <strong style="color: #0f172a;">${escapeHtml(notificador)}</strong></div>
          <div style="font-size: 13px; color: #475569; margin-top: 6px;">Primera notificación: <strong style="color: #0f172a;">${escapeHtml(formatFechaHora(inicioJornada))}</strong></div>
          <div style="font-size: 13px; color: #475569; margin-top: 6px;">Última notificación: <strong style="color: #0f172a;">${escapeHtml(formatFechaHora(finJornada))}</strong></div>
          <div style="font-size: 13px; color: #475569; margin-top: 6px;">Duración terreno: <strong style="color: #0b3c5d;">${escapeHtml(duracionJornada)}</strong></div>
          <div style="font-size: 13px; color: #475569; margin-top: 6px;">Productividad: <strong style="color: #0b3c5d;">${escapeHtml(promedioMinuto)}</strong> <span style="color:#64748b;">(${escapeHtml(promedioHora)})</span></div>
        </div>
      </div>

      <!-- Main Content -->
      <div style="background: #f8fafc; padding: 28px 18px;">
        <div style="max-width: 900px; margin: 0 auto;">
          
          <!-- Datos de la carga -->
          <div style="background: #ffffff; border: 1px solid #e5e7eb; border-radius: 10px; padding: 20px 24px; margin-bottom: 20px; box-shadow: 0 2px 6px rgba(16,24,40,0.04);">
            <div style="font-size: 12px; color: #64748b; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 14px;">Datos de la carga</div>
            <table style="width: 100%; border-collapse: collapse;">
              <tr>
                <td style="padding: 9px 0; color: #64748b; font-size: 14px;">Creación de carga</td>
                <td style="padding: 9px 0; color: #0f172a; font-size: 14px; font-weight: 700; text-align: right;">${escapeHtml(formatFechaHora(fechaCreacionCarga))}</td>
              </tr>
              <tr>
                <td style="padding: 9px 0; color: #64748b; font-size: 14px;">Finalización de carga</td>
                <td style="padding: 9px 0; color: #0f172a; font-size: 14px; font-weight: 700; text-align: right;">${escapeHtml(formatFechaHora(fechaFinalizacionCarga))}</td>
              </tr>
            </table>
          </div>

          <!-- Responsable -->
          <div style="background: #ffffff; border: 1px solid #e5e7eb; border-radius: 10px; padding: 20px 24px; margin-bottom: 20px; box-shadow: 0 2px 6px rgba(16,24,40,0.04);">
            <div style="font-size: 12px; color: #64748b; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 14px;">
              Responsable
            </div>

            <table style="width: 100%; border-collapse: collapse;">
              <tr>
                <td style="padding: 9px 0; color: #64748b; font-size: 14px;">
                  Notificador
                </td>

                <td style="padding: 9px 0; color: #0f172a; font-size: 14px; font-weight: 800; text-align: right;">
                  ${escapeHtml(notificador)}
                </td>
              </tr>

              <tr>
                <td style="padding: 9px 0; color: #64748b; font-size: 14px;">
                  Correo
                </td>

                <td style="padding: 9px 0; color: #2563eb; font-size: 14px; font-weight: 700; text-align: right;">
                  ${escapeHtml(correoResponsable)}
                </td>
              </tr>
            </table>
          </div>

          <!-- Resumen de la carga -->
          <div style="background: #ffffff; border: 1px solid #e5e7eb; border-radius: 10px; padding: 20px 24px; margin-bottom: 20px; box-shadow: 0 2px 6px rgba(16,24,40,0.04);">
            <div style="font-size: 12px; color: #64748b; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 14px;">
              Resumen de la carga
            </div>

            <table style="width: 100%; border-collapse: collapse;">
              <tr>
                <td style="padding: 9px 0; color: #64748b; font-size: 14px;">
                  Carga total
                </td>

                <td style="padding: 9px 0; color: #0f172a; font-size: 14px; font-weight: 800; text-align: right;">
                  ${formatNumber(resumen.carga_total)}
                </td>
              </tr>

              <tr>
                <td style="padding: 9px 0; color: #64748b; font-size: 14px;">
                  CINJ
                </td>

                <td style="padding: 9px 0; color: #0f172a; font-size: 14px; font-weight: 800; text-align: right;">
                  ${formatNumber(totalCinj)}
                </td>
              </tr>

              <tr>
                <td style="padding: 9px 0; color: #64748b; font-size: 14px;">
                  Tribunal
                </td>

                <td style="padding: 9px 0; color: #0f172a; font-size: 14px; font-weight: 800; text-align: right;">
                  ${formatNumber(totalTribunal)}
                </td>
              </tr>

              <tr>
                <td style="padding: 9px 0; color: #64748b; font-size: 14px;">
                  Puntos
                </td>

                <td style="padding: 9px 0; color: #0f172a; font-size: 14px; font-weight: 800; text-align: right;">
                  ${formatNumber(resumen.puntos)}
                </td>
              </tr>

              <tr>
                <td style="padding: 9px 0; color: #64748b; font-size: 14px;">
                  Urbanas
                </td>

                <td style="padding: 9px 0; color: #047857; font-size: 14px; font-weight: 800; text-align: right;">
                  ${formatNumber(resumen.urbanas)}
                </td>
              </tr>

              <tr>
                <td style="padding: 9px 0; color: #64748b; font-size: 14px;">
                  Rurales
                </td>

                <td style="padding: 9px 0; color: #d97706; font-size: 14px; font-weight: 800; text-align: right;">
                  ${formatNumber(resumen.rurales)}
                </td>
              </tr>
            </table>
          </div>

          <!-- Tiempo -->
          <div style="background: #ffffff; border: 1px solid #e5e7eb; border-radius: 10px; padding: 20px 24px; margin-bottom: 28px; box-shadow: 0 2px 6px rgba(16,24,40,0.04);">
            <div style="font-size: 12px; color: #64748b; font-weight: 800; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 14px;">
              Tiempo
            </div>

            <table style="width: 100%; border-collapse: collapse;">
              <tr>
                <td style="padding: 9px 0; color: #64748b; font-size: 14px;">
                  Primera notificación
                </td>

                <td style="padding: 9px 0; color: #0f172a; font-size: 14px; font-weight: 700; text-align: right;">
                  ${escapeHtml(formatFechaHora(inicioJornada))}
                </td>
              </tr>

              <tr>
                <td style="padding: 9px 0; color: #64748b; font-size: 14px;">
                  Última notificación
                </td>

                <td style="padding: 9px 0; color: #0f172a; font-size: 14px; font-weight: 700; text-align: right;">
                  ${escapeHtml(formatFechaHora(finJornada))}
                </td>
              </tr>

              <tr>
                <td style="padding: 9px 0; color: #64748b; font-size: 14px;">
                  Duración terreno
                </td>

                <td style="padding: 9px 0; color: #0b3c5d; font-size: 14px; font-weight: 800; text-align: right;">
                  ${escapeHtml(duracionJornada)}
                </td>
              </tr>

              <tr>
                <td style="padding: 9px 0; color: #64748b; font-size: 14px;">
                  Tiempo promedio por punto
                </td>

                <td style="padding: 9px 0; color: #0b3c5d; font-size: 14px; font-weight: 800; text-align: right;">
                  ${escapeHtml(tiempoPromedioPorPunto)}
                </td>
              </tr>

              <tr>
                <td style="padding: 9px 0; color: #64748b; font-size: 14px;">
                  Puntos por minuto
                </td>

                <td style="padding: 9px 0; color: #0b3c5d; font-size: 14px; font-weight: 800; text-align: right;">
                  ${escapeHtml(promedioMinuto)}
                </td>
              </tr>

              <tr>
                <td style="padding: 9px 0; color: #64748b; font-size: 14px;">
                  Puntos por hora
                </td>

                <td style="padding: 9px 0; color: #0b3c5d; font-size: 14px; font-weight: 800; text-align: right;">
                  ${escapeHtml(promedioHora)}
                </td>
              </tr>
            </table>
          </div>

          <!-- Resumen KPIs - Cards (email-friendly, larger) -->
          <div style="display: none; margin-bottom: 36px; text-align: center; font-size: 0;">
            <div style="display: inline-block; width: 200px; margin: 12px; background: #fff; padding: 20px; border-radius: 8px; vertical-align: top; box-shadow: 0 2px 6px rgba(16,24,40,0.06);">
                  <div style="font-size: 12px; color: #6b7280; font-weight: 600; margin-bottom: 8px;">Notificaciones</div>
              <div style="font-size: 30px; font-weight: 800; color: #0b3c5d;">${formatNumber(resumen.carga_total)}</div>
            </div>
            <div style="display: inline-block; width: 200px; margin: 12px; background: #fff; padding: 20px; border-radius: 8px; vertical-align: top; box-shadow: 0 2px 6px rgba(16,24,40,0.06);">
              <div style="font-size: 12px; color: #6b7280; font-weight: 600; margin-bottom: 8px;">Puntos</div>
              <div style="font-size: 30px; font-weight: 800; color: #0b3c5d;">${formatNumber(resumen.puntos)}</div>
            </div>
            <div style="display: inline-block; width: 200px; margin: 12px; background: #fff; padding: 20px; border-radius: 8px; vertical-align: top; box-shadow: 0 2px 6px rgba(16,24,40,0.06);">
              <div style="font-size: 12px; color: #6b7280; font-weight: 600; margin-bottom: 8px;">Urbanas</div>
              <div style="font-size: 30px; font-weight: 800; color: #047857;">${formatNumber(resumen.urbanas)}</div>
            </div>
            <div style="display: inline-block; width: 200px; margin: 12px; background: #fff; padding: 20px; border-radius: 8px; vertical-align: top; box-shadow: 0 2px 6px rgba(16,24,40,0.06);">
              <div style="font-size: 12px; color: #6b7280; font-weight: 600; margin-bottom: 8px;">Rurales</div>
              <div style="font-size: 30px; font-weight: 800; color: #d97706;">${formatNumber(resumen.rurales)}</div>
            </div>
            <div style="display: inline-block; width: 200px; margin: 12px; background: #fff; padding: 20px; border-radius: 8px; vertical-align: top; box-shadow: 0 2px 6px rgba(16,24,40,0.06);">
              <div style="font-size: 12px; color: #6b7280; font-weight: 600; margin-bottom: 8px;">Exitosas</div>
              <div style="font-size: 30px; font-weight: 800; color: #7c3aed;">${formatNumber(resumen.exitosas)}</div>
            </div>
            <div style="display: inline-block; width: 200px; margin: 12px; background: #fff; padding: 20px; border-radius: 8px; vertical-align: top; box-shadow: 0 2px 6px rgba(16,24,40,0.06);">
              <div style="font-size: 12px; color: #6b7280; font-weight: 600; margin-bottom: 8px;">Búsqueda</div>
              <div style="font-size: 30px; font-weight: 800; color: #f59e0b;">${formatNumber(resumen.busqueda)}</div>
            </div>
          </div>

          <!-- Table Section -->
          <div style="display: none; background: #fff; border-radius: 6px; border: 1px solid #e5e7eb;">
            <div style="padding: 20px 24px; border-bottom: 2px solid #e5e7eb;">
              <h3 style="margin: 0; font-size: 14px; font-weight: 700; color: #0b3c5d; text-transform: uppercase; letter-spacing: 0.5px;">Detalle de Notificaciones</h3>
            </div>
            <div style="max-height: 550px; overflow-y: auto; overflow-x: auto;">
            <table style="width: 100%; border-collapse: collapse;">
              <thead>
                <tr style="background: #f3f4f6;">
                  <th style="padding: 14px 16px; text-align: left; font-size: 12px; font-weight: 700; color: #374151; border-bottom: 2px solid #d1d5db; letter-spacing: 0.3px;">ID</th>
                  <th style="padding: 14px 16px; text-align: left; font-size: 12px; font-weight: 700; color: #374151; border-bottom: 2px solid #d1d5db; letter-spacing: 0.3px;">CÓDIGO</th>
                  <th style="padding: 14px 16px; text-align: left; font-size: 12px; font-weight: 700; color: #374151; border-bottom: 2px solid #d1d5db; letter-spacing: 0.3px;">HORA</th>
                  <th style="padding: 14px 16px; text-align: left; font-size: 12px; font-weight: 700; color: #374151; border-bottom: 2px solid #d1d5db; letter-spacing: 0.3px;">OBSERVACIÓN</th>
                  <th style="padding: 14px 16px; text-align: center; font-size: 12px; font-weight: 700; color: #374151; border-bottom: 2px solid #d1d5db; letter-spacing: 0.3px;">TIPO</th>
                  <th style="padding: 14px 16px; text-align: center; font-size: 12px; font-weight: 700; color: #374151; border-bottom: 2px solid #d1d5db; letter-spacing: 0.3px;">GEO</th>
                </tr>
              </thead>
              <tbody>
                ${registrosHtml}
              </tbody>
            </table>
            </div>
          </div>

        </div>
      </div>

      <!-- Footer -->
      <div style="background: #ffffff; color: #64748b; padding: 22px 24px; text-align: center; font-size: 12px; border-top: 1px solid #e5e7eb;">
        Bitácora de Notificaciones generada automáticamente • ${escapeHtml(fecha)} • ${escapeHtml(notificador)}
      </div>

    </div>
  `
    const excelRegistros = await crearExcelXlsxRegistros(registrosTerreno,Workbook)
    const nombreArchivoExcel = `bitacora-notificaciones-${fecha}-${(cargaIdReal || 'dia').slice(0, 8).toUpperCase()}.xlsx`

    const resendBody: any = {
      from: from,
      to: to,
      subject,
      text,
      html,
      attachments: [
        {
          filename: nombreArchivoExcel,
          content: toBase64Bytes(excelRegistros),
        },
      ],
    }
 return resendBody
}
