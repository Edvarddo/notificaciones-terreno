import { useState } from 'react'
import { BookOpen, Download, Eye, ArrowLeft } from 'lucide-react'
import { mutacionSegura } from '../services/terrenoSeguro'
import './Manuales.css'

const manuales = [
  { id: 'terreno', titulo: 'Rebaja de notificaciones de terreno', detalle: 'Descarga de CSV, rebaja, certificaciones e ingreso en hoja de ruta.' },
  { id: 'carabineros', titulo: 'Rebaja de notificaciones de Carabineros u otros', detalle: 'Detalle de impresión, procesamiento y certificación de notificaciones.' },
]

export default function Manuales({ onVolver }) {
  const [ocupado, setOcupado] = useState('')
  const [error, setError] = useState('')
  async function abrir(id, formato) {
    setError('')
    setOcupado(id + formato)
    const ventana = formato === 'pdf' ? window.open('', '_blank') : null
    if (ventana) ventana.opener = null
    try {
      const { url } = await mutacionSegura('obtener_manual', { id, formato })
      if (ventana) ventana.location.replace(url)
      else if (formato === 'pdf') window.location.assign(url)
      else {
        const enlace = document.createElement('a')
        enlace.href = url
        enlace.rel = 'noreferrer'
        enlace.click()
      }
    } catch {
      ventana?.close()
      setError('No se pudo obtener el manual. Comprueba tu conexión y sesión e inténtalo nuevamente.')
    } finally { setOcupado('') }
  }
  return <section className="manuales-panel" aria-labelledby="manuales-titulo">
    <button className="boton-secundario" type="button" onClick={onVolver}><ArrowLeft size={18}/> Volver</button>
    <h1 id="manuales-titulo"><BookOpen size={24}/> Manuales y documentación</h1>
    <p>Guías de procedimientos para notificadores.</p>
    {error && <p role="alert">{error}</p>}
    <div className="manuales-grid">{manuales.map(m => <article className="manuales-card" key={m.id}>
      <h2>{m.titulo}</h2><p>{m.detalle}</p>
      <div className="manuales-acciones">
        <button type="button" disabled title="PDF pendiente de conversión"><Eye size={18}/> PDF próximamente</button>
        <button type="button" disabled={!!ocupado} onClick={() => abrir(m.id,'docx')}><Download size={18}/> Descargar Word</button>
      </div>
    </article>)}</div>
    {ocupado && <p role="status">Obteniendo documento…</p>}
  </section>
}
