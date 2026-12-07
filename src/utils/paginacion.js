// Fail closed rather than presenting an incomplete result as complete.
export async function leerPaginas(solicitar, tamano = 500) {
  const registros = []
  let total = null
  const ids = new Set()
  while (true) {
    const desde = registros.length
    const { data, error, count } = await solicitar(desde, desde + tamano - 1)
    if (error) throw error
    if (!Number.isInteger(count) || count < 0) throw new Error('No se informó el total de registros')
    if (total === null) total = count
    if (total !== count) throw new Error('El total cambió durante la consulta. Vuelve a cargar.')
    for (const fila of data || []) {
      if (ids.has(fila.id)) throw new Error('Los registros cambiaron durante la consulta. Vuelve a cargar.')
      ids.add(fila.id)
      registros.push(fila)
    }
    if (registros.length === total) return registros
    if (!data?.length || registros.length > total) throw new Error('Consulta incompleta')
  }
}
