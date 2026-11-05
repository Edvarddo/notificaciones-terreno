import {useMemo} from 'react'
import '../../styles/consulta/resumenCodigos.css'
const PALETA=['#318fe5','#28b987','#ed963b','#9064ed','#e7657c','#eab54c','#8698ab']
export default function ResumenCodigos({registros=[]}){
  const datos=useMemo(()=>{const conteos=new Map();registros.forEach(reg=>{const codigo=String(reg.codigo??'').trim().toUpperCase()||'SIN CÓDIGO';conteos.set(codigo,(conteos.get(codigo)||0)+1)});return [...conteos].map(([codigo,cantidad])=>({codigo,cantidad})).sort((a,b)=>b.cantidad-a.cantidad||a.codigo.localeCompare(b.codigo,'es'))},[registros])
  const total=datos.reduce((acc,d)=>acc+d.cantidad,0)
  const maximo=datos[0]?.cantidad||1
  return <section className="resumen-codigos" aria-label="Resumen de notificaciones por código">
    <div className="resumen-codigos-titulo"><div className="resumen-codigos-icono" aria-hidden="true">▥</div><div><span className="resumen-codigos-eyebrow">ESTADÍSTICAS</span><h3>Resumen por código</h3><p>Distribución de las notificaciones según el código registrado.</p></div><span className="resumen-codigos-total">{total} {total===1?'registro':'registros'}</span></div>
    {total===0?<p className="resumen-codigos-vacio">No hay registros para los filtros seleccionados.</p>:<div className="resumen-codigos-contenido">
      <div className="resumen-codigos-barras" role="list" aria-label="Cantidad por código">{datos.map((d,i)=><div className="resumen-codigos-barra-fila" role="listitem" key={d.codigo}><span className="resumen-codigos-etiqueta">{d.codigo}</span><div className="resumen-codigos-pista" role="img" aria-label={`${d.codigo}: ${d.cantidad} registros, ${(d.cantidad/total*100).toFixed(1)} por ciento`}><div className="resumen-codigos-relleno" style={{width:`${d.cantidad/maximo*100}%`,backgroundColor:PALETA[i%PALETA.length]}}/></div><strong>{d.cantidad}</strong><span className="resumen-codigos-porcentaje">{(d.cantidad/total*100).toLocaleString('es-CL',{minimumFractionDigits:1,maximumFractionDigits:1})}%</span></div>)}</div>
      <div className="resumen-codigos-tabla-contenedor"><table className="resumen-codigos-tabla"><thead><tr><th>Código</th><th>Cantidad</th><th>%</th></tr></thead><tbody>{datos.map((d,i)=><tr key={d.codigo}><td><span className="resumen-codigos-punto-color" style={{backgroundColor:PALETA[i%PALETA.length]}}/>{d.codigo}</td><td>{d.cantidad}</td><td>{(d.cantidad/total*100).toLocaleString('es-CL',{minimumFractionDigits:1,maximumFractionDigits:1})}%</td></tr>)}</tbody><tfoot><tr><th>Total</th><th>{total}</th><th>100%</th></tr></tfoot></table></div>
    </div>}
  </section>
}
