# CRM Marketing · Preparación de campañas

## Acceso y alcance

En Informes → Ventas y crecimiento → CRM Marketing, cada hotel con PMS vigente, módulo `guest_crm` y acceso a `growth` puede preparar campañas. La ruta es la misma para todos los establecimientos. El módulo conserva las pestañas comerciales existentes, sin depender de Inteligencia, Tarifas inteligentes o Distribución. El plan Base conserva su navegación. No se modifican suscripciones ni valores de alta.

El flujo toma como referencia la [guía de campañas de Cloudbeds](https://myfrontdesk.cloudbeds.com/hc/es/articles/40713346072475-C%C3%B3mo-crear-una-campa%C3%B1a-de-correo-electr%C3%B3nico). El diseño utiliza los controles y colores de Habitación Llena e ilustraciones propias. La interfaz muestra **Sin envíos** durante el recorrido. Guardar un horario o una regla conserva la intención en el borrador. Nadie recibe un mensaje, tampoco al simular una prueba.

## Uso

En Lista de campañas se puede buscar, ordenar por actualización, filtrar por estado, duplicar, archivar y restaurar. El resumen muestra el alcance actual del alojamiento y los recursos guardados.

| Modalidad | Opciones |
| --- | --- |
| Única | Oferta, evento, boletín, invitación a volver y campaña libre |
| Por evento | Antes de la llegada, bienvenida, ingreso a un segmento, regreso, recuperación de OTA, cumpleaños y doble confirmación |

1. **Configuración.** Completá el nombre interno, el asunto, la línea de vista previa y los datos del remitente. Para la doble confirmación se pide una URL HTTPS. El enlace queda inactivo.
2. **Diseño.** Partí de una de las ocho plantillas o usá el editor por bloques, el texto con formato básico o el HTML. El diseño se puede guardar como plantilla del alojamiento. Los marcadores `{{nombre}}` y `{{hotel}}` se reemplazan en la vista previa. Para probar usá un nombre ficticio.
3. **Segmentos.** Elegí entre diez criterios o combiná dos por intersección. Podés excluir direcciones con reservas futuras y guardar la selección. Al editar un segmento no se modifican las reglas ya copiadas a un borrador.
4. **Programación.** Elegí una fecha y hora locales o un evento según la modalidad. La recuperación de OTA admite hasta 30 días posteriores al check-out. El alcance actual del segmento es una estimación, no un pronóstico de eventos futuros.
5. **Confirmación.** Revisá el resumen y usá los lápices para corregir secciones. Simular prueba muestra cómo se personalizaría el correo en pantalla. Guardar y salir también permite retomar una campaña incompleta con nombre.

## Datos y aislamiento

La migración `20261219002331_crm_campaign_drafts.sql` crea la tabla privada `hl_crm_drafts` con RLS y sin acceso directo de usuarios. La función pública `hl_crm_campaigns` exige sesión, acceso operativo, suscripción, permisos y módulos. Solo admite leer, guardar, archivar y restaurar. Cada edición requiere que coincidan propiedad y versión. Ante una edición simultánea se debe recargar y volver a abrir el recurso antes de reintentar.

La consulta resuelve los perfiles fusionados y las reservas asociadas. Calcula dentro de cada hotel los totales y el alcance por correo normalizado. Exige permiso de marketing por email, excluye correos inválidos y dominios de intermediarios reconocidos, y respeta las bajas y restricciones incluso cuando una dirección figura en varias fichas. La audiencia devuelve cantidades agregadas. No se copian direcciones de destinatarios a las campañas. Al llegar a confirmación se vuelven a consultar los datos.

La vista HTML utiliza una lista limitada de elementos y estilos en un marco aislado sin permisos. Se deshabilitan navegación, scripts y recursos externos. Las imágenes externas se representan con una descripción. El HTML original del borrador debe seguir tratándose como contenido no confiable en cualquier integración futura.

## Verificación y límites

- Ejecutar `npm run build` para las comprobaciones del proyecto y `node --test scripts/test-crm-campaigns.mjs` para la lógica del módulo.
- Probar el acceso en Base, Base con CRM y combinaciones de módulos. Recorrer ambos tipos de campaña, plantillas, segmentos, programación, simulación, recarga, edición, conflicto de versión, archivo y restauración.
- En staging se probaron escrituras con reversión transaccional, denegación de acceso, filtrado de direcciones y rechazo de la acción de envío. La prueba de interacción en Chromium usó datos sintéticos y respuestas simuladas del servidor.
- La entrega, el seguimiento de aperturas y clics, los filtros por campañas enviadas, la confirmación efectiva de suscripciones y la automatización en segundo plano quedan pendientes. No hay cola, tarea programada ni proveedor de correo para este flujo. Antes de una futura habilitación hay que validar la identidad del remitente, bajas, consentimiento al momento de enviar, deduplicación, saneamiento del HTML y funcionamiento con un proveedor autorizado.
