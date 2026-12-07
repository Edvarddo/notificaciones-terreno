export function calcularEstadisticas(datos) {
  const registros = datos || []
  const cargaTotal = registros.length
  const lotesAgrupados = new Map()

  for (const registro of registros) {
    const codigoLote = String(registro?.codigo_lote ?? '').trim().toUpperCase()

    if (!codigoLote) {
      continue
    }

    if (!lotesAgrupados.has(codigoLote)) {
      lotesAgrupados.set(codigoLote, {
        esNoUrbana: Boolean(registro?.es_no_urbana),
      })
      continue
    }

    const loteExistente = lotesAgrupados.get(codigoLote)
    loteExistente.esNoUrbana = loteExistente.esNoUrbana || Boolean(registro?.es_no_urbana)
  }

  const puntos = lotesAgrupados.size
  const rurales = [...lotesAgrupados.values()].filter((lote) => lote.esNoUrbana).length
  const urbanas = Math.max(puntos - rurales, 0)

  return {
    cargaTotal,
    puntos,
    rurales,
    urbanas,
  }
}
