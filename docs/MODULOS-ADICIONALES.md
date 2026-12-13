# MÓDULOS ADICIONALES — catálogo y criterios de aceptación
Actualizado 12/12/2026. No equivale a disponibilidad comercial. Un módulo debe estar autorizado, configurado y validado antes de ofrecer activación. Base nunca depende de un adicional.
## Catálogo comercial actual (planQuote.mjs)
| Adicional | Código comercial | Precio mensual orientativo ARS | Estado / correspondencia técnica |
|---|---|---:|---|
| Channel Manager | channel_manager | 89.900 | Grant técnico existente; integración Channex por validar extremo a extremo. |
| Facturación electrónica ARCA | arca | 89.900 | Sin grant dedicado en catálogo observado; definir autorización, configuración y emisión real antes de ofrecer. |
| OlivIA Ventas 24/7 | whatsapp | 149.900 | En desarrollo; sin grant dedicado observado. WhatsApp oficial, consentimiento y proveedor confiable. |
| OlivIA Agents | ai | 89.900 | En desarrollo; no confundir con OlivIA incluida. |
| Tarifas inteligentes | revenue | 149.900 | Grant existente; verificar recomendaciones, autorización y aplicación sin cambios no consentidos. |
| Mantenimiento | maintenance | 24.900 | En desarrollo. Órdenes de trabajo, incidencias y seguimiento de reparaciones. |
| Inventario y compras | purchasing | 34.900 | En desarrollo. Control de stock, proveedores, movimientos y compras. |
| CRM de huéspedes | guest_crm | 49.900 | En desarrollo. Segmentación, historial comercial y seguimiento de oportunidades. |
| Inteligencia y multipropiedad | intelligence | 59.900 | En desarrollo. Indicadores avanzados y visión consolidada de propiedades autorizadas. |
| Automatizaciones operativas | automations | 39.900 | En desarrollo. Rutinas, tareas, alertas y seguimiento de procesos. |
| Grupos y eventos | groups | 29.900 | En desarrollo. Gestión avanzada de contingentes, cupos y coordinación grupal. |
| Llaves y accesos | keys_access | 24.900 | En desarrollo. Gestión de accesos e integraciones compatibles; hardware no incluido. |
| Sitio web del hotel | website_booking | 39.900 | En desarrollo. Sitio propio personalizable conectado al motor de reservas incluido en Base. |
Precios orientativos; no habilitar ni cobrar automáticamente. Referencias de mercado consultadas el 12/12/2026: https://www.pxsol.com/es-ar/precios (PMS 98.000 / 162.500 ARS + IVA según funciones); https://www.todoalojamiento.ar/tarifario (sitio web 48.600 ARS); https://hotelsync.com/pricing/ (adicionales USD 2 por unidad/mes); https://www.helloshift.com/pricing (operaciones y mensajería desde USD 1,25 por habitación/mes, mínimos aplicables). Precios propios estimados, no equivalencias exactas ni cotizaciones de proveedores.
## Catálogo técnico adicional
Los 12 códigos adicionales actuales son: ai, automations, channel_manager, groups, guest_crm, intelligence, keys_access, maintenance, purchasing, revenue, upselling, website_booking. Los 12 códigos técnicos se muestran en el catálogo comercial, junto a ARCA y WhatsApp (14 propuestas); no equivale a habilitación efectiva.
| Código | Alcance a validar |
|---|---|
| ai | Agentes y asistencia avanzada, separados del asistente Base. |
| automations | Rutinas, tareas, registro operativo, integraciones y mensajería según permisos. |
| channel_manager | Canales, mapeo, reservas y sincronización de tarifas/disponibilidad. |
| groups | Grupos avanzados; no quitar las reservas de múltiples habitaciones de Base. |
| guest_crm | Conversaciones, peticiones y gestión comercial avanzada. |
| intelligence | Indicadores avanzados y multipropiedad autorizada. |
| keys_access | Accesos/llaves, integración y seguridad; verificar UI efectiva. |
| maintenance | Órdenes de trabajo y fuera de servicio. |
| purchasing | Inventario y compras. |
| revenue | Gestión avanzada de tarifas e ingresos. |
| upselling | Código histórico: catálogo y cargos incluidos en Base; conservar datos y grants históricos, no vender como adicional. |
| website_booking | Sitio web del alojamiento; el motor de reservas directas es Base. |
## Integración modular obligatoria
- Base + un adicional, varios o Full: misma implementación por capacidad y aislamiento por property_id, RLS y servidor. Dependencias explícitas, navegación y permisos; evitar efectos colaterales al activar/desactivar.
- Channel: conexión autorizada, mapeo, reservas entrantes en el mismo Planning, ficha y Dashboard, disponibilidad compartida, cancelaciones, idempotencia, errores/reintentos y desconexión. Sandbox primero; no abrir ventas.
- ARCA: autorización propia, credenciales server-side, ambiente homologación, validación fiscal y comprobantes vinculados a folios; no cobrar ni emitir reales durante QA.
- WhatsApp: autorización propia, alta oficial, consentimiento, plantillas, trazabilidad, derivación humana y prevención de envíos cruzados.
- Agents: aprobación humana para acciones sensibles, permisos, límites, auditoría, sin acciones inventadas.
- Revenue: cálculo verificable, precios comerciales e IVA, revisión humana y reglas de aplicación.
- El catálogo técnico de 12 y las 14 propuestas comerciales no son equivalentes 1:1. Resolver arca/whatsapp con grants explícitos, migraciones, protección backend y pruebas antes de comercializar. No crear códigos por hotel.
## Orden
Primero cerrar Base, seguridad y pipeline. Luego desarrollar y validar cada adicional individualmente; combinaciones y Full. Actualizar este catálogo, landing y estado por cada release.

## Límite con Base: centro tarifario
Base incluye calendario, generación inicial, identificación informativa de fines de semana/feriados nacionales AR y ajustes porcentuales confirmados. Revenue amplía ese mismo calendario con recomendaciones basadas en ocupación, demanda, competencia, velocidad de reservas y automatización autorizada; no duplica el modelo de tarifas. Estas capacidades avanzadas siguen sujetas a desarrollo y validación. Temporadas/eventos locales persistentes aún pendientes.

## Límite con Base: comunicación por correo (13/12/2026)
Los correos transaccionales esenciales corresponden a Starter (ver PLAN-BASICO y notification-email-rollout). CRM y automatizaciones adicionales podrán ampliar con segmentación, campañas consentidas, secuencias avanzadas, venta adicional y métricas comerciales. No condicionar las confirmaciones de reserva ni los avisos esenciales a un módulo pago. No activar adicionales en este lote.

## Cambio comercial 13/12/2026
Servicios y venta adicional sale del cotizador (13 propuestas pagas); el código técnico upselling se conserva por compatibilidad, sin condicionar el catálogo de Base. No cambiar contratos históricos. Cualquier automatización comercial avanzada futura será una capacidad distinta, sin volver a cobrar el catálogo básico.
