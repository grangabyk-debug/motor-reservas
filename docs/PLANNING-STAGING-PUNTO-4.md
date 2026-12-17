# Planning · punto 4 · staging (17/12/2026)

Objetivo: aproximar la operativa del calendario hotelero de referencia con la identidad de Habitación Llena. No se copiaron activos ni la interfaz de otro proveedor.

## Implementado
- Ventanas de 4, 7, 14, 21, 28 y 52 días; 52 conserva el comportamiento extendido anterior, incluso el desplazamiento de siete días. Preferencias por usuario y propiedad. Se mantienen el zoom, orden de habitaciones y atajos aprobados.
- Búsqueda y filtros de canal/estado atenúan las reservas que no coinciden en lugar de ocultar ocupación real. Disponibilidad física total independiente de los filtros de habitaciones.
- Ficha lateral compacta: titular, fechas, habitación/tramo, contacto, importe contractual, indicación de cobros, origen, notas, llegada estimada, acceso al folio real, acciones canónicas, localización de la barra y hasta tres accesos fijados. La ficha completa sigue siendo el escritorio canónico. No se presenta un saldo calculado como si fuera el saldo del folio.
- Movimiento grupal por habitación: conserva las demás y sus fechas; valida plazas reales del tramo (menores que comparten cama), habitación fija, conflictos y tramos anteriores. Usa hl_preview_group_room_move y hl_apply_group_room_move con precio esperado. Si el huésped está alojado se traslada sólo el tramo restante. Para una habitación individual alojada, soltar sobre un destino abre el editor canónico de división con la habitación sugerida; conserva el historial y solicita motivo. No mueve noches pasadas.
- Acciones rápidas sin selección previa: reserva confirmada/tentativa, mantenimiento, fuera de servicio, bloqueo operativo y cortesía temporal (con fechas, unidades y prevalidación de ocupación). Mantiene la selección cuando existe.
- Pendientes OTA por categoría, huésped/código, fecha y llegadas; asignación manual/automática individual usa el RPC existente; candidatos sobre todas las habitaciones de la propiedad y no sólo el filtro visual.
- Consulta de grupos y cupos comerciales por fecha, categoría y búsqueda a partir de hotel_groups y hotel_group_inventory_blocks; acceso a gestión canónica. No se contabiliza dos veces un cupo comercial como bloqueo físico.
- Protección de carga asíncrona del Planning ante cambio de período.

## Alcance inicial (histórico)
- Exclusivamente staging. Sin migración nueva, sin cambios en main ni operaciones reales sobre reservas.
- QA visual y de punta a punta diferido por indicación de Gabriel. No se declara paridad completa hasta ese recorrido.
- La división arbitraria de fechas de una reserva futura y la desasignación manual genérica requieren revisar/crear una operación canónica con invariantes de caja, inventario y folios. La función histórica de split genérico fue revocada; no se reactiva ni se simula. Disponibilidad, saldo y gestión comercial permanecen en las fuentes canónicas existentes. La vista de cupos es de consulta y da acceso a Grupos y eventos; no es un editor de cupos integrado.

## Segunda fase visual
- Nueva densidad de filas, nombre del huésped como dato principal, banda de estado y línea de pago independientes, chips de limpieza, separación visual de categorías y fecha actual dorada.
- Encabezado diario de ocupación y movimientos de habitaciones. Los períodos cortos aprovechan el ancho disponible; se conserva el zoom y la ventana extendida de 52 días.
- Tarifas por categoría consultadas en el calendario canónico de la propiedad, según su moneda y modalidad de impuestos. Se indica el mínimo si hay diferencias; el detalle muestra el rango. No se inventan valores cuando faltan tarifas.
- Preferencias individuales de densidad, resumen diario y tarifas. Ficha lateral con resumen, notas y entrada al folio; pendientes de asignación en panel contextual.
- La segunda fase mantuvo los pendientes iniciales hasta la revisión de asignaciones. QA integral diferido.

## Revisión de composición y movimiento · staging
- Barra de navegación con mes visible, período, Hoy, plegado conjunto de categorías, grupos, zoom y búsqueda desplegable. La columna fija permite buscar y ordenar habitaciones.
- Encabezado único por día con ocupación física reservada, libres y entradas/salidas. Seleccionar la fecha abre los movimientos de habitación y permite entrar en la ficha. Las reservas con varias habitaciones se contabilizan por unidad asignada.
- Cintas con extremos diagonales y límites horarios de interacción independientes. Estado de pago en la marca superior, estado operativo en el cuerpo y bloqueos de habitación con fondo liso de punta a punta, ícono y motivo alineados con las demás cintas. Indicador de limpieza compacto, con etiqueta completa al consultar la habitación.
- Nuevos perfiles abren dos semanas. Se respetan los períodos y el zoom que ya estén guardados. El modo extendido mantiene los 52 días cargados y ajusta el ancho de las columnas a la pantalla.
- Al cambiar de categoría, revisar el destino antes de decidir sobre la tarifa. Comparación de importes de alojamiento a partir de la consulta al servidor, usando los impuestos históricos. Mantener la tarifa sigue condicionado a las fechas y los permisos vigentes.
- Sin migraciones ni cambios de permisos. Las pruebas automatizadas cubren las proyecciones. QA de operación, combinaciones de módulos y dispositivos diferido.
- Ajuste tras la primera inspección en Opera. Los períodos cortos usan un zoom propio que comienza ajustado al ancho de la pantalla. El zoom anterior se conserva en la ventana extendida. Las vistas de 14 días o más empiezan dos días antes de la fecha elegida. Se consultan también las salidas en el primer día visible, sin contar la noche de salida como ocupada.

## Segunda comparación en Opera
- Se cotejó la vista de dos semanas contra la documentación pública de calendario y movimiento. Las categorías plegadas cambian la cantidad de filas visibles.
- Acceso directo a vista compacta y altura adaptable de la cabecera. Los indicadores con flechas representan entradas y salidas de habitaciones, independientes de los cupos de grupo. Los días sin movimientos ya no muestran el contador vacío.
- Marca de nota sin revelar su contenido, símbolos diferenciados para traslado por tramos y varias unidades, preferencia de íconos del canal y leyenda actualizada. Sin cambios en permisos, cálculos de cobros o inventario.
- El cotejo es visual. La cuenta privada del otro proveedor, las operaciones con escrituras y las combinaciones de módulos quedan fuera de esta verificación.

## Asignaciones y cupos · 17/12/2026 · staging

- El indicador de grupos abre los cupos por fecha y distingue firmes y tentativos. Se excluyen grupos cerrados y cupos liberados o vencidos. La salida no ocupa noche. La edición comercial sigue en Grupos y eventos.
- Desde la ficha rápida, Dividir estadía conserva la primera habitación y admite varios tramos sucesivos antes del ingreso. Cada tramo nuevo usa una habitación física distinta porque el PMS identifica cada unidad por habitación dentro de la reserva. Se conserva el importe pactado. El día del cambio, la ficha del destino permite confirmar el traslado y dejar la habitación previa pendiente de limpieza.
- Desasignar habitación mantiene la venta y el folio. Sin asignar muestra la unidad junto con pendientes de canal. Asignar y autoasignar verifican categoría, plazas y conflictos. La proyección por categoría consume capacidad mientras la habitación está pendiente. La confirmación de ingreso exige resolver los pendientes.
- La operación manual corresponde a reservas PMS por noche antes del ingreso. Se excluyen importaciones vinculadas a canales, llaves activas, alojamiento facturado, habitaciones fijas e históricas. Las estadías con ocupación variable requieren su circuito específico. Las reservas alojadas conservan el control de división existente.
- Migraciones de staging 20261217213205 y 20261217213822. La función de división histórica queda revocada. Los RPC verifican rol, propiedad, revisión, fechas y estado. La asignación se revierte si cambian los importes conciliados, la caja o los huéspedes.
- Validación transaccional con reversión en staging. División de tres noches, reasignación manual, dos habitaciones grupales, cambio de fecha operativa, check-in del primer tramo y traslado, anticipo, cupo flotante, permisos y conflictos. Pruebas de modelos y navegación Base y adicionales. No equivale a QA integral de integraciones ni a aprobación de producción.

## Zoom de la grilla · 17/12/2026 · staging

- Sobre las fechas, la rueda acerca o aleja. Mayús con rueda desplaza las habitaciones y sobre la columna de habitaciones se conserva el desplazamiento habitual. Ctrl y Cmd quedan a cargo del navegador. Los botones actúan en ambos sentidos y el porcentaje restablece el 100 %.
- El primer movimiento de la rueda se aplica aunque llegue como una sola línea. Las pulsaciones rápidas se acumulan y los períodos cortos conservan una preferencia distinta de la vista de 52 días.
- Por debajo del 100 % se muestran fechas consecutivas adicionales. Se anticipa el intervalo máximo necesario para reservas, bloqueos, cupos y tarifas de la misma propiedad. Cada giro reutiliza esa consulta. La vista extendida conserva 52 días.
- Pruebas automáticas de rueda, pulsaciones seguidas, límites, ajuste y persistencia. Verificación de los seis períodos con las funciones de interfaz y la grilla simulada.
- En Opera, una prueba temporal sobre la grilla real de dos semanas usó clics y eventos de rueda programáticos sin guardar preferencias. Las fechas y celdas midieron lo mismo en cada paso. Al 100 % midieron 72,1 px, al 110 % 79,3 px, al 120 % 86,6 px, al 90 % 64,9 px y al 80 % 57,7 px. Se renderizaron 14, 16 y 18 fechas al 100 %, 90 % y 80 % respectivamente, con la última parcialmente visible al reducir. No se probó un mouse físico. La instrumentación temporal se retiró. Sin cambios de permisos, base de datos ni producción.

## Persistencia del zoom al soltar la rueda · staging

- Reproducción con el formato previo de preferencias. Una pestaña anterior podía guardar la vista sin la escala de los períodos cortos y revertir el cambio al 100 %.
- La escala de las vistas cortas y la de 52 días se guardan por separado por usuario y propiedad. Los cambios externos de preferencias generales respetan el zoom activo. Se leen las preferencias anteriores al abrir el Planning.
- Validación en Opera con preferencias de prueba aisladas y guardado activo. En la grilla de dos semanas se simularon giros, pausas y escrituras con el formato anterior. La escala se mantuvo al 80 % y al 110 % durante más de cinco segundos. La recarga recuperó el 80 % y una pulsación de + mantuvo el 120 %. Se comprobó el porcentaje guardado y el ancho de encabezados y celdas. Los eventos fueron programáticos. La prueba temporal se retiró.
- Las pruebas de regresión cubren los seis períodos, ambas direcciones, el restablecimiento, la separación entre cuentas y hoteles y la recuperación al reabrir. Sin modificaciones en reservas, tarifas o permisos.

## Acceso a Reservas y control previo de ingreso · staging

- El listado abre sin una reserva seleccionada. El control de check-in se monta al solicitar el ingreso y se descarta al cerrar. Sin selección no hay habitaciones habilitadas para el ingreso.
- La lista y la ficha consultan las habitaciones pendientes de asignación de la propia reserva. Si queda alguna, el control pide completar la asignación en Planning. Se conservan las validaciones de ingreso y los permisos actuales.
- La prueba de regresión de Reservas cubre la apertura sin selección, el ingreso con habitación asignada, el caso pendiente y el cierre.
