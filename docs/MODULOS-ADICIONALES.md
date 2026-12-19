# MÓDULOS ADICIONALES — catálogo y criterios de aceptación
Actualizado 12/12/2026. No equivale a disponibilidad comercial. Un módulo debe estar autorizado, configurado y validado antes de ofrecer activación. Base nunca depende de un adicional.
## Catálogo comercial y técnico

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
La distribución vigente para staging está en docs/pms-next/plan-14-modulos.md. Base incluye mantenimiento, inventario y compras, grupos y eventos. Integraciones se incluye en Starter. Llaves y accesos queda en preparación. Cada producto incluye sus automatizaciones. Starter permite cambiar de propiedad y los informes consolidados requieren Inteligencia avanzada. Hay 8 adicionales, con motor independiente a ARS 49.900 mensuales. La distribución histórica anterior queda reemplazada para staging. Sin cambios en producción. QA funcional pendiente.

### Complementos de venta directa en staging
Web y Motor requieren Starter vigente y se contratan por separado. Con ambos activos, el buscador del sitio integra el calendario del motor. Las fichas muestran disponibilidad y planes para las fechas consultadas. En Contenido del buscador se configura el botón flotante y la visibilidad de las promociones. Rendimiento reúne las visitas y conversiones de los dos canales.

### Distribución · staging · 18/12/2026
El Channel Manager organiza canales, descubrimiento, cierres de ventas, inventario, moneda y configuración. Propietarios y gerentes con acceso al módulo pueden preparar la distribución y abrir una sesión de mapeo por canal. Las credenciales externas quedan en el servidor. El listado del proveedor determina los estados. Los límites y cierres solo se envían con confirmación, a categorías mapeadas y conexiones individuales verificadas. No confundir una desconexión con el cierre de ventas en la extranet.

Pendiente de validación con proveedor en entorno de prueba: permisos efectivos de la API, preparación de la propiedad, mapeo, moneda, reglas, recepción, cambios y cancelación de reservas, reintentos, disponibilidad compartida y desconexión. Sin certificación de ventas. La asignación de ingresos, las tarifas derivadas y la creación de anuncios desde el PMS siguen fuera de esta entrega.

Desde Descubrir, Booking.com, Expedia, Agoda y Despegar consultan el inventario del canal y guardan el mapeo sin activar ventas. Cada categoría admite un plan BAR y una ocupación por conexión en el asistente. El servidor reconstruye los vínculos locales y consulta de nuevo el canal al guardar. Airbnb requiere OAuth dentro del panel integrado. La autorización y los contratos siguen en cada extranet. La calculadora de conversión es local. Diagnóstico en Configuración.

Ante un guardado sin confirmación, el asistente consulta el canal de la propiedad sin repetir la escritura. Para recuperar un guardado exige una conexión individual inactiva con el mismo ID de alojamiento, moneda, planes, categorías, ocupaciones y ajustes. Un valor duplicado en otro campo no acredita una conexión previa. No se eliminan canales automáticamente.

En la preview con proveedor en staging, al guardar una conexión nueva de Booking.com en otra moneda se preparan planes de prueba independientes por categoría, moneda y ocupación. Se comprueba su cierre semanal, propiedad y moneda antes del mapeo. Sin conversión, publicación de precios ni activación. Se conservan los planes base y se reutilizan los planes de prueba en los reintentos.

### Booking CRS en staging

El servidor de pruebas admite simulaciones con origen Airbnb, Expedia y Agoda. El operador de QA debe reservar una referencia numérica de 6 a 16 dígitos en la tabla privada `hl_crs_trials`, con el vínculo del alojamiento, su identificador externo, la referencia completa (prefijo ABB, EXP o AGO seguido de un guion y el número) y vencimiento. En Booking CRS se carga el mismo número en Reservation ID, nombre Prueba, apellido Simulacion y nota HLQA- seguida del número. La propiedad debe conservar los canales inactivos y no compartidos. El servidor comprueba el origen, rechaza las revisiones vinculadas a canales reales y guarda el origen de prueba junto a la reserva. La carga manual conserva el alcance Offline.

Verificar el alta, la modificación, la cancelación y el retorno de cupos antes de vencer la autorización. Las simulaciones nunca acreditan una reserva originada en la extranet. Si falta la autorización de prueba, la revisión queda pendiente sin confirmar. El proceso respeta el alcance de la propiedad y confirma al proveedor sólo después de persistir el evento. Mantener las credenciales en el servidor.

La sincronización usa un planificador común que selecciona los alojamientos preparados, con Starter y Channel Manager habilitados, sin canales de venta activos. Si existen conexiones, cada una debe pertenecer solo al alojamiento y estar explícitamente inactiva. Los planes de prueba de otra moneda deben figurar en el mapeo del hotel y tener cierre de ventas semanal. Los planes derivados que genera el canal deben heredar precio y cierre de su plan de origen en la misma habitación. Se comprueba que los planes de prueba y sus derivados estén cerrados y sin precio los 500 días. Se excluyen de las escrituras de tarifas del PMS. El servidor recibe revisiones Offline para una habitación con adultos, precio uniforme y pago pendiente sin adicionales. Cada revisión se registra antes de confirmar la recepción. Si falla, queda pendiente y se sigue con las otras reservas.

Para las categorías vinculadas se compara el calendario comercial del PMS de 500 días contra el inventario de Channex en la misma moneda. Se envían diferencias de precios con cierre de ventas obligatorio. Solo después de verificar el cierre se envían cupos. Un control posterior comprueba el resultado. Las reservas ya tomadas conservan su importe.

En staging, desplegar hl-channel-sync-staging con sus cuatro archivos y mantener el secreto del proveedor en Vault. Programar private.hl_channel_dispatch con la URL de la función cada minuto, una sola vez para la base aislada. Retirar la tarea individual previa. Las migraciones no programan trabajos. Se valida un ticket de un solo uso por ejecución. Si falta la credencial del proceso, un gerente o titular con Distribución abierta en la rama staging dispone de respaldo automático mediante Vercel. Configuración muestra el último control y permite recuperar reservas pendientes. Para validar Booking.com sin vender se consultan el inventario y la moneda, se guarda la conexión inactiva y se verifica el mapeo con check_readiness. La recepción de reservas Offline en Booking CRS y la validación del mapeo son pruebas separadas. Ninguna acredita recepción de reservas reales de una OTA.

### Distribución automática en staging

Cada vínculo se evalúa por suscripción vigente, permisos, estado de prueba y propiedad externa exclusiva. Las bajas del módulo y las pausas detienen la selección. La cola agrupa cambios del calendario, habitaciones, bloqueos, grupos, reservas, configuración y mapeos por propiedad. El proceso retoma diferencias pendientes y verifica el resultado antes de dar por confirmado cada envío. Ante un error temporal aplica esperas crecientes. La conciliación periódica permite recuperar cambios hechos fuera del PMS. Una fecha sin tarifa queda con cierre y cupo cero.

El receptor consulta las revisiones pendientes de Channex en orden de ingreso y separa las reservas por alojamiento, canal e identificador. Una revisión de canal requiere un vínculo inactivo y propio, un origen autorizado y un plan asociado. Se conserva la identidad de la reserva al modificar o cancelar. El proceso confirma cada revisión después de la escritura transaccional. Una revisión sin mapeo, con conflicto de pago o sin capacidad queda pendiente para revisión. No se procesan cobros ni tarjetas. El circuito de Booking CRS sigue separado. Ver [operación y certificación](pms-next/channex-staging.md).

## Distribución · catálogo en staging · 18/12/2026

Trip.com (CTrip), Hostelworld, WebBeds, Hopper Hotels, Traveloka, Hipcamp y Google Hotel Search usan la configuración integrada de Channex. En Distribución → Descubrir canales, cada ficha muestra los requisitos. Abrir configuración solicita una sesión temporal para el alojamiento y el canal elegidos. El alta, la autorización y la publicación son pasos separados. Para Google se debe comprobar la cuenta de Hotel Center y el destino del enlace de reserva.

El catálogo inicial incluye estos siete canales. Se conservan las listas de acceso existentes por propiedad. El importador de pruebas solo acepta referencias online registradas con vencimiento, sin vínculo a un canal real, con identidad y nota de simulación, en un alojamiento de staging con canales inactivos. La autorización de pruebas no se crea al instalar el módulo. Cada OTA debe validarse por separado antes del uso comercial.

## Despegar · conexión directa en preparación

En staging, Distribución → Descubrir → Despegar permite ensayar en memoria el ciclo de una reserva con inventario autorizado del PMS. Los códigos de habitación y plan de la simulación duran una prueba. El cierre y las tarifas se preparan solo para validación local. La prueba no guarda asignaciones ni confirma entregas al proveedor.

La consulta externa se limita al entorno de desarrollo, con autorización por alojamiento y sesión de titular o gerente. La pantalla distingue la simulación de las respuestas de Despegar. Se requiere la habilitación de desarrollo de Despegar y su certificación antes del uso comercial. La ficha directa queda excluida del asistente y de las sesiones de Channex.

## Tarifas inteligentes · staging · 18/12/2026

El módulo revenue agrega el [administrador de tarifas](pms-next/tarifas-inteligentes.md) en Informes. Requiere autorización comercial y permiso del usuario. El hotel decide qué propuestas acepta. Incluye límites por categoría, reglas de ocupación y anticipación, señales de ritmo y fechas especiales, referencias de mercado manuales, simulación de ingresos, historial y reversión. El calendario y la edición habitual del plan Base se mantienen. No contrata proveedores ni exige activar PriceLabs, OlivIA o distribución.

## Inteligencia avanzada · staging · 18/12/2026

La entrada del módulo `intelligence` abre [Análisis detallado](pms-next/inteligencia-avanzada.md). Incluye comparación entre períodos, seis desgloses, tabla, CSV y objetivo temporal. Mantiene los accesos a las vistas anteriores. La consulta usa datos existentes del hotel y separa monedas. Se conservan el acceso por módulo y los permisos de usuario. Sin migraciones, tareas, dependencias externas ni cambios de plan.

## CRM Marketing · staging · 18/12/2026

El módulo `guest_crm` incorpora [campañas, plantillas y segmentos](pms-next/crm-marketing.md) en Informes → Ventas y crecimiento. La preparación de campañas queda disponible por hotel y permiso, con vista previa y revisión del alcance. Las campañas únicas y por evento se guardan como borradores. No se incluye el envío de mensajes ni la activación de automatizaciones.

## OlivIA Pro · atención al huésped · 18/12/2026 · staging

En Huéspedes → Canales de mensajería, el [editor de OlivIA Pro](pms-next/olivia-pro.md) permite preparar el agente, los flujos del portal, preguntas frecuentes y preferencias por canal. El simulador trabaja con reglas locales y material aprobado. Guardar el borrador y aplicar al portal son operaciones separadas. El acceso requiere `ai` y Starter, independientemente de CRM Marketing. Los canales externos quedan sin conectar. El plan Base conserva Conversaciones.

## Motor de reservas · enlaces personalizados · 18/12/2026 · staging

El adicional booking_engine incluye el [generador de enlaces](pms-next/enlaces-motor.md) para fechas, ocupación, categoría, tarifa base, plan y código. Se accede desde el Motor y desde los planes autorizados. No exige Sitio web propio. La consulta pública mantiene la validación vigente y las alternativas disponibles del hotel. La vista previa y la copia no publican ni habilitan ventas.
