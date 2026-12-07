export const SOLO_LECTURA = import.meta.env?.VITE_PREVIEW_READ_ONLY === 'true'
export const MENSAJE_SOLO_LECTURA = 'Entorno de consulta: no se permiten cambios en producción.'
export function esPeticionDeLectura(input, init) {
  const method = String(init?.method || input?.method || 'GET').toUpperCase()
  return method === 'GET' || method === 'HEAD'
}
export function crearFetchSoloLectura(fetchOriginal) {
  return (input, init) => esPeticionDeLectura(input, init)
    ? fetchOriginal(input, init)
    : Promise.resolve(new Response(JSON.stringify({message: MENSAJE_SOLO_LECTURA, code: 'PREVIEW_READ_ONLY'}), {
        status: 403, headers: {'Content-Type': 'application/json'},
      }))
}
