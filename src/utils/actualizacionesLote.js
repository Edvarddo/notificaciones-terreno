// Preserve the per-row validations, writes and order; refresh once at the end.
export async function ejecutarActualizacionesLote(filas, actualizar, recargar) {
  const resultados = []
  let guardados = 0
  try {
    for (const fila of filas) {
      const resultado = await actualizar({ ...fila, recargar: false })
      resultados.push(resultado)
      if (resultado?.ok) guardados++
    }
    return resultados
  } finally {
    if (guardados) await recargar()
  }
}
