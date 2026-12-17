# MÓDULOS ADICIONALES — catálogo y criterios de aceptación
Actualizado 12/12/2026. No equivale a disponibilidad comercial. Un módulo debe estar autorizado, configurado y validado antes de ofrecer activación. Base nunca depende de un adicional.
## Catálogo comercial y técnico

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


## Integración modular obligatoria
- Base + un adicional, varios o Full: misma implementación por capacidad y aislamiento por property_id, RLS y servidor. Dependencias explícitas, navegación y permisos; evitar efectos colaterales al activar/desactivar.
- Channel: conexión autorizada, mapeo, reservas entrantes en el mismo Planning, ficha y Dashboard, disponibilidad compartida, cancelaciones, idempotencia, errores/reintentos y desconexión. Sandbox primero; no abrir ventas.
- ARCA: autorización propia, credenciales server-side, ambiente homologación, validación fiscal y comprobantes vinculados a folios; no cobrar ni emitir reales durante QA.
- WhatsApp: autorización propia, alta oficial, consentimiento, plantillas, trazabilidad, derivación humana y prevención de envíos cruzados.
- Agents: aprobación humana para acciones sensibles, permisos, límites, auditoría, sin acciones inventadas.
- Revenue: cálculo verificable, precios comerciales e IVA, revisión humana y reglas de aplicación.
- ARCA y WhatsApp requieren alta y configuración del proveedor además de su permiso individual.
## Orden
Primero cerrar Base, seguridad y pipeline. Luego desarrollar y validar cada adicional individualmente; combinaciones y Full. Actualizar este catálogo, landing y estado por cada release.

## Límite con Base: centro tarifario
Base incluye calendario, generación inicial, identificación informativa de fines de semana/feriados nacionales AR y ajustes porcentuales confirmados. Revenue amplía ese mismo calendario con recomendaciones basadas en ocupación, demanda, competencia, velocidad de reservas y automatización autorizada; no duplica el modelo de tarifas. Estas capacidades avanzadas siguen sujetas a desarrollo y validación. Temporadas/eventos locales persistentes aún pendientes.

## Límite con Base: comunicación por correo (13/12/2026)
Los correos transaccionales esenciales corresponden a Starter (ver PLAN-BASICO y notification-email-rollout). CRM y automatizaciones adicionales podrán ampliar con segmentación, campañas consentidas, secuencias avanzadas, venta adicional y métricas comerciales. No condicionar las confirmaciones de reserva ni los avisos esenciales a un módulo pago. No activar adicionales en este lote.

## Cambio comercial 13/12/2026
Servicios y venta adicional sale del cotizador (13 propuestas pagas); el código técnico upselling se conserva por compatibilidad, sin condicionar el catálogo de Base. No cambiar contratos históricos. Cualquier automatización comercial avanzada futura será una capacidad distinta, sin volver a cobrar el catálogo básico.

## Punto 14 · 17/12/2026 · Staging
La distribución vigente para staging está en docs/pms-next/plan-14-modulos.md. Base incluye mantenimiento, inventario y compras, grupos y eventos. Se separan CRM Marketing, automatizaciones avanzadas e inteligencia avanzada de la operación diaria. Hay 11 adicionales, con motor independiente a ARS 49.900 mensuales. La distribución histórica anterior queda reemplazada para staging. Sin cambios en producción. QA funcional pendiente.
