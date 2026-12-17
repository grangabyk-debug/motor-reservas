# Punto 14 · Catálogo y acceso por alojamiento
17 de diciembre de 2026 · Staging · Reemplaza la distribución comercial anterior para nuevas cotizaciones. No cambia contratos históricos ni el precio por habitaciones.

## Orden de implementación
- [x] Comparar el cotizador, menú, roles, base de datos y canales públicos.
- [x] Definir el alcance del básico y once adicionales. El sitio y el motor se venden por separado.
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
- Tareas y avisos internos, limpieza y registro de recepción. Automatizaciones avanzadas amplían con flujos configurables e integraciones.
- Informes operativos y financieros del establecimiento, ocupación, ADR y RevPAR. Inteligencia amplía con análisis avanzado y consolidación multipropiedad.
- Se conservan recepción, presupuestos, reservas manuales y múltiples, tarifas, servicios, caja, finanzas, equipo, soporte, plantillas y OlivIA Base con sus límites actuales. Reservar desde el PMS no requiere motor público.

## Adicionales por propiedad
Los importes son mensuales en ARS antes de impuestos. La autorización comercial no sustituye permisos de usuario ni validación del proveedor.

| Código | Adicional | ARS | Alcance |
|---|---|---:|---|
| booking_engine | Motor de reservas directas | 49.900 | Enlace de reservas propio, calendario de precios y disponibilidad del PMS. Funciona sin contratar el sitio web. |
| channel_manager | Channel Manager | 89.900 | Sincronización con Booking y otros canales. |
| arca | Facturación electrónica ARCA | 89.900 | Emisión de comprobantes fiscales. |
| whatsapp | OlivIA Ventas 24/7 | 149.900 | Atención comercial y seguimiento de consultas por WhatsApp. |
| ai | OlivIA Agents | 89.900 | Agentes para recepción, administración y operación. Rutinas y alertas con control humano. |
| revenue | Tarifas inteligentes | 149.900 | Herramientas para optimizar ingresos. |
| guest_crm | CRM Marketing | 49.900 | Segmentación, campañas y seguimiento de oportunidades comerciales. |
| intelligence | Inteligencia avanzada y multipropiedad | 59.900 | Indicadores avanzados y visión consolidada de propiedades autorizadas. |
| automations | Automatizaciones avanzadas | 39.900 | Flujos configurables, integraciones y acciones recurrentes. |
| keys_access | Llaves y accesos | 24.900 | Gestión de accesos e integraciones compatibles; hardware no incluido. |
| website_booking | Sitio web del hotel | 39.900 | Web personalizable con contacto directo. Integra reservas si se contrata el motor. |

El motor puede usarse por enlace o insertarse en un sitio externo. Un sitio sin motor ofrece contacto. Channel Manager no requiere motor propio. Agents utiliza el portal básico, sin comprar CRM Marketing. Para acciones que ejecutan automatizaciones se requiere automations. Las integraciones fiscales, dispositivos, mensajería y canales dependen de sus conectores. No ofrecer un componente en desarrollo como servicio validado.


## Evidencia y pendientes
- 32 pruebas automáticas del menú y cotizador. Incluyen los 2.048 subconjuntos de permisos comerciales para los roles configurados, sitio sin motor y motor sin sitio.
- Transacción revertida en staging con alta y baja de once permisos, aislamiento del otro establecimiento, alta de grupo y movimientos de inventario. Compra de 5 unidades y consumo de 2 dejan 3. Los importes son informativos y no generan gastos ni asientos.
- El control de visibilidad se aplica al menú y las vistas. No cambia la contratación ni cancela órdenes de mantenimiento o bloqueos existentes.
- [ ] QA funcional de reservas, enlaces públicos y gestión de reservas previas con motor vencido. Revisar todas las combinaciones de rol personalizado, usuario sin acceso, baja y reactivación.
- [ ] QA operativo de proveedores, servicios externos, credenciales y facturación antes de comercializar. Registrar por módulo el resultado del circuito completo y el procedimiento de reversión.
- [ ] Antes del pase a producción, conciliar contratos, sitios y motores ya publicados. Sin un permiso explícito el motor queda fuera de venta. No migrar automáticamente hoteles existentes sin ese relevamiento.
