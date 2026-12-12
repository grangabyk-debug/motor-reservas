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
Precios orientativos ya definidos en el cotizador; no habilitar ni cobrar automáticamente.
## Catálogo técnico adicional
Los 12 códigos adicionales actuales son: ai, automations, channel_manager, groups, guest_crm, intelligence, keys_access, maintenance, purchasing, revenue, upselling, website_booking. Además de los cinco comerciales, existen capacidades internas que no se deben anunciar como productos terminados sin definir alcance, precio y QA.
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
| upselling | Servicios y extras. |
| website_booking | Sitio web del alojamiento; el motor de reservas directas es Base. |
## Integración modular obligatoria
- Base + un adicional, varios o Full: misma implementación por capacidad y aislamiento por property_id, RLS y servidor. Dependencias explícitas, navegación y permisos; evitar efectos colaterales al activar/desactivar.
- Channel: conexión autorizada, mapeo, reservas entrantes en el mismo Planning, ficha y Dashboard, disponibilidad compartida, cancelaciones, idempotencia, errores/reintentos y desconexión. Sandbox primero; no abrir ventas.
- ARCA: autorización propia, credenciales server-side, ambiente homologación, validación fiscal y comprobantes vinculados a folios; no cobrar ni emitir reales durante QA.
- WhatsApp: autorización propia, alta oficial, consentimiento, plantillas, trazabilidad, derivación humana y prevención de envíos cruzados.
- Agents: aprobación humana para acciones sensibles, permisos, límites, auditoría, sin acciones inventadas.
- Revenue: cálculo verificable, precios comerciales e IVA, revisión humana y reglas de aplicación.
- El catálogo técnico de 12 y los 5 comerciales no son equivalentes 1:1. Resolver arca/whatsapp con grants explícitos, migraciones, protección backend y pruebas antes de comercializar. No crear códigos por hotel.
## Orden
Primero cerrar Base, seguridad y pipeline. Luego desarrollar y validar cada adicional individualmente; combinaciones y Full. Actualizar este catálogo, landing y estado por cada release.
