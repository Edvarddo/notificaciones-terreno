export function evaluarAlertasOperativas(d){
 if(!d||typeof d!=='object')return []
 const alertas=[]
 if(Number(d.reportes_en_revision)>0)alertas.push({id:'reportes_revision',nivel:'alta',texto:'Hay reportes que requieren conciliación antes de cualquier reenvío.'})
 if(Number(d.reportes_pendientes_antiguos)>0)alertas.push({id:'reportes_pendientes',nivel:'media',texto:'Hay reportes pendientes por más de 10 minutos.'})
 if(Array.isArray(d.bloqueos_globales)&&d.bloqueos_globales.length)alertas.push({id:'otp_global',nivel:'alta',texto:'El límite global de códigos está activo. Comprueba el tráfico antes de modificar los límites.'})
 return alertas
}
