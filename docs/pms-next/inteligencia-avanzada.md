# Inteligencia avanzada · Análisis detallado

## Cómo usar el panel

En Informes → Inteligencia se muestran las reservas de los próximos 30 días del hotel y la comparación con los 30 días anteriores. El calendario admite hasta 366 noches. Al seleccionar las fechas futuras se ven las estadías registradas hasta ese momento. Este informe no proyecta reservas futuras.

1. Elegí período, referencia y moneda. En Filtros podés acotar por tipo de habitación, origen y estado.
2. Elegí ingresos, ocupación, noches vendidas, ADR, RevPAR o neto para ver su evolución por día, semana o mes. Usá las flechas para recorrer la serie o tocá una barra para consultar su valor.
3. Revisá los seis gráficos inferiores. Agrupan por duración, anticipación, segmento, categoría, día de la semana y canal. Cada gráfico puede ampliarse, verse como tabla o descargarse en CSV desde la tabla o vista ampliada.
4. En Personalizar panel podés ordenar u ocultar los gráficos. El navegador recuerda esa distribución para cada usuario y propiedad. El objetivo de ingresos se reparte por noche y se descarta al cambiar el período, los filtros o la moneda.
5. Las otras pestañas conservan Rendimiento, Demanda, Venta directa, Oportunidades, Resumen operativo y OlivIA. Las reglas de seguimiento se abren desde Oportunidades. En celulares se accede por un selector.

## Qué significan los valores

- Los ingresos estiman el alojamiento con descuento por noche, usando las asignaciones de habitaciones y las salidas parciales. Se excluyen estancias diurnas, cancelaciones, ausencias, registros fusionados y tentativas vencidas. Los extras y cobros no forman parte de este cálculo.
- La ocupación mide noches vendidas en cualquier moneda sobre el inventario activo de hoy menos bloqueos por fecha. Cada habitación cuenta una sola vez por noche. Una noche ocupada y bloqueada se considera ocupada. El denominador histórico es una estimación si varió el inventario. El filtro de canal no reduce el inventario.
- El ADR divide ingresos por noches en la moneda seleccionada. El RevPAR divide esos ingresos por el cupo útil. No se convierten divisas. El neto requiere comisiones vigentes en esa moneda para los canales con ventas. Se prorratea cada cargo fijo entre las noches de todas las habitaciones de esa reserva.
- Los segmentos son grupos, convenios y particulares. La anticipación usa la zona del hotel. Se considera la fecha de creación del registro en el PMS que puede diferir del origen en una migración.
- Año anterior por día desplaza 52 semanas. Año anterior por fecha respeta el mes y el día. Los períodos comparativos se alinean antes de agruparlos. Las diferencias de ocupación se expresan en puntos porcentuales. La ausencia de reservas comparables se indica en el panel.
- Los indicadores de evolución basados en registros históricos de Rendimiento requieren cupo positivo, misma moneda y noches coincidentes en los dos cortes.

## Acceso y operación

La navegación requiere el módulo `intelligence` en el alojamiento y los permisos de la cuenta. El panel consulta `hl_property_subscription_snapshot` antes de leer habitaciones, reservas, bloqueos y comisiones, con la sesión del usuario, filtros por `property_id` y RLS. Consulta solo las columnas de análisis y los intervalos pedidos. Lee páginas de 500 registros y pide acotar el rango si una lectura supera 30.000. El CSV contiene agregados y aplica protección frente a fórmulas.

La nueva vista es de lectura. No escribe tarifas, crea tareas ni activa proveedores. Los accesos a Tarifas inteligentes y Multipropiedad respetan sus permisos independientes. Las pestañas existentes conservan sus acciones y la captura histórica al abrir el área correspondiente.

## Verificación

Ejecutar `node --test scripts/test-intelligence-detail.mjs scripts/test-report-performance.mjs` y `npm run build`. Comprobar acceso Base, Base con Inteligencia y combinación con otros módulos. Revisar cálculos con datos multimoneda, cancelaciones, salidas parciales, bloqueos, falta de historial y años bisiestos. En escritorio y celular recorrer pestañas, filtros, ayuda, fechas, ampliación, tabla y exportación. Verificar el aislamiento al cambiar de hotel y de usuario.

Referencia de organización visual y navegación del informe [Análisis detallado de Cloudbeds](https://myfrontdesk.cloudbeds.com/hc/es/articles/40711225516187). Los cálculos corresponden al modelo de Habitación Llena.
