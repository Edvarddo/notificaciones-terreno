import { mutacionSegura } from './terrenoSeguro.js'
import { leerPaginas } from '../utils/paginacion.js'
export function consultarRegistrosPrivados(inicio,fin,carga_id=null) {
  return leerPaginas(async (offset,hasta)=>{
    const r=await mutacionSegura('consultar_registros',{inicio,fin,carga_id,offset,limit:hasta-offset+1})
    return {data:r.data,count:r.count,error:null}
  })
}
export function consultarCargasPrivadas(inicio,fin) {
  return leerPaginas(async (offset,hasta)=>{
    const r=await mutacionSegura('consultar_cargas',{inicio,fin,offset,limit:hasta-offset+1})
    return {data:r.data,count:r.count,error:null}
  })
}
