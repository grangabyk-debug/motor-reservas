# Habitación Llena 2.0 — checklist maestra de paridad operativa Cloudbeds
Fecha de inicio: 15/12/2026. Referencia funcional, no copia de marca, recursos gráficos, CSS ni código. Identidad propia marino/dorado. Una sola experiencia compartida Starter, adicionales por entitlement. No afirmar paridad hasta revisar cada acción.
## Método obligatorio
1. Elegir un bloque/solapa; abrir referencias oficiales exactas en Opera; Gabriel aporta capturas que no se puedan inspeccionar (sin datos personales, tarjetas, contraseñas).
2. Leer documentación completa; registrar variante de interfaz, campos, orden, acciones, condiciones, permisos, estados vacíos/error/carga/guardado/cancelación. Distinguir lo documentado, capturas, inferencias y particularidades de HL.
3. Contrastar con código actual; marcar conservar/reorganizar/reemplazar/faltante/no aplicable. No eliminar funciones legítimas sin reemplazo validado; preservar reglas fiscales argentinas, moneda, RLS, historial, asignación de pagos y caja.
4. Implementar por lote pequeño, rama de trabajo desde baseline vigente, sincronizar staging sin tocar main. Preview estable Vercel https://motor-reservas-app-git-staging-gag7.vercel.app/pms-next con Supabase staging aislado. Nunca conectar pruebas a producción. No activar integraciones ni enviar mensajes reales.
5. Compilar y ejecutar pruebas automáticas. QA en Opera: apertura, todos los controles, permisos, casos positivos/negativos, persistencia al recargar, cancelar sin mutar, errores, responsive y tema oscuro. Capturas antes/después. Si no se puede interactuar, pedir acción puntual a Gabriel y no declarar aprobado.
6. Cerrar cada subítem sólo con evidencia. Estados: pendiente / relevado / implementado / QA parcial / aprobado / no aplica (justificar). Publicar producción por lote explícitamente autorizado. No saltar al siguiente bloque sin acuerdo sobre pendientes.
## Bloque 01 — ficha de reserva
### 01.01 Cabecera y navegación
- [ ] Entrada desde Planning/buscador/listado y retorno con contexto; ID, estado, origen, fechas, saldo, huésped, asignación.
- [ ] Acciones rápidas, desplegables, permisos y transiciones de estado; confirmación, impresión y cancelación.
- [ ] Solapas, orden, estados activos, persistencia y navegación.
### 01.02 Habitaciones / editar reserva
- [ ] Tabla por habitación, categoría vendida/física, fechas, huéspedes, camas, precio, estado, asignación, bloqueo.
- [ ] Menú Editar: edición rápida fechas, edición completa, edición de precio futuro, eliminación protegida.
- [ ] Editor contextual: seleccionar habitación, buscar disponibilidad, cambiar categoría/unidad, ocupación, camas, revisar cambios, guardar/cancelar.
- [ ] Mantener/recalcular tarifa al elegir destino; cambios de duración; disponibilidad y concurrencia; precio por noche.
- [ ] Añadir habitación, grupos, fusión, dividir estancia, fechas por habitación, salida parcial; reconciliación de pagos sin cambiar concepto.
- [ ] Editor nuevo ya desplegado en Preview (commit 4cd0784004718ce20b47bf5dcb94c1936fa19030); dos CI aprobados, QA visual e interactivo pendiente. No cerrar.
### 01.03 Folios — primer relevamiento detallado
Referencias prioritarias (abiertas en Opera):
A. https://myfrontdesk.cloudbeds.com/hc/es/articles/49527551635355-Detalles-de-la-reserva-resumen-y-acciones-del-folio
B. https://myfrontdesk.cloudbeds.com/hc/es/articles/360002778113-Utilizar-folios-divididos-en-una-reserva
C. https://myfrontdesk.cloudbeds.com/hc/es/articles/360041568654-C%C3%B3mo-a%C3%B1adir-un-pago-a-una-reserva-en-Cloudbeds-PMS
Cloudbeds está desplegando una interfaz actualizada; evitar mezclar variantes. Capturas requeridas: vista completa, selector y configuración, Añadir abierto, Más acciones abierto, menú de fila, filtros/agrupación, depósitos, formulario de pago (sin datos de tarjeta), nuevo folio/editar/mover. Luego guías específicas de cargos/ajustes/reembolsos/asignaciones/documentos.
- [ ] 01.03.01 Composición completa: selector folios, total/saldo, depósitos, moneda, tabla/columnas, agrupaciones, fechas, filtros, estados, paginación.
- [ ] 01.03.02 Botón Añadir, opciones y disponibilidad por estado/rol.
- [ ] 01.03.03 Pago: folio predeterminado, concepto, moneda, importe, método, fecha, referencia, registro manual vs procesamiento, confirmación, error/cancelación; cobro conjunto coherente y caja una sola vez.
- [ ] 01.03.04 Producto/servicio único; múltiples productos y fechas; cobro simultáneo atómico o limitación explícita.
- [ ] 01.03.05 Impuesto/tasa, ingreso habitación, ajuste, cancelación/no-show; límites fecha/estado y autorización.
- [ ] 01.03.06 Reembolsos/anulaciones; crédito, historial, comprobantes, períodos cerrados; distinguir ajuste de cargo vs devolución de dinero.
- [ ] 01.03.07 Menú de fila: detalles, asignar pago a cargos, recibo, acciones permitidas.
- [ ] 01.03.08 Nuevo folio, edición de nombre/pagador/configuración; eliminar únicamente vacío y conservar uno; mover transacciones con fechas intactas; reglas por origen/categoría.
- [ ] 01.03.09 Más acciones: X interno argentino, recibo, factura/proforma según alcance y módulo, imprimir, exportar, correo; selección de conceptos.
- [ ] 01.03.10 Depósitos y garantías, moneda/conversión, pagos electrónicos sólo con integración autorizada.
- [ ] 01.03.11 QA completo de saldo, múltiples folios, impuestos/descuento, cambio habitación/cochera, parcial/total, cierre de caja, doble clic/concurrencia, cancelación, permisos y recarga.
### 01.04 Datos huésped
- [ ] Titular y acompañantes, edición de ficha, documento, nacionalidad, contacto, dirección, preferencias, notas, asignación a habitación, registro individual, impresión, privacidad.
- [ ] Historial y huéspedes frecuentes, duplicados y merge protegido.
### 01.05 Garantías y tarjetas
- [ ] Estados, garantía, depósitos, medios de pago, tokenización si disponible. Nunca almacenar PAN/CVV.
### 01.06 Notas / archivos / mensajes
- [ ] Notas internas y huésped, adjuntos, documentos, confirmaciones, correos, estado de envío, historial; separar integraciones adicionales.
### 01.07 Actividad e historial
- [ ] Auditoría por usuario, cambios de fechas/precios/estado, pagos/ajustes, filtros, timestamps.
## Bloques siguientes (orden inicial, ampliar subchecklist al relevar referencias)
- [ ] 02 Listado de reservas: búsqueda, vistas, columnas, filtros, estados, exportación, acciones masivas.
- [ ] 03 Nueva reserva: origen, fechas, disponibilidad, selección habitación/categoría, huéspedes, camas, tarifas/planes, políticas, extras, pago/garantía, confirmación, grupos.
- [ ] 04 Planning: navegación, zoom, categorías, barras, hover, selección, mover/extender, bloqueos, panel reserva, asignaciones, estados, conflictos.
- [ ] 05 Recepción/Dashboard: llegadas, salidas, alojados, pendientes, ocupación, indicadores, alertas, acciones.
- [ ] 06 Caja/finanzas: apertura, registro, cobros, gastos, cuentas internas, arqueo, cierre, turnos, auditoría, monedas, impuestos.
- [ ] 07 Tarifas/disponibilidad: calendario, planes, categorías, restricciones, precios por noche, edición masiva, impuestos, descuentos, inventario.
- [ ] 08 Housekeeping: estados, asignación, filtros, tareas, inspección, ocupación, incidencias, mantenimiento adicional.
- [ ] 09 Huéspedes/CRM: directorio, búsqueda, ficha, historial, preferencias, consentimientos, deduplicación, segmentación según plan.
- [ ] 10 Informes: catálogo, filtros, columnas, datos, subtotales, moneda, exportación/impresión, permisos.
- [ ] 11 Configuración: identidad, pisos, tipos/camas, habitaciones, políticas, impuestos, moneda, equipo, permisos, preferencias, servicios, caja, notificaciones, folios, onboarding.
- [ ] 12 Motor directo: fechas, huéspedes, disponibilidad, tarifas, selección, datos, condiciones, pago, confirmación, responsive.
- [ ] 13 Comunicación, soporte y OlivIA: bandeja, notificaciones, chat, correos, IA; adaptar capacidades propias.
- [ ] 14 Adicionales: Channel Manager, mantenimiento, presupuestos, automatizaciones, ARCA y demás sólo según catálogo y grants.
- [ ] 15 Shell global y calidad transversal: navegación, búsqueda, sesión, accesibilidad, diseño, responsive, tema, permisos/aislamiento, consistencia de acciones, rendimiento.
- [ ] 16 Revisión integral Starter y adicionales: roles, segundo tenant, regresiones, retiro selectivo legacy, QA release.
## Registro
15/12/2026: Gabriel decide metodología pantalla a pantalla y botón a botón. Primera comparación detallada Folios. Documentación A/B/C localizada y abierta; capturas pendientes. No declarar paridad ni modificar producción. 

## Relevamiento de Folios — referencias 1, 2 y 3 completas (15/12/2026)
Gabriel aportó capturas y GIF de interfaz moderna, FAQ, folios divididos (interfaz anterior) y texto de registro/procesamiento de pagos. Relevamiento recibido, implementación y QA pendientes. Priorizar interfaz moderna: selector de folio, Añadir único, filtros laterales con aplicar/cancelar/restablecer, agrupación por fecha de transacción/servicio, reserva, usuario, habitación o huésped, menú de acciones, filas agrupables, resumen lateral, depósitos y moneda cuando corresponda. No inventar estados pendientes ni snapshots si no existen en el modelo. Los productos futuros computan saldo según referencia y se contabilizan en fecha operativa; cancelar pendiente y recrear en vez de editar importe/cantidad. Fechas y cargos especiales sujetos a estado y período. Folios divididos: reglas por tipos de débito/crédito, configuración, mover transacciones individuales o por tipo conservando fecha original; eliminar sólo vacío y preservar al menos uno; auditar. Antes de implementar redistribución verificar atomicidad, imputación y documentos existentes. Pagos: separar procesamiento real de registro contable manual; terminal/pasarela/enlaces únicamente con integración habilitada, confirmar éxito antes de registrar, no almacenar datos sensibles de tarjeta. Sin activar integraciones externas en QA. Referencia 3 no contiene capturas de formularios; artículo enlaza guías específicas. Abrirlas si se requieren detalles del circuito, no afirmar que están relevadas. Implementar en lotes coherentes, comenzar por composición y controles existentes; no presentar funciones no operativas como disponibles. Preview únicamente, producción intacta.

## Lote Folios A — candidato para QA (15/12/2026)
Implementado en el código Starter compartido: composición movimientos/resumen, selector con folios y creación, Añadir único (registro de pago, producto/servicio existente, saldo multifolio elegible), panel de filtros con aplicar/cancelar/restablecer, búsqueda, agrupación por fecha registro/servicio, reserva, usuario registrado, habitación y titular, filas colapsables, movimientos de cargo individual vía RPC existente, exportación CSV de vista filtrada, impresión y X, resumen contable con desglose neto/impuestos, depósitos reales de reserva y estado anulado de cargo consultable. Moneda original sin conversión inventada. Usuario agrupado por identificador real, titular de reserva no necesariamente pasajero individual; no equivale a asignación de huésped. Auditoría completa sigue en Actividad. No se cambió esquema ni datos. Mantener protección de documentos, pagos, caja y conciliación. No se declara cerrado 01.03. Pendientes: reglas/configuración de folios, renombrar/eliminar y redistribuir transacciones por tipo con RPC atómico, editar pagos/asignaciones por cargo, anulaciones/reembolsos/recibos, productos múltiples atómicos, fechas futuras y posting operativo, cargos especiales, snapshots y cuentas por cobrar, moneda convertible real, procesamiento con terminal/pasarela y QA visual/operativo. Guías adicionales según necesidad antes de implementar esos puntos. No publicar producción.

## Lote Folios B — administración segura y traslado por selección (15/12/2026)
Lote A: Vercel READY, CI 2/2 aprobado. Migración staging 20261215230548_folio_v2_guarded_management_and_batch_move.sql: renombrar y retirar (void, no borrado físico) folios adicionales abiertos no primarios, sin referencias para retiro; traslado atómico de cargos activos individuales o por tipo dentro de la misma reserva, moneda y folios abiertos, preservando habitación, importe y fechas. Por seguridad se restringe a reservas sin historial de pagos, cargos positivos no facturados ni ajustes/descuentos, sin documentación financiera protegida en origen/destino. Mantener compatibilidad con el sincronizador mediante asignaciones manuales. UI sustituye redistribución/consolidación antigua en esta vista por nuevo flujo. RPC privado con auth.uid, rol operativo, locks y wrappers invoker sólo authenticated. QA reversible en staging: renombrar, mover alojamiento y volver a sincronizar manteniendo importe/fechas/habitación, rechazar retiro no vacío, retirar vacío, rechazar duplicados y reserva con pagos; privilegios anon=false, authenticated=true. No se modificaron reservas de prueba de manera persistente. Pendiente QA visual, segundo tenant con otro usuario, redistribución de cargos pagados y pagos, configuración automática y demás puntos del lote A. No se ha cambiado producción. No confundir retirar folio adicional vacío con borrar folio físico o principal.

### Lote Folios C — productos múltiples (candidato)
Migración staging 20261215230851_folio_v2_atomic_catalog_batch.sql: RPC atómico de catálogo activo (cantidades y modos existentes; servicios por noche abarcan estadía completa), precio autorizado recalculado en servidor con IVA, referencia de lote idempotente, validación final de líneas y saldo, auditoría, rechazo de precios desactualizados. Restricción inicial: sin pagos ni documentos financieros vigentes, sin fechas futuras, sin procesamiento real ni modificaciones manuales de precio. UI con búsqueda, categorías, catálogo, cantidades, selección de folio, resumen, notas, guardado y reintento con la misma clave. QA SQL reversible aprobado con dos productos, total exacto, repetición sin duplicación y rechazo de precio alterado. La prueba inicial detectó inconsistencia de IVA en cuatro fixtures 78–81 (Hotel QA staging); se corrigieron únicamente dichos fixtures sin pagos ni documentos, preservando importes de folio y verificando total contractual igual al ledger. QA visual pendiente. No producción. Restan reglas automáticas, traslados de pagos/cargos cobrados, estados pendientes y fecha operativa, ajustes/anulaciones/reembolsos, recibos, cuentas por cobrar/snapshots, conversiones reales e integraciones. No certificar paridad completa.
