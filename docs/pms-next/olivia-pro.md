# OlivIA Pro · Agente para huéspedes

## Dónde se configura

Abrí Huéspedes → Canales de mensajería, o ingresá desde Conversaciones → OlivIA Pro. Ambos accesos llevan al mismo editor. Cada alojamiento necesita Starter vigente, OlivIA Pro (`ai`) y los permisos del rol. La administración se reserva al titular, administración y gerencia. Recepción y auditoría nocturna pueden revisar sugerencias en la bandeja según sus permisos. Se conserva la bandeja del plan Base. La preparación del agente es independiente de CRM Marketing, del motor y del gestor de canales.

El recorrido se basa en las guías de [configuración del agente](https://myfrontdesk.cloudbeds.com/hc/es/articles/59075057715227-Configura-el-Cloudbeds-Guest-Agent-para-Guest-Experience) y [flujos y respuestas sugeridas](https://myfrontdesk.cloudbeds.com/hc/es/articles/59180662364443-Gestiona-los-flujos-de-trabajo-y-las-respuestas-sugeridas-del-Cloudbeds-Guest-Agent) de Cloudbeds. El diseño y los componentes de Habitación Llena usan los modos claro y oscuro del PMS.

## Preparación

1. En **Agente**, elegí nombre y tono. La bienvenida y el nombre se ven en el simulador. Las instrucciones internas sirven como guía para el equipo. El tono agrega un saludo a la sugerencia de una pregunta frecuente. Los textos de los flujos conservan la redacción del hotel.
2. Usá **Preparar respuestas** para revisar los horarios y la ciudad del PMS. También podés usar **Fuentes de conocimiento** para registrar documentos de texto UTF-8 (TXT o MD), texto pegado y sitios web con un extracto revisado. Las direcciones son referencias HTTPS. El sistema no rastrea las páginas. Se guarda texto, no archivos originales. No incluyas credenciales, información de pago ni datos personales.
3. Para preparar preguntas desde una fuente pública, escribí una pregunta y su respuesta en la misma línea, por ejemplo «¿Hay estacionamiento? Consultá en recepción». Elegí **Generar respuestas**, revisá cada una y aceptá por separado o en conjunto. La generación es local y determinista. Los documentos privados quedan fuera. Se pueden crear y editar preguntas manualmente. Revisá las respuestas si cambian los horarios o las políticas del hotel.
4. En **Flujos de trabajo**, definí frases literales, respuesta y opción de ticket. La primera coincidencia activa tiene prioridad. Reordená con las flechas. Hay hasta 20 flujos de 1 a 12 frases cada uno. Los tickets requieren mantenimiento. La vista previa muestra qué acción correspondería sin ejecutarla.
5. En **Canales**, elegí la modalidad prevista. Chat en vivo, SMS, WhatsApp, correo, Telegram y las tres agencias son preferencias de prueba sin conexión. Solo el portal del huésped admite aplicación.
6. **Guardar borrador** conserva la configuración completa sin cambiar el portal. **Aplicar al portal** requiere una versión guardada y confirmación adicional. Si cambia la versión, recargá antes de editar. Si cambió la configuración anterior del portal, revisá la opción para recuperar el modo y las reglas vigentes.

## Comportamiento del portal

- Apagado deja la atención a cargo del hotel. Sugerir permite revisar y editar las respuestas antes de enviarlas. Automático mantiene el circuito existente para publicar los textos de flujos, con el control de cinco minutos por conversación. Un flujo configurado para mantenimiento puede crear un ticket incluso en modo sugerencia.
- Si no hubo respuesta del flujo, la bandeja puede preparar una sugerencia usando preguntas aprobadas. Las coincidencias ambiguas requieren intervención de recepción. Las preguntas frecuentes se revisan manualmente aun en automático. El simulador permite ensayar con el canal apagado y no consulta precios ni disponibilidad.
- Cambiar o retirar una fuente quita del borrador las respuestas derivadas de ella. La versión aplicada sigue vigente hasta confirmar el reemplazo. El límite es de 24 fuentes, 20.000 caracteres por fuente, 100 preguntas y 150 KB de borrador en pantalla.
- No se contratan servicios, no se invoca generación de texto paga ni se programan tareas nuevas. Quedan pendientes el procesamiento generativo, la lectura automática de enlaces o archivos de oficina y PDF, las notificaciones externas al equipo y los conectores de mensajería externos.

## Implementación y pruebas

Las migraciones `20261219004411` y `20261219005009` agregan la tabla privada `hl_agent_studio`, su función de acceso y la correspondencia con la autorización actual de OlivIA Pro. La tabla tiene RLS sin acceso directo para usuarios. La función comprueba propiedad, suscripción, módulo y rol. Los cambios usan versión y control del estado del portal. La administración no expone documentos ni instrucciones en las sugerencias. Aplicar reutiliza el administrador de reglas anterior. No se modifican disparadores, suscripciones ni permisos comerciales.

Ejecutar `node --test scripts/test-agent-studio.mjs` y `npm run build`. Se probó en Chromium con respuestas sintéticas del servidor, en Base, con OlivIA Pro y con módulos combinados. Se verificaron edición, documentos, filtros de privacidad, generación, simulación, recuperación de borrador, cancelación de la confirmación y revisión de una sugerencia. En staging se comprobó aparte el guardado del mismo contenido por la función de base de datos con reversión transaccional, incluidos permisos y control de versión. La aplicación efectiva al portal, la entrega, los tickets reales y el uso de proveedores no se probaron en este lote. El editor anterior puede restaurarse sin eliminar información de las tablas privadas.
