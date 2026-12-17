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

## Alcance y pendientes
- Exclusivamente staging. Sin migración nueva, sin cambios en main ni operaciones reales sobre reservas.
- QA visual y de punta a punta diferido por indicación de Gabriel. No se declara paridad completa hasta ese recorrido.
- La división arbitraria de fechas de una reserva futura y la desasignación manual genérica requieren revisar/crear una operación canónica con invariantes de caja, inventario y folios. La función histórica de split genérico fue revocada; no se reactiva ni se simula. Disponibilidad, saldo y gestión comercial permanecen en las fuentes canónicas existentes. La vista de cupos es de consulta y da acceso a Grupos y eventos; no es un editor de cupos integrado.

## Segunda fase visual
- Nueva densidad de filas, nombre del huésped como dato principal, banda de estado y línea de pago independientes, chips de limpieza, separación visual de categorías y fecha actual dorada.
- Encabezado diario de ocupación y movimientos de habitaciones. Los períodos cortos aprovechan el ancho disponible; se conserva el zoom y la ventana extendida de 52 días.
- Tarifas por categoría consultadas en el calendario canónico de la propiedad, según su moneda y modalidad de impuestos. Se indica el mínimo si hay diferencias; el detalle muestra el rango. No se inventan valores cuando faltan tarifas.
- Preferencias individuales de densidad, resumen diario y tarifas. Ficha lateral con resumen, notas y entrada al folio; pendientes de asignación en panel contextual.
- La segunda fase no cambia las operaciones transaccionales ni los pendientes de la sección anterior. QA integral diferido.
