# AGENTS.md — Reglas obligatorias de Habitación Llena

Antes de modificar el PMS, motor de reservas, integraciones, permisos, alta de hoteles, base de datos o módulos, leer íntegramente [el contrato multitenant](docs/pms-next/multitenant-product-contract.md). Es la referencia de arquitectura y producto para cualquier desarrollador o agente de IA. Si una solicitud contradice este contrato, señalar el conflicto y resolverlo explícitamente antes de modificar el sistema.

## Invariantes no negociables
- Un único producto, código compartido y base Supabase multitenant. Nunca crear versiones, componentes duplicados, condiciones por nombre/ID de hotel ni parches particulares para corregir un defecto general.
- El plan básico es idéntico para todas las propiedades con acceso vigente y permisos equivalentes: áreas, solapas, orden, controles, textos, diseños, lógica, estados y valores iniciales. Durazno es referencia funcional, no fuente de datos a copiar.
- Base = core_pms + finance + housekeeping. Los adicionales amplían la base, no la sustituyen ni degradan. Todos los hoteles con la misma combinación de módulos y permisos tienen las mismas capacidades.
- Las variaciones legítimas son datos, configuración editable, permisos de roles, estado operativo y módulos contratados. No sobrescribir configuraciones elegidas, reservas, tarifas, fotos o datos históricos ni reactivar elementos eliminados.
- Cada módulo debe poder activarse individualmente y combinarse con otros sin romper la base; dependencias explícitas, autorización en servidor, navegación y configuración coherentes, datos aislados por property_id y RLS. No activar servicios externos, enviar comunicaciones o abrir ventas reales como efecto de pruebas.
- Antes de publicar, ejecutar las pruebas del proyecto, revisar regresiones y verificar el circuito real del cambio, con Base, Base + módulo relevante y Full cuando corresponda. Declarar lo no probado; no confundir una prueba de menú con una prueba de integración. Si el navegador no permite probar, dejarlo pendiente de forma explícita.

## Referencias canónicas
- app/pms-next/core/publicLaunchMenu.mjs: áreas y solapas del básico; navegación adicional.
- app/pms-next/core/releaseProfile.mjs y autorización de Supabase: acceso comercial y módulos.
- app/pms-next/core/productDefaults.mjs y migraciones/funciones de alta: valores iniciales.
- scripts/test-public-launch-menu.mjs: regresiones de acceso y combinaciones.
- docs/pms-next/multitenant-product-contract.md: contrato completo y criterios de aceptación.

Actualizar contrato y pruebas cuando cambie deliberadamente una regla común del producto. No dejar excepciones temporales por hotel en producción. Informar cambios, pruebas, publicación y limitaciones al finalizar.

## Documentos y release obligatorios
Leer además [PLAN-BASICO.md](docs/PLAN-BASICO.md), [MODULOS-ADICIONALES.md](docs/MODULOS-ADICIONALES.md), [ESTADO-DEL-PROYECTO.md](docs/ESTADO-DEL-PROYECTO.md) y [ENTORNOS-Y-RELEASES.md](docs/ENTORNOS-Y-RELEASES.md). GitHub vigente es la fuente oficial. Mantener los documentos y staging actualizados. No modificar main ni producción con cambios funcionales sin QA en staging con DB separada y aprobación. Si staging no está aislado o disponible, bloquear publicación y pruebas con escrituras; documentar la limitación. Antes de comercializar, verificar correspondencia landing/plan/grants; no prometer módulos o envíos sin validación. Prioridad: cerrar Base y seguridad antes de desarrollar adicionales.

## Excepción temporal autorizada por Gabriel (12/12/2026)
Mientras Gabriel no tenga acceso a la preview de Vercel y hasta que indique expresamente que se retoma el procedimiento completo, se permite publicar directamente en producción cambios expresamente autorizados, después de revisión y pruebas automáticas, con rollback identificado y comprobación desde www.habitacionllena.com. No elimina la obligación de mantener staging sincronizado ni de preparar su DB aislada; no permite pruebas destructivas, escrituras de prueba en datos reales, habilitar módulos no validados, publicar cambios no autorizados, ni omitir controles de seguridad. Para migraciones o cambios sensibles, exigir validación aislada o detener el cambio y explicar el bloqueo. Restablecer el gate de staging cuando Gabriel lo indique. Esta excepción prevalece temporalmente sobre el requisito de preview previa de las secciones anteriores.

## Navegación pública compartida
Inicio, Precios, Impulso Hotelero y futuras páginas comerciales deben utilizar el mismo MarketingHeader y marketingNavigation.mjs (marca, orden de navegación, enlace al PMS, versión móvil y comportamiento flotante). No crear cabeceras por página ni cambiar estilos localmente. Los enlaces a secciones de Inicio deben funcionar desde cualquier página. Preservar el estado del cotizador.

La adaptación cromática contextual de la cabecera también es centralizada: las secciones declaran data-header-theme, MarketingHeader decide la paleta y controla fondo completo, tipografía, botón PMS y menú móvil. No usar overrides globales desde secciones (incluida OlivIA).

## Manual obligatorio de diseño y UX
Antes de crear o modificar cualquier interfaz del PMS (Base o adicionales), leer [Manual interno de diseño y UX](docs/pms-next/visual-ux-guidelines.md). Reutilizar la identidad azul marino/dorado, tokens, semántica de estados y patrones compartidos. Aplicar su checklist de aceptación junto con las reglas multitenant y de release; no declarar QA completo por una captura o un build. Las mejoras visuales no pueden cambiar permisos, tarifas, disponibilidad o estados operativos sin autorización y validación.

## Envíos al chat interno por asistentes
Para mensajes solicitados expresamente por Gabriel, seguir [el procedimiento de envío de ChatGPT](docs/pms-next/internal-assistant-chat.md). No consultar el historial de conversaciones ni suplantar usuarios; usar exclusivamente el rol emisor de escritura limitada. No ampliar integrantes ni privilegios para enviar mensajes.

## Línea única de desarrollo desde el 15/12/2026
Por decisión expresa de Gabriel, el nuevo Starter del PR 180 es la única base de evolución. No mantener ni reactivar la estructura anterior como producto paralelo. Tras integrar a main, todo cambio nuevo parte de main/staging sincronizados; QA primero en staging aislado y publicación del lote autorizado con evidencia. Retirar código antiguo únicamente tras verificar dependencias y reemplazos; no eliminar funciones compartidas vigentes. Mantener aislamiento multitenant, Base igual en todos los hoteles y adicionales independientes. La limpieza inicial de datos de prueba en producción está autorizada exclusivamente para este corte: reservas, historial relacionado, folios, cargos, pagos, movimientos y turnos/cierres de caja. Conservar hoteles, usuarios, membresías, permisos, habitaciones, tarifas, configuración, integraciones, suscripciones, archivos de identidad y dominio. No convierte futuros borrados masivos en una autorización permanente. Validar alcance y dependencias, comprobar recuperabilidad, probar rollback transaccional y dejar evidencia de los conteos antes/después; no desactivar RLS ni controles de integridad/contabilidad para forzar el borrado. No emitir facturas, enviar mensajes, reembolsar ni sincronizar externamente como efecto de limpieza. El respaldo de aplicación anterior sólo sirve para emergencia, no para desarrollo. La primera publicación está expresamente autorizada por Gabriel, sujeta a los gates técnicos y seguridad del runbook.
