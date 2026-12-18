# Motor de reservas · búsqueda del huésped

Referencias de interfaz revisadas el 18/12/2026. Las 15 capturas del motor de Cloudbeds muestran la búsqueda sobre la portada, los filtros junto al campo activo, las tarjetas por categoría, el detalle de tarifas y el resumen lateral o móvil.

- [Filtros y ocupación de Cloudbeds](https://myfrontdesk.cloudbeds.com/hc/es/articles/41908793951643)
- [Importes en tarjetas y carrito](https://myfrontdesk.cloudbeds.com/hc/es/articles/28204136506395)

El selector de fechas integra el calendario con precios y la cotización de la estadía. Aplicar confirma las fechas y la categoría. Cancelar descarta los cambios. El precio para comparar depende de la configuración del hotel. Antes de confirmar se usa la cotización por habitación y el desglose que devuelve el servidor.

## Revisión de regresión

1. Probar entrada desde el enlace y desde un sitio embebido. Revisar portada con y sin fotos, galería y condiciones.
2. Seleccionar dos fechas, cancelar y comprobar que se mantiene la selección inicial. Repetir con Aplicar. Probar cambio de mes, noches mínimas y falta de disponibilidad.
3. Revisar ocupación total, adultos y menores, selector oculto, código y filtros. Cambiar ocupación tras buscar.
4. Elegir unidad, quitar y volver a agregar. Comparar el total de la tarjeta, resumen y checkout. Comprobar el cambio de habitación y los datos obligatorios.
5. Probar en staging antes de habilitar producción. La verificación visual y el recorrido hasta el formulario no acreditan la creación, el correo ni la cancelación de una reserva.

Al elegir tipo o comodidades, las coincidencias aparecen primero. Las otras habitaciones aptas quedan identificadas por separado. La capacidad, las restricciones de venta y el acceso comercial siguen siendo obligatorios.
