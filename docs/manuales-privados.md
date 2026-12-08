# Manuales y documentación
- Bucket privado manuales-privados; sin políticas de lectura directa para anon/authenticated. No poner archivos en public ni en Git.
- Archivos originales: REBAJA-CARABINEROS.docx y REBAJAR-TERRENOF.docx.
- Carga administrativa por Storage API con credencial de servidor. Nunca incluir credencial en frontend.
- obtener_manual usa la sesión diaria validada y lista cerrada de identificadores/formato; enlaces temporales de 120 segundos.
- Previsualización PDF desactivada hasta disponer de conversiones verificadas en el bucket (mismo nombre base, extensión .pdf).
- Staging: gcndfffiazqkmckcrcue. No desplegar a producción sin aprobación. Revisar capturas de pantalla y datos personales antes de publicar a todos los notificadores.
