# Punto 14 · Catálogo y acceso por alojamiento
17 de diciembre de 2026 · Staging · Reemplaza la distribución comercial anterior para nuevas cotizaciones. No cambia contratos históricos ni el precio por habitaciones.

## Orden de implementación
- [x] Comparar el cotizador, menú, roles, base de datos y canales públicos.
- [x] Definir el alcance del básico y ocho adicionales. El sitio y el motor se venden por separado.
- [x] Sincronizar landing, precios, asistente comercial y Mi suscripción.
- [x] Unificar permisos por propiedad. Conservar las restricciones del rol y denegar por defecto una suscripción vencida.
- [x] Separar permisos del motor y del sitio web. Proteger publicación y nuevas ventas. Conservar la gestión de reservas anteriores.
- [x] Habilitar áreas operativas incluidas y preferencias reversibles. Ocultar un acceso no elimina datos ni cancela tareas.
- [x] Probar Base, cada adicional aislado, combinaciones, bajas y límites entre hoteles.
- [ ] Confirmar el despliegue de staging y revisar la versión antes del pase a producción.
- [ ] QA manual pendiente por decisión del titular. Antes de producción validar cada circuito, integraciones y contratos anteriores. No habilitar proveedores, ventas, cobros ni envíos reales por registrar un código.

## Base común
- Mantenimiento, órdenes, responsables y seguimiento. Inventario, proveedores, compras y movimientos. Grupos y eventos, asignaciones y coordinación.
- Huéspedes, historial, notas y conversaciones del portal, peticiones y respuestas manuales. CRM pago amplía con seguimiento comercial, segmentos y campañas.
- Tareas y avisos internos, limpieza y registro de recepción. Integraciones permite consultar servicios y sus requisitos sin contratar otro módulo.
- Informes operativos y financieros del establecimiento, ocupación, ADR y RevPAR. Inteligencia amplía con análisis avanzado y consolidación multipropiedad.
- Se conservan recepción, presupuestos, reservas manuales y múltiples, tarifas, servicios, caja, finanzas, equipo, soporte, plantillas y OlivIA Base con sus límites actuales. Reservar desde el PMS no requiere motor público.

## Adicionales por propiedad
Los importes son mensuales en ARS antes de impuestos. La autorización comercial no sustituye permisos de usuario ni validación del proveedor.

| Código | Adicional | ARS | Alcance |
|---|---|---:|---|
| booking_engine | Motor de reservas directas | 49.900 | Enlace de reservas propio, calendario de precios y disponibilidad del PMS. Funciona sin contratar el sitio web. |
| channel_manager | Channel Manager | 89.900 | Sincronización con Booking y otros canales. |
| arca | Facturación electrónica ARCA | 89.900 | Emisión de comprobantes fiscales. |
| ai | OlivIA Pro | 239.800 | Atención comercial por WhatsApp y agentes internos. Rutinas y alertas con control humano. |
| revenue | Tarifas inteligentes | 149.900 | Herramientas para optimizar ingresos. |
| guest_crm | CRM Marketing | 49.900 | Segmentación, campañas y seguimiento de opiniones del portal y oportunidades comerciales. |
| intelligence | Inteligencia avanzada | 59.900 | Indicadores avanzados y visión consolidada de propiedades autorizadas. |
| website_booking | Sitio web del hotel | 39.900 | Web personalizable con contacto directo. Integra reservas si se contrata el motor. |

El motor puede usarse por enlace o insertarse en un sitio externo. Un sitio sin motor ofrece contacto. Channel Manager no requiere motor propio. Agents utiliza el portal básico, sin comprar CRM Marketing. Cada automatización requiere los permisos de su producto. Las integraciones fiscales, dispositivos, mensajería y canales dependen de sus conectores. No ofrecer un componente en desarrollo como servicio validado.


## Evidencia y pendientes
- 32 pruebas automáticas del menú y cotizador. Incluyen los 2.048 subconjuntos de permisos comerciales para los roles configurados, sitio sin motor y motor sin sitio.
- Transacción revertida en staging con alta y baja de once permisos, aislamiento del otro establecimiento, alta de grupo y movimientos de inventario. Compra de 5 unidades y consumo de 2 dejan 3. Los importes son informativos y no generan gastos ni asientos.
- El control de visibilidad se aplica al menú y las vistas. No cambia la contratación ni cancela órdenes de mantenimiento o bloqueos existentes.
- [ ] QA funcional de reservas, enlaces públicos y gestión de reservas previas con motor vencido. Revisar todas las combinaciones de rol personalizado, usuario sin acceso, baja y reactivación.
- [ ] QA operativo de proveedores, servicios externos, credenciales y facturación antes de comercializar. Registrar por módulo el resultado del circuito completo y el procedimiento de reversión.
- [ ] Antes del pase a producción, conciliar contratos, sitios y motores ya publicados. Sin un permiso explícito el motor queda fuera de venta. No migrar automáticamente hoteles existentes sin ese relevamiento.

## Revisión del 18 de diciembre · ocho adicionales
- Directorio en /integraciones y Configuración → Integraciones para roles autorizados de Starter. La consulta no concede permisos ni activa dispositivos. Llaves y accesos queda en preparación. Se conservan los datos históricos.
- Motor de reservas, Channel Manager y ARCA conservan sus procesos propios. No se agrega una dependencia comercial. No emitir comprobantes, cobrar ni contactar proveedores por activar un plan.
- Recepción y limpieza dependen de Starter. El seguimiento del embudo se gestiona en Inteligencia. Las reglas del portal pertenecen a OlivIA Pro y requieren mantenimiento para crear órdenes. Mensajería corresponde a OlivIA Pro y la configuración de cobros del sitio requiere Sitio web y Finanzas.
- La activación de conectores y disparadores de staging se valida por separado. No confundir acceso al directorio con conexión operativa. Las cifras de once permisos y 2.048 combinaciones documentan el catálogo anterior. El actual tiene 256 combinaciones.

### Validación comercial
OlivIA Pro conserva el código ai. El precio orientativo suma las dos tarifas previas y queda pendiente de confirmación comercial. Los enlaces anteriores de WhatsApp se normalizan a una sola selección. Se conservan las bajas explícitas y los importes contratados. El proveedor de WhatsApp sigue pendiente de conexión.
Starter permite seleccionar alojamientos autorizados. Inteligencia avanzada mantiene las métricas consolidadas. CRM Marketing permite revisar las últimas 200 opiniones del portal y registrar seguimiento interno sin publicar respuestas ni importar reseñas externas.
