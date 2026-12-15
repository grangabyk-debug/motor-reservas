# Programa de evolución Starter — referencia funcional Cloudbeds

Fecha: 15/12/2026. Estado: investigación inicial y lote 1 en revisión. No es certificación de paridad ni autorización de activar módulos pagos. Referencia: documentación y capturas públicas del fabricante, no sesión privada ni acceso a su código. Conservar identidad Habitación Llena, contratos multitenant, moneda, impuestos y seguridad. No copiar marca, contenidos ni activos gráficos del competidor.

## Orden de lotes
1. Inventario y camas: categoría, capacidad, unidades, cama por tipo/cantidad, armado principal y alternativas convertibles, herencia visible, revisión de discrepancias. Candidato PR 178. Mantener modelo compatible con Planning y motor. QA: doble/triple/cuádruple, capacidad incorrecta, herencia, guardado/recarga, reserva manual y desde presupuesto.
2. Nueva reserva: origen y fechas al inicio, disponibilidad agrupada por categoría con tarifa, habitaciones seleccionadas y resumen persistente, huéspedes y contacto, extras, confirmación y pago opcional, sin duplicar cargos. No asumir soporte de reservas sin asignación o estadía dividida sin validar el inventario. Mantener precios pactados de presupuestos y evitar sobreventa. QA: simple, grupo, ARS/USD, descuentos, IVA, cancelación, reintento, sin pago y con pago.
3. Ficha y folios: panel común desde Planning/lista/dashboard, navegación por resumen, folio, huésped, habitaciones, notas, documentos, actividad; resumen financiero, botón Añadir con acciones permitidas, filtros, comprobantes, movimientos reversibles y trazables. Folios separados sólo tras validar modelo y permisos; nunca alterar saldos ni fiscalidad histórica. QA contable aislado obligatorio.
4. Planning y operación: vista por categorías, ocupación, disponibilidad, estados, acciones rápidas, asignación y cambios de habitación, check-in/out y housekeeping. No habilitar sobreventa ni repricing implícito.
5. Configuración integral: propiedad, tipos/unidades, políticas, fuentes, equipo, tarifas/impuestos, moneda, correos, motor, pagos; navegación consistente y guardado por sección. Separar funciones de módulos adicionales.
6. Resto del PMS Starter: dashboard, búsqueda, reservas, huéspedes, caja, informes, auditoría, motor, accesibilidad/responsive; cerrar regresiones e inconsistencias.
7. Revisión de módulos adicionales existentes: evaluar brechas, no activar ni incorporar servicios externos por defecto.

## Referencias oficiales
- Habitaciones: https://myfrontdesk.cloudbeds.com/hc/es/articles/360038464274-Crear-y-gestionar-tus-tipos-de-habitaci%C3%B3n
- Nueva reserva: https://myfrontdesk.cloudbeds.com/hc/es/articles/217997248-Crear-nuevas-reservas-en-el-PMS-de-Cloudbeds
- Panel y folio: https://myfrontdesk.cloudbeds.com/hc/es/articles/49527551635355
- Folios divididos: https://myfrontdesk.cloudbeds.com/hc/es/articles/360002759733
- Calendario: https://myfrontdesk.cloudbeds.com/hc/es/articles/18387139910939
- Configuración: https://myfrontdesk.cloudbeds.com/hc/es/articles/17981431449115

## Gate por lote
Inventariar componentes existentes, contrastar documentación pública y capturas, diseñar adaptación compatible, pruebas automáticas y QA real en entorno aislado o cuenta QA autorizada según runbook, revisión de roles y aislamiento, verificar commit y dominio en producción, registrar pendientes/rollback. No presentar como completo un lote sólo porque compila. En caso de bloqueo, informar exactamente qué faltó. No operar cuentas de terceros ni acceder a su información privada sin autorización.

## Lote 2a — candidato 15/12/2026
Origen y referencia al inicio, disponibilidad por categoría con cantidad y agregar, selección de unidad opcional, resumen de habitaciones elegidas. Hasta cinco unidades, sin sobreventa ni asignación diferida. No incluye todavía extras al alta, pagos, estadías divididas ni folios. Referencia oficial: guía Crear nuevas reservas, pasos 1–3. Pendiente QA.

## Decisión de alcance — rediseño integral
Una única versión nueva del Starter; se reemplazan pantallas y recorridos, no se acumulan interfaces anteriores ni se crean variantes por hotel. Identidad visual Habitación Llena y servicios/contratos de datos existentes como base segura. Integrar los próximos lotes en una rama de entrega común; no promover el lote 2a por separado. Lote 3a: ficha única por secciones (resumen, habitaciones, folio, huésped, notas, documentos y actividad) desde los puntos de entrada existentes. El espacio de trabajo contable conserva sus operaciones actuales hasta un rediseño propio validado. Pendiente QA interactivo y demás lotes; no acreditar paridad.

## Lote 3b — folio, candidato
Referencia oficial https://myfrontdesk.cloudbeds.com/hc/es/articles/49527551635355: selector de folio, registro unificado de cargos y asignaciones de pago, filtros por tipo/fecha/concepto, Añadir y Más acciones, saldo y documentos, selección X existente. Reemplaza listado anterior; no altera registros contables ni agrega operaciones fiscales. Pago abre caja, cargo usa catálogo existente (no garantiza asignación directa al folio seleccionado); faltan pago/cargo contextual por folio, ajustes/reembolsos, agrupación, permisos y QA aislado. Sin borrado de hoteles o reservas. Módulos adicionales se revisarán después de Base; no retirar grants ni borrar datos sin migración aprobada.

## Lote 4a — calendario, candidato
Ficha canónica en panel lateral que conserva el contexto visual del calendario en escritorio, sin duplicar la ficha completa. Protege notas no guardadas al cerrar o abrir ficha completa. Pendiente revisar controles de foco, tablet, móvil, movimientos, bloqueos, acciones rápidas y disponibilidad por categoría; no activar reservas sin asignar hasta validar inventario. Fuente: https://myfrontdesk.cloudbeds.com/hc/es/articles/48384262863771.

## Lote 5a — configuración, candidato
Directorio único de ajustes con grupos alojamiento, sistema/operación, finanzas y usuarios, búsqueda y navegación contextual. Sustituye solapas horizontales anteriores; mantiene IDs y permisos, guardado y protección de cambios, URL y puesta en marcha. Referencia pública https://myfrontdesk.cloudbeds.com/hc/es/articles/16464111837211. Los formularios y flujos de datos requieren rediseño y validación adicionales; no añadir fuentes dinámicas, nuevos impuestos o cambios de divisas sin revisar el modelo. No borrar datos de prueba por defecto.

## Módulos adicionales — decisión comercial
Después de completar Starter, revisar catálogo actual por utilidad real, diseñar contratos y flujos desde cero para cada módulo retenido; decidir incorporar, sustituir o retirar sólo tras comprobar dependencias, grants y facturación. Mantener OlivIA en evolución independiente. No activar, retirar ni cobrar módulos durante este programa de cambios. No prometer equivalencia con funcionalidades de Cloudbeds que no se hayan reproducido y validado.

## Lote 6a y 7a — matriz comercial y limpieza
Matriz con categorías contraídas por defecto, precio/rango, disponibilidad física y restricciones por día; editar unidades visibles de categoría abre el editor transaccional existente. No sumar disponibilidad comercial ni inventar tarifa si hay valores faltantes. Housekeeping sustituye tarjetas de habitaciones por tabla de inspección, separando recepción y condición, con selección y acciones masivas sin desbloquear mantenimiento/fuera de servicio. Conserva Mi jornada y tareas existentes. Referencias Cloudbeds: https://myfrontdesk.cloudbeds.com/hc/es/articles/55657843951643 y https://myfrontdesk.cloudbeds.com/hc/es/articles/25727203533851. Candidato pendiente CI y QA; no se declaran planes tarifarios ni asignaciones nuevas.

## Lote 7b — caja y resumen financiero
Referencias públicas Cloudbeds: https://myfrontdesk.cloudbeds.com/hc/es/articles/25931992998683-Informe-de-caja y https://myfrontdesk.cloudbeds.com/hc/es/articles/217995928-Informe-de-transacciones. Caja: registro de movimientos filtrable por medio, moneda, dirección y búsqueda, totales de selección separados por moneda; no sustituye arqueo ni escrituras. Resumen financiero: tabla por moneda y distinción entre valor total de reservas coincidentes y cobros netos registrados; se quitan indicadores de ocupación/ADR duplicados con metodología incorrecta, conservando Informes como lugar canónico. No es informe de devengado ni paridad contable; quedan QA de cierres, asignación de folios, pagos cruzados, reembolsos y permisos.

## Lote 7c — recepción diaria
Referencia https://myfrontdesk.cloudbeds.com/hc/en-us/articles/115000400634-Dashboard-overview. Sustituye tres listas de tarjetas por una tabla con navegación Llegadas/En casa/Salidas y filtros, preserva búsqueda, estados, saldo y enlace a ficha canónica. Los contadores de solapa son reservas (no habitaciones); falta rediseñar indicadores por unidad, operaciones rápidas y previsión. No ejecutar check-in/out desde un botón sin validar permisos y estado.

## Lote 4b y 7d — Planning e informes
Referencia: https://myfrontdesk.cloudbeds.com/hc/en-us/articles/48372183498907 y https://myfrontdesk.cloudbeds.com/hc/en-us/articles/36232286180763. Agrupar calendario por categoría/piso según orden seleccionado, mostrar unidades físicas libres y ocupación reservada, distinguir bloqueos/mantenimiento de reservas sin contar dos veces. Conserva movimientos y rangos existentes; no habilita ventas ni cambia inventario de servidor. Informes: vistas separadas diario, categoría y canales, exportar exactamente la vista consultada. Mantiene metodología estimada vigente, no ingresos devengados ni reconstrucción histórica. Candidato pendiente CI/QA; faltan validación de inventario con cupos no asignados y motor, pruebas completas y rediseño de demás áreas.

## Lote 8a — motor directo
Referencia pública https://myfrontdesk.cloudbeds.com/hc/en-us/articles/50076487181211-Booking-Engine-Settings-page-overview. Orden de resultados, resumen de estadía con desglose verificable y moneda, bloqueo de doble envío en UI y comparación atómica del total aceptado en nueva RPC restringida a service_role (rollback ante diferencia; compatibilidad de flujo voucher/legacy). No sumar opciones de camas como inventario independiente. No incorporar cobro online ni carrito multiunidad sin revisar contratos. Candidato requiere migración y pruebas aisladas, incluida precisión de centavos entre disponibilidad y reserva, cambios de política, concurrencia, email y voucher; no promoción.

Guard de importe: prueba transaccional aislada con inserción simulada aprobada. Alineación de redondeo de total de disponibilidad y alta. Queda QA con inventario y reserva reales de prueba y políticas; no considerar listo para publicar.

## Lote 9a — directorio e historial de huéspedes
Sustituye tarjetas por directorio tabular con búsqueda normalizada, filtros de recurrencia y próximas llegadas, orden e historial vinculado. Paginación de consultas por property_id para superar límite de 1000 filas. Estadías iniciadas/finalizadas separadas de canceladas, no-show y pendientes; valor nominal de reservas por moneda, no gasto pagado. Mantiene alta y permisos existentes, no fusiona perfiles ni activa CRM adicional. Pendiente QA de grandes volúmenes, perfil, navegación y aislamiento.

## Lote 9b — continuidad del folio y navegación
Cargo desde el folio abierto preselecciona esa cuenta; si ya no está abierta no se habilita alta sin una selección válida. Cambio de sección de reserva protege nota sin guardar. Pago sigue abriendo caja de la reserva, no garantiza folio contextual; pendiente revisar asignación, concurrencia de cargos y QA financiero. Ajuste de altura del directorio. No emitir ni cobrar en producción.

## Lote 9c — cobro contextual
El botón de folio abre Caja con reserva y folio específicos, conserva selección incluso al recargar y sólo ofrece cargos de esa cuenta. Relectura por propiedad/reserva, folio abierto, moneda y saldo conciliado; los cargos movidos invalidan la huella de saldo. Reutiliza asignaciones existentes; no añade un segundo circuito de cobros. Pendiente prueba real, concurrencia transaccional y revisión de roles. Sin publicación.

## Lote 9d — validación comercial antes de confirmar
Consulta común de ocupación por unidad, fechas y salida anticipada para presupuestos y alta manual. Relectura paginada de conflictos, inventario activo y calendario incluyendo día de salida; rechaza tarifa automática modificada, restricción y capacidad física incompatible. No recalcula precio pactado de presupuesto ni tarifa manual explícita; mantiene restricciones comerciales. Conserva RPC transaccional existente; la comprobación de tarifa nueva es cliente previo al RPC, no garantía atómica de precio interno. Pendiente QA real y revisión de concurrencia, cupos grupales y mantenimiento por fecha.

## Lote 10a — QA real aislado
Candidato bdf53d02ecd7289fc94048602b8db0e0b5c41061: CI 3/3 aprobado. Motor directo probado con migración candidata y reserva real ficticia en staging, total 242.01 ARS, mismatch rollback, idempotencia, inventario, consentimiento y sin pago; datos y migración revertidos. Cierre financiero real revalidado con dos monedas, ajustes, idempotencia e aislamiento. Evidencia en docs/pms-next/qa/starter-integral-2026-12-15.md. QA de navegador y publicación siguen bloqueados hasta entorno candidato aislado.

## Lote 10b — identidad y composición v2
Referencias actuales consultadas: https://myfrontdesk.cloudbeds.com/hc/es/articles/49528488622491 (capturas folio: adjuntos 49557060393627 y 49557060390939), https://myfrontdesk.cloudbeds.com/hc/en-us/articles/48384262863771, https://myfrontdesk.cloudbeds.com/hc/es/articles/48379953897883, https://myfrontdesk.cloudbeds.com/hc/es/articles/217997248 y https://www.cloudbeds.com/. La ficha mantiene contexto de estadía separado del trabajo; folio con selector y acciones arriba, resumen lateral adaptable. Tokens centralizados marino/dorado, contraste, reflejo y transparencias limitadas al shell; no replicar CSS, marca, imágenes o textos ajenos. Manual v2 actualizado. Pendiente CI, QA visual y corrección en Opera, y benchmark de todas las secciones (incluida landing). No modificar cálculos ni permisos.

## Lote 10c — interacción del Planning
Referencia oficial actualizada 18/11/2026 https://myfrontdesk.cloudbeds.com/hc/es/articles/55835270255131-Mover-y-asignar-reservas-en-el-Nuevo-Calendario. Movimiento horizontal abre revisión de fechas y tarifa antes de escribir, igual que cambios de habitación; sin cambios reales al soltar sobre origen. Destino con retroalimentación de conflicto, capacidad y estado; vista previa usa inventario cargado, RPC sigue siendo autoridad. Extensión usa desplazamiento relativo al punto de agarre, evita salto de una noche al hacer clic sin mover. Estilo del calendario ajustado al sistema visual. No habilita movimientos grupales ni de huéspedes alojados nuevos, ni acredita QA de gestos, permisos o concurrencia. Pendiente CI y navegador.

## Lote 11 — relevamiento visual de Gabriel, 15/12/2026
Relevamiento de ocho áreas completado en conversación, con capturas y GIF de documentación pública aportados por Gabriel. Son referencias funcionales, no recursos de la interfaz propia ni acreditación de implementación. Prioridad P0: recuperar CI verde en el candidato (head 2b5f06174dec38715daa75bb85904cb77291d880: dos builds CI fallidos; Vercel y QA aislado de auditoría exitosos), revisar errores y validar los flujos ya existentes antes de sumar escrituras sensibles. No modificar main, DB ni producción en este lote documental.

| Área | Objetivo de composición y uso | Candidato / brechas a verificar |
|---|---|---|
| Ficha y folio | Panel lateral expandible desde Planning, Dashboard y Reservas; contexto persistente a izquierda, trabajo al centro, resumen monetario a derecha. Selector de cuenta, Añadir, filtros, agrupación, acciones por movimiento, selección X y documentos. | Lotes 3, 9 y 10b son candidatos; verificar cobro y cargo contextual, pagos/ajustes reversibles, permisos y conciliación. Productos múltiples y programados, snapshots al cancelar/no-show y cuentas por cobrar requieren diseño y validación propios. No confundir X con factura fiscal; ARCA sigue adicional. |
| Planning | Fechas y ocupación arriba, hoy destacado, categorías plegables, tarifa y unidades libres por día, indicadores de limpieza y origen; búsqueda que resalta coincidencias, filtros laterales, rangos, zoom existente, acciones de reserva/bloqueo y panel de unidad. | Lotes 4 y 10c candidatos. Revisar geometría de entradas/salidas sin falsear noches, movimientos, confirmación inmediata de tarifa para upgrade, selección, foco y conflictos. No conservar dos calendarios. |
| Dashboard | Fecha seleccionable, ocupación e inventario a izquierda; tabla de actividad con llegadas/salidas/alojados/continuidades/reservas/cancelaciones y acciones autorizadas; previsión 14 días, gráfico y matriz por categoría. | Lote 7c candidato; verificar conteos por unidad vs reserva vs huésped, disponibilidad, ADR/RevPAR, ingresos previstos separados de caja real y check-in/out con controles. |
| Nueva reserva | Origen y fechas, disponibilidad por listado/calendario, categoría/cantidad/adultos/menores, precio y selección persistente; detalles, huéspedes, extras, confirmación y pago opcional. Anticipo sugerido no reduce saldo real. | Lotes 2 y 9d candidatos; verificar grupos hasta 5 unidades, restricciones, tarifa ausente, bloqueo, cupo, datos, precio pactado, no duplicación, email autorizado y pago. Estadía dividida y alta retroactiva requieren contrato independiente y QA de inventario/contabilidad; no activarlas por imitación. |
| Tarifas y disponibilidad | Dos vistas coordinadas, edición directa, categorías plegables, ocupación y disponibilidad, filtros e intervalos, historial antes/después y usuario; 15 columnas visibles con scroll. | Lote 6a candidato; mantener editor transaccional y precio final. Tarifas derivadas/planes nuevos requieren modelo validado; multi-propiedad se evalúa aparte con autorización explícita. |
| Housekeeping | Tabla de inspección, búsqueda, filtros, acciones masivas, condición separada de ocupación/recepción, asignación, no molestar y notas; panel lateral de unidad desde Planning y estado visible en reserva/dashboard. Conservar Mi jornada. | Lote 7a candidato; revisar permisos, checkout a sucia, asignación desde Equipo, consistencia de estado y persistencia. En limpieza, no molestar y asignaciones nuevas son propuestas, no afirmar que estén implementadas. |
| Configuración y navegación | Menú operativo compacto; acceso de cuenta para ajustes, perfil, ayuda y sesión; directorio de configuración con búsqueda y pestañas contextuales por propiedad, habitaciones, sistema, equipo, finanzas, productos, reservas, comunicaciones, motor e integraciones. | Lote 5a candidato. Preservar las 19 áreas y permisos, rutas, puesta en marcha y funciones existentes. No modificar grants ni ocultar accesos legítimos. |
| Informes y finanzas | Catálogo con búsqueda y categorías; tablas con columnas seleccionables/reordenables, filtros, orden y agrupación; totales/subtotales, enlaces a reserva, exportación coherente y fecha/moneda explícitas. | Lotes 7b/7d candidatos. Verificar fuente de datos, paginación, alcance por propiedad y rol, consistencia de exportación y moneda original. Constructor libre, favoritos persistentes, comparativas avanzadas, suscripciones/envío programado y conversiones históricas son propuestas a evaluar, no alcance comercial nuevo. |

Referencias públicas complementarias (capturas aportadas en conversación):
- https://myfrontdesk.cloudbeds.com/hc/es/articles/49528488622491
- https://myfrontdesk.cloudbeds.com/hc/es/articles/48372183498907
- https://myfrontdesk.cloudbeds.com/hc/es/articles/16873372577435
- https://myfrontdesk.cloudbeds.com/hc/es/articles/217997248
- https://myfrontdesk.cloudbeds.com/hc/es/articles/55657843951643
- https://myfrontdesk.cloudbeds.com/hc/es/articles/25727203533851
- https://myfrontdesk.cloudbeds.com/hc/es/articles/25695101078427
- https://myfrontdesk.cloudbeds.com/hc/es/articles/48389981165083
- https://myfrontdesk.cloudbeds.com/hc/es/articles/16464111837211
- https://myfrontdesk.cloudbeds.com/hc/es/articles/6648954579995

Cierre: relevamiento 8/8, no implementación 8/8. Priorizar corrección de CI, auditoría de brechas por área, integración en una sola rama y QA real antes de cualquier release. Las propuestas con impacto de dominio, fiscalidad, pagos, nuevas entidades, comunicación o alcance comercial requieren validación y decisión explícita. La landing sigue pendiente de adaptación y revisión comercial.

## Lote 11a — búsqueda contextual del Planning
CI de corrección 3655aaa3693051e15be7153c740a238e82d69324 aprobado 3/3: se actualizó el test estructural del movimiento para exigir consulta de tarifa, decisión previa y confirmación explícita antes de escribir, no se eliminó la comprobación. Candidato 0b45e38b3cd65877a02c11f3d53aab6b98c2be59 incorpora búsqueda visual normalizada por acentos, nombre, número, habitación y canal. Conserva todas las barras que cumplen filtros de estado/canal, resalta coincidencias, atenúa las demás y muestra contador por rango/filtros; no modifica inventario, permisos, escrituras ni tarifas. Test de proyección sin mutación añadido. Pendiente CI del candidato, contraste visual, búsqueda de grupos, day use y QA interactivo en navegador. No publicado.

## Lote 11b — grupos del Planning y ficha expandible
CI del lote 11a (3f2136b1699ee6f36a25ef3032089f37783657e8) aprobado 3/3. Nuevo candidato 58e946562563e9810b42b936c5fa6aae737cd208: grupos plegables por categoría o piso, totales físicos conservados, búsqueda abre grupos temporalmente, rangos sólo incluyen filas visibles y controles de plegado bloqueados durante selección/movimiento. Preferencia temporal de sesión, no configuración comercial. Día actual dorado en cabecera, inventario, cuadrícula y leyenda. Ficha contextual puede ampliar/reducir en escritorio sin remontar el workspace ni navegar; conserva la acción de abrir ficha completa y guard de salida. En móvil se oculta control redundante. Sin cambios en backend, tarifas, permisos ni datos. Prueba pura de rango visible agregada; pendiente CI final y QA interactivo de gestos, grupos, navegación, borradores y responsive. No publicado.
