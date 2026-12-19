# PLAN BÁSICO — contrato comercial y funcional
Actualizado: 12/12/2026. Estado: implementado a nivel de navegación y componentes, en QA funcional; no certificar como terminado al 100%.
Fuente técnica: app/pms-next/core/publicLaunchMenu.mjs, navigation.js, releaseProfile.mjs; Supabase hotel_plan_modules y resolución de permisos. Base = core_pms + finance + housekeeping + maintenance + purchasing + groups. OlivIA básica usa el acceso core_pms, no exige el adicional ai.
## Áreas incluidas
| Área | Alcance incluido / límite |
|---|---|
| Dashboard | Resumen de operación, llegadas, salidas, ocupación y alertas; no confundir con inteligencia avanzada. |
| Planning | Inventario por habitación, reservas y bloqueos; crear, mover y extender según disponibilidad y permisos. |
| Reservas | Individuales y múltiples habitaciones, ficha, huéspedes, estadía, estado, folios y cobros; verificar check-in/out, no-show y modificaciones. |
| Presupuestos | Cotización y conversión a reserva con revalidación de disponibilidad. |
| Mantenimiento | Órdenes, bloqueos y seguimiento. |
| Inventario y compras | Stock, mínimos y movimientos. |
| Grupos y eventos | Coordinación y vínculo a reservas. |
| Mensajes y peticiones | Conversaciones del portal, atención manual e historial. |
| Tareas y control diario | Seguimiento y avisos internos. |
| Huéspedes | Fichas, historial y datos autorizados; sin prometer CRM avanzado. |
| Caja diaria | Cobros, medios de pago, movimientos, arqueo y comprobantes internos. |
| Finanzas | Resumen, Pagos, Gastos; no emisión electrónica ARCA ni automatización de cobros en Base. |
| Housekeeping | Estado, tareas y limpieza coordinadas con recepción; checklist común. |
| Tarifas y disponibilidad | [Matriz por habitación o plan](pms-next/matriz-tarifaria-staging.md), edición por fecha, intervalos, asignación sin sobreventa, planes y paquetes, moneda e impuestos conforme al contrato de precios finales; generación inicial con objetivo de 365 días y mínimo operativo de 180 días consecutivos, fines de semana y fechas especiales oficiales de Argentina, selector por evento y aviso discreto de revisión, ajustes manuales confirmados (candidato staging; QA pendiente). |
| Informes | Ocupación, rendimiento, ADR/RevPAR y canales según datos registrados; no revenue automático. |
| Informes de recepción | Informes operativos, impresión y exportación según pantalla. |
| Actividad | Registro de cambios autorizado. |
| Equipo | Usuarios, roles y permisos. |
| Configuración | Propiedad y preferencias; inventario (pisos, tipos, habitaciones y conjuntos manuales); reservas (orígenes, políticas y correos); finanzas (impuestos, medios de cobro, cargos y comisiones); roles y permisos. |
| Puesta en marcha | Checklist de configuración y cobertura de 180 días consecutivos para todas las habitaciones activas, objetivo 365; aviso específico de ampliación al bajar del mínimo. Aviso de inicio de sesión no bloqueante para roles de gestión autorizados con pasos pendientes. |
| Centro de ayuda | Guías de uso. |
| Ayuda y soporte | Consultas, seguimiento y feedback. |
| Mi suscripción | Consulta de condiciones registradas; no contratación ni cobro automático. |
## Alcances condicionados
- Correos a huéspedes: plantillas, preferencias y vista previa. Envíos automáticos no habilitados (proveedor/programador pendientes); no venderlos como activos.
- OlivIA Base: asistencia de consultas, resumen e informes y borradores, con permisos y disponibilidad del proveedor; landing indica hasta 300 consultas mensuales, verificar cuota efectiva antes de cerrar QA. No envía mensajes ni ejecuta acciones automáticamente.
- Motor adicional: requiere habitaciones habilitadas, tarifas y publicación por el hotel. No confundir vista previa con venta activa. No publicar el motor por defecto.
- Plantillas comunes: 3 políticas de cancelación, 4 tareas de limpieza, 16 cuentas contables; respetar personalización y archivo.
## Oferta y precios
Cotizador actual app/marketing/planQuote.mjs (ARS mensuales orientativos, condiciones/impuestos a confirmar): hasta 5 hab 39.900; hasta 10 59.900; hasta 15 79.900; hasta 20 99.900; hasta 30 139.900; más de 30 a medida. Demo personalizada, sin anunciar duración. Mantener condiciones de pruebas ya acordadas. No sobrescribir precios ni límites de suscripciones existentes. Referencia de 15 habitaciones corregida a 79.900; el alta asistida permite elegir los cinco tramos del cotizador y conserva el precio acordado explícitamente. Más de 30 requiere propuesta a medida. No alterar suscripciones existentes.
## No incluido
Motor de reservas público, sitio web, Channel Manager/OTAs, emisión ARCA, OlivIA Pro, OlivIA Pro 24/7, tarifas inteligentes y otras capacidades del catálogo adicional. Una reserva ingresada manualmente desde una OTA no significa sincronización automática.
## Criterio comercial
La landing debe declarar exactamente lo disponible, lo condicionado y lo pendiente. Una captura, un menú o un código implementado no acreditan que el recorrido esté validado de extremo a extremo. Mantener este inventario y la landing en cada release. No cambiar el alcance comercial sin decisión explícita.

## Evolución aprobada del motor de reservas (12/12/2026)
El motor directo pasa a ser adicional en staging. Objetivo de desarrollo: 1) rediseño responsive, recorrido de compra, galería por categoría y calendario existente; 2) planes tarifarios, promociones y códigos, selección múltiple y combinaciones por capacidad; 3) cobros online, confirmaciones, medición de conversión, widgets y seguimiento de abandono por canales autorizados. No anunciar estas capacidades como operativas hasta validar cada circuito. Costos de proveedores de pagos/mensajería no implican gratuidad. Seguimiento por WhatsApp requiere el módulo y conexión oficial autorizados; el comparador real OTA, Google Hotels y OlivIA Pro 24/7 quedan fuera de Base como adicionales pagos; catálogo de servicios y cargos pasa a Base por decisión posterior. No cambiar precios ni habilitar módulos por este documento. Todas las mejoras usan el motor compartido, políticas, inventario y tarifas de cada propiedad.

## Alcance de correo transaccional aprobado (13/12/2026)
Starter debe incluir avisos esenciales de operación del hotel y comunicación de estadía (pendiente, confirmación, modificación, cancelación, pago, llegada y agradecimiento); resumen diario opcional, respuesta de soporte y alta asistida. Avisos comerciales/soporte de plataforma son internos, no un grant del hotel. Catálogo y criterios en [notification-email-rollout](pms-next/notification-email-rollout.md). Alcance objetivo aprobado, todavía no operativo de punta a punta; no modificar oferta pública hasta QA. Campañas y secuencias comerciales avanzadas fuera de Base.

## Acceso y activación
Objetivo aprobado: alta asistida, invitación segura de uso único, creación de contraseña, recuperación, recuerdo opcional del correo y visibilidad de contraseña. Plantillas Auth y QA en docs/auth-email-templates/README.md. No declarar el circuito operativo hasta validar SMTP, controles del servidor y alta real en staging.

## Servicios y extras — ampliación Starter aprobada (13/12/2026)
Catálogo de servicios por propiedad, modos de cobro, activación, precio e IVA. Se incorpora a Configuración sin nueva entrada lateral y a la ficha existente mediante Cargos y extras; no requiere upselling ni sube precio. Alta de reserva, check-in, consumo y revisión de check-out deben compartir catálogo y folios; no duplicar cargos. En desarrollo: selección anticipada en paso final de Nueva reserva (el RPC actual recibe servicios vacíos), venta pública opcional, validación de cierre y atomicidad de cargos posteriores. No prometer operación completa antes del QA. No modificar pagos ni suscripciones históricas.

## Revisión del check-out y folios (14/12/2026)
El servidor vigente exige conciliar el saldo de la reserva y los folios de habitación antes del check-out completo; la salida parcial por habitación también valida su folio. La interfaz debe reflejar esa regla, releer los cobros y no ofrecer confirmar una salida con deuda que el servidor rechazará. No cambia la política comercial ni modifica pagos históricos. Pendiente de validación aislada: salida del último pasajero y liberación de habitación, conciliación de asignaciones tras devoluciones y pruebas integrales de housekeeping, disponibilidad y grupos. No certificar el circuito integral sólo por compilación o consulta de saldos.

### Salida individual de pasajeros
La salida del último pasajero utiliza el check-out de habitación y sus controles de saldo; si corresponde, el cierre completo. Si la nómina está incompleta se exige completarla o gestionar la salida por habitación. No se realiza check-in implícito. QA SQL reversible con datos ficticios de Durazno: cinco escenarios y rollback aprobados. Pendiente QA visual del release y casos ampliados.

## Comprobantes internos Starter (candidato)
Desde la ficha de reserva: emisión de comprobante X de estado de cuenta con numeración independiente por propiedad e historial de snapshots, descarga PDF, envío manual por correo con adjunto y descarga + apertura de WhatsApp Web para adjuntar manualmente. Documento no fiscal, no válido como factura, no acredita por sí solo un pago. No modifica pagos, folios ni documentos fiscales ni requiere ARCA. Roles operativos autorizados y aislamiento por propiedad. ARCA conserva alcance adicional independiente.

Comprobantes X permiten elegir todos o determinados cargos activos, con subtotal fiscal, IVA y total correspondientes. La emisión parcial no atribuye pagos globales ni muestra saldo general. Historial y PDF inmutables; ningún cargo queda marcado como facturado por emitir X.

La selección de X se integra directamente en Folios de la estadía, con selección por cargo/folio/reserva, total y revisión previa. Historial X en la misma cabecera.


## Huéspedes — ampliación de operación Base (candidato staging 16/12/2026)
Directorio, edición y preferencias, historial consolidado, reconocimiento de recurrentes, vinculación de perfil al reservar, estados internos personalizados y revisión supervisada de duplicados. La unificación no borra perfiles ni altera reservas históricas; consentimiento explícito y exclusiones se protegen. Segmentos comerciales avanzados e interacciones requieren guest_crm. No afirmar disponibilidad comercial del nuevo flujo hasta QA y publicación.


### Informes — candidato punto 10 (staging)
Centro de informes por producción, recepción y finanzas (según permisos), búsqueda y favoritos por usuario/propiedad en el dispositivo. Comparativa anual, datos reales de reservas, reporte del gerente, ocupación, canales, llegadas/salidas y estados, hojas operativas, transacciones, ingresos por servicio, turnos y saldos de folio; exportaciones CSV/XLSX e impresión. El rendimiento de reservas es una estimación y utiliza inventario activo actual; los cierres financieros se consultan desde sus fuentes protegidas. No incluye nuevas automatizaciones de envíos ni inventario histórico. Pendiente QA de Base y Full, sin publicación en producción.


### 16/12/2026 — Configuración contextual y modo claro del PMS (staging)
Por indicación de Gabriel, en modo claro el lateral principal conserva el azul marino. Esta pauta reemplaza las franjas oscuras y los bordes dorados permanentes de navegación interior. Usar superficies blancas, fondo gris claro, separadores neutros, selección dorada suave y foco visible. Mantener la semántica operativa y modo noche. Configuración agrupa Propiedad (perfil, políticas y orígenes), Alojamientos (tipos, habitaciones, pisos y conjuntos), Usuarios, Sistema, Correos, Finanzas, Productos e Integraciones según acceso. Cada categoría presenta sólo sus opciones. Búsqueda transversal, enlaces previos y puesta en marcha se conservan. No cambia el alcance del plan, los permisos ni los datos.

## Punto 14 · 17/12/2026 · Staging
La distribución vigente para staging está en docs/pms-next/plan-14-modulos.md. Base incluye mantenimiento, inventario y compras, grupos y eventos. Integraciones se incluye en Starter. Llaves y accesos queda en preparación. Cada producto incluye sus automatizaciones. Starter permite cambiar de propiedad y los informes consolidados requieren Inteligencia avanzada. Hay 8 adicionales, con motor independiente a ARS 49.900 mensuales. La distribución histórica anterior queda reemplazada para staging. Sin cambios en producción. QA funcional pendiente.

## Starter · Lote 1 en staging · 18/12/2026

- Informes de recepción muestra desayunos por fecha de servicio. El total de cocina suma incluidos y extras. Los huéspedes sin régimen identificable figuran aparte.
- El folio permite preparar una seña antes del ingreso, copiar la solicitud de transferencia, ajustar el objetivo y registrar un anticipo ya recibido contra alojamiento. Se mantienen los permisos y las condiciones de caja.
- En Configuración, Correos a huéspedes reúne automatizaciones, agenda, historial e identidad. Cada hotel puede preparar siete mensajes y fijar horarios locales para llegada y agradecimiento. La agenda empieza pausada. Los eventos automáticos quedan dentro del PMS.

Pendientes de QA en staging. El lote no habilita un proveedor, enlaces de cobro nuevos, confirmación automática, envíos ni reintentos externos.

## Starter · Lote 2 en staging · 18/12/2026

- En Planning → Nueva reserva se puede usar una habitación de referencia para cotizar y elegir **Asignar el número más adelante**. Se descuenta una unidad de esa categoría por noche. Recepción asigna el número en **Sin asignar** antes del ingreso. Aplica a una habitación, tarifa base, sin servicios iniciales ni cotización previa.
- Si no hay disponibilidad continua, el asistente busca dos tramos consecutivos con un cambio de habitación para los mismos huéspedes. Una reserva conserva el total, la política y la ficha con ambas fechas. Hasta 30 noches y 250 habitaciones en la búsqueda, a tarifa base sin descuentos, adicionales ni promociones. Las reservas históricas se conservan.
- En Grupos y eventos → Cupos se indica categoría, fechas, cantidad y vencimiento. Cada nueva reserva que selecciona un cupo con esas mismas fechas toma una unidad. Vincular una reserva existente no consume cupos.
- Cuenta grupal muestra importes por moneda y permite revisar y trasladar solo alojamiento a un folio de empresa por reserva. Cada huésped conserva sus extras. No se cobran importes al trasladar cargos. Las reservas con pagos o documentos protegidos requieren revisión individual.

## Starter · Lote 3 en staging · 18/12/2026

- En Tarifas y disponibilidad → Planes → Editar varios planes se pueden elegir hasta 50 planes. Para cupos o cierres de venta, marcar hasta ocho períodos y los días de semana, con un máximo de 366 noches distintas. La última fecha está incluida. Cero impide ventas nuevas. Volver al cupo habitual elimina las excepciones elegidas. El porcentaje reemplaza el ajuste en toda la vigencia de los planes porcentuales. Antes de confirmar se muestran los cambios. El historial reúne los últimos 50 movimientos de precio, cupo y venta.
- Configuración → Recepción → Campos y fichas de ingreso permite crear campos de texto, número, fecha, sí o no y listas. Los de huésped se completan en Datos y se conservan entre estadías. Los de reserva aparecen en el resumen de esa estadía. Es posible archivar y recuperar definiciones sin perder respuestas.
- Llegadas y Hojas de recepción → Llegadas permiten elegir una plantilla y las reservas del día para imprimir o guardar como PDF. Se respetan los filtros y se vuelve a consultar la estadía antes de generar la vista previa. Cada ficha empieza en una nueva página. Las plantillas admiten condiciones, acompañantes, contacto, documentos y texto de firma. Los campos internos solo aparecen si tanto el campo como la plantilla permiten imprimirlos.
- En Informes → Informes programados se eligen llegadas, salidas, estadías previstas o reservas vigentes creadas ayer. Se configura frecuencia diaria, semanal o el primer día del mes, hora local, rol y destino. Se puede pausar y reanudar. Al abrir o actualizar la bandeja se prepara solo el último resumen vencido por programación desde su configuración. El historial muestra hasta 100 resúmenes. El destino correo queda en preparación, sin envíos externos ni tareas en segundo plano. El Resumen diario anterior sigue separado.

QA operativo pendiente por decisión del equipo. Sin cambios en producción.

## Starter · Lote 4 · 19/12/2026 · Staging

- Informes → Recepción → Copia de turno reúne llegadas, salidas, alojados, habitaciones y tareas de limpieza pendientes en un único PDF A4 de hoy, incluso si se está mirando otra fecha. Se vuelve a consultar la propiedad antes de emitirlo. El nombre del titular es opcional. El archivo se guarda en el dispositivo y permite consultar la situación previa a un corte. La copia es estática y no registra operaciones sin conexión.
- Campana → Configuración de notificaciones → Avisos de turno permite elegir 4, 8 o 12 horas por usuario, propiedad y navegador. Se pueden seleccionar reservas nuevas, cancelaciones y habitaciones listas. El aviso lleva a la ficha y omite datos personales. Requiere permiso del dispositivo, una sesión vigente y el PMS en ejecución. No se garantiza entrega si se cierra el PMS, el navegador suspende la aplicación o se interrumpe la conexión. No hay servicio de envío externo.
- En celular, Más agrupa secciones, busca por nombre y permite cambiar el tema. La cabecera conserva búsqueda, asistente, campana y nueva reserva según permisos. La lista de reservas solo muestra filtros aplicados. En Informes de recepción cada tarjeta reúne el total y el acceso al detalle.
