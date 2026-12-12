# Contrato de producto multitenant — Habitación Llena

## 1. Alcance y fuente de verdad
Regla obligatoria para el PMS, motor público, configuración, dashboard, planificación, integraciones, servicios de backend y módulos actuales o futuros. Un solo repositorio, una aplicación y una base Supabase compartida con separación estricta de datos por propiedad. No hay un sistema para Durazno y otro para Reyna o Aurora. Durazno es referencia de experiencia y funcionamiento del básico; no se copian sus datos, credenciales ni elecciones comerciales.

Las correcciones generales se hacen una vez en los componentes, servicios, reglas y migraciones compartidos. No usar nombres, IDs, emails, slugs ni otros identificadores de un hotel como condición para cambiar la experiencia general. Una migración de datos específica sólo es aceptable cuando corrige un problema de datos conocido, tiene un alcance explícito y no se transforma en una variante de código ni cambia configuraciones legítimas.

## 2. Plan básico invariable
Base incluye core_pms, finance y housekeeping. Con acceso vigente y mismo rol/permisos, cualquier hotel existente o nuevo ve las mismas áreas, solapas, orden, botones, textos, descripciones, diseño, validaciones, diálogos, estados vacíos y comportamiento. Incluye Dashboard, Planning, Reservas, Presupuestos, Reservas directas, Huéspedes, Caja diaria, Finanzas, Housekeeping, Tarifas y disponibilidad, Informes, Informes de recepción, Actividad, Equipo, Configuración, Puesta en marcha, Centro de ayuda, Ayuda y soporte y Mi suscripción. Configuración: Propiedad, Habitaciones, Preferencias, Impuestos, Políticas, Correos automáticos, Roles y permisos. Las listas y etiquetas efectivas se mantienen en publicLaunchMenu.mjs. Las condiciones del plan y las capacidades autorizadas se resuelven por releaseProfile.mjs y el servidor; no por identidad del hotel.

Los estados de datos (sin habitaciones, sin reservas, motor pausado, etc.) deben explicarse mediante el mismo componente y las mismas reglas para todos, no mediante versiones diferentes. Las restricciones de suscripción y de roles son legítimas, pero nunca se debe dejar una interfaz engañosa ni permitir saltarse la autorización por URL/API.

## 3. Valores iniciales y propiedad de los datos
Los defaults comunes se mantienen en productDefaults.mjs y en la inicialización de Supabase; si se cambia uno, verificar paridad UI/DB y todos los mecanismos de alta. Los tres presets de cancelación (Flexible, Cancelación libre, No Reembolsable), cuatro tareas de limpieza y 16 cuentas contables iniciales se crean mediante los mecanismos comunes existentes. Flexible es la política inicialmente predeterminada. El hotel puede personalizar, activar/desactivar o eliminar políticas, y elegir quedarse sin predeterminada con el aviso correspondiente. No recrear automáticamente las eliminadas ni sobrescribir las personalizadas. El motor público usa sólo políticas activas y visibles y reconfirma disponibilidad. Los valores concretos deben leerse de las plantillas vigentes, no de registros de otro hotel.

Preservar los horarios, moneda, impuestos, precios, categorías, inventario, branding, fotos, reglas comerciales, textos propios, reservas históricas, huéspedes y demás información de cada hotel. Aplicar cambios de plantilla a instalaciones existentes sólo mediante migración segura que distinga defecto de dato personalizado. No copiar Durazno sobre otro hotel. Usar property_id obtenido del contexto autorizado y RLS, controles de servidor y claves adecuadas en cachés, cargas y operaciones en tiempo real. No confiar sólo en ocultar botones.

## 4. Arquitectura de módulos adicionales
Cada adicional usa la misma implementación para todos los clientes habilitados y se ensambla sobre la base. El básico debe operar sin adicionales; cada adicional debe funcionar con la base y en cualquier combinación compatible de uno, dos, tres, cuatro o todos. Declarar dependencias técnicas reales y su resolución explícita; nunca activar silenciosamente un módulo pago ni presentar un flujo a medias. Cuando un adicional exige configuración (credenciales, mapeos, etc.), mostrar un estado claro de puesta en marcha y errores recuperables.

La activación agrega sólo capacidades autorizadas: navegación, accesos, configuración, acciones, indicadores y datos relevantes en las pantallas existentes. Mantener la estructura y lógica comunes del básico, ampliar con extensiones compartidas y no duplicar workspaces o modelos de datos. Desactivar un adicional no borra historial ni datos de la base, ni deja enlaces huérfanos, acciones inutilizables o llamadas automáticas no autorizadas. Los módulos nunca deben mezclar propiedades ni degradar el funcionamiento de otros módulos.

Ejemplo Channel Manager (criterio de aceptación, no afirmación de implementación terminada): habilitar el módulo para una propiedad agrega acceso y configuración para conectar canales/OTAs y mapear habitaciones/tarifas de esa propiedad. Al configurar y autorizar la conexión, las reservas entrantes deben reflejarse en el mismo Planning, lista de reservas y dashboard; cambios de disponibilidad, tarifas, modificaciones y cancelaciones se sincronizan conforme al contrato de integración. Verificar duplicados, idempotencia, restricciones, errores, reintentos, desconexión y seguridad. Un canal no puede generar reservas en otra propiedad ni duplicar inventario. Un hotel sin el módulo conserva intacto su PMS y motor directo. Probar en sandbox o transacciones reversibles; no conectar cuentas ni abrir ventas sin autorización.

## 5. QA y criterio de publicación
- Leer AGENTS.md y este contrato antes de editar; inspeccionar estado vigente del repositorio y migraciones.
- Revisar la funcionalidad afectada en Base sin adicionales, Base + cada módulo afectado, combinaciones relevantes y Full. Para funciones centrales comprobar que todos conservan el mismo conjunto y orden de pestañas básicas, y que los adicionales sólo amplían lo autorizado.
- Ejecutar pruebas existentes y agregar pruebas de regresión para el cambio. El test de navegación cubre actualmente 4096 combinaciones de 12 adicionales; esto prueba permisos y alcance de UI, no prueba todas las integraciones reales.
- Para módulos validar de extremo a extremo (activación, configuración, operación, errores, desactivación y coexistencia con otros), incluidos accesos por URL/API y aislamiento entre propiedades. Probar dos cuentas nuevas y propiedades existentes cuando cambie el alta. Validar que no se pisan configuraciones propias.
- Verificar visualmente con Opera cuando esté disponible, utilizando sesiones autorizadas, mismo rol y datos de prueba comparables. Usar herramientas de interacción autorizadas cuando Opera sólo permita lectura. Revisar diseño, textos, botones, modales, navegación y responsive. No simular una prueba inexistente.
- Evitar datos falsos en producción y efectos reales durante QA: usar ambientes de prueba o transacciones reversibles. No exponer datos personales, secretos ni credenciales. Verificar compilación y versión realmente publicada, si se solicitó publicación.
- Informar diferencias detectadas, archivos y migraciones modificados, pruebas realizadas y resultados, limitaciones, pendientes y estado real de despliegue. No afirmar auditoría completa si quedan pantallas o integraciones sin probar.

## 6. Referencias de implementación
- app/pms-next/core/publicLaunchMenu.mjs: menú y solapas base/adicionales.
- app/pms-next/core/navigation.js: reglas de acceso por rol y módulo.
- app/pms-next/core/releaseProfile.mjs: perfil comercial, acceso vigente y módulos.
- app/pms-next/core/productDefaults.mjs: valores iniciales de UI.
- supabase/migrations/20261212044000_multitenant_product_defaults.sql: alta de propiedades y normalización de defaults.
- scripts/test-public-launch-menu.mjs: regresiones de menú, permisos y presets.
- docs/pms-next/pricing-contract.md: contrato de precios finales e IVA.

## 7. Punto de continuidad (12/12/2026)
La revisión anterior normalizó las políticas iniciales, agregó el calendario de tarifas reales y rango al motor público, recuperó la venta online por habitación y la vista previa privada del motor pausado. Se separó la navegación de adicionales, se normalizaron Roles y permisos, el plazo inicial de reservas (365 días, preservando valores existentes), el alta de propiedades y el catálogo Base. Durazno y Reyna tienen el básico; Aurora mantiene adicionales habilitados. Se comprobaron las plantillas y el alta de dos propiedades de prueba con aislamiento y rollback. La revisión de las 19 áreas fue a nivel de componentes y acceso; queda pendiente la comparación visual e interactiva exhaustiva de los tres hoteles, especialmente Reyna (sesión no disponible) y Opera (timeout). No dar por verificada la totalidad de los circuitos de módulos. La versión funcional publicada previamente corresponde al commit 29f101d1c3b66fdf2597c9ba4a85daf7497a3e45.

## 8. Entornos y alcance comercial
Aplicar docs/ENTORNOS-Y-RELEASES.md y docs/PMS_RELEASE_RUNBOOK.md. Mantener docs/PLAN-BASICO.md, docs/MODULOS-ADICIONALES.md y docs/ESTADO-DEL-PROYECTO.md al día. Staging debe usar una base de pruebas aislada; nunca publicar cambios funcionales sin QA y aprobación. La landing debe corresponder al inventario y distinguir módulos previstos de operativos. No considerar Base 100% ni módulos listos por pruebas de menú.

## Excepción temporal autorizada por Gabriel (12/12/2026)
Mientras Gabriel no tenga acceso a la preview de Vercel y hasta que indique expresamente que se retoma el procedimiento completo, se permite publicar directamente en producción cambios expresamente autorizados, después de revisión y pruebas automáticas, con rollback identificado y comprobación desde www.habitacionllena.com. No elimina la obligación de mantener staging sincronizado ni de preparar su DB aislada; no permite pruebas destructivas, escrituras de prueba en datos reales, habilitar módulos no validados, publicar cambios no autorizados, ni omitir controles de seguridad. Para migraciones o cambios sensibles, exigir validación aislada o detener el cambio y explicar el bloqueo. Restablecer el gate de staging cuando Gabriel lo indique. Esta excepción prevalece temporalmente sobre el requisito de preview previa de las secciones anteriores.

## Aviso de puesta en marcha
Una sola definición de checklist y lectura de datos guardados, compartida entre puesta en marcha y aviso de sesión. Se muestra a roles de gestión autorizados cuando falta algún requisito (incluido calendario comercial), una vez por inicio de sesión y propiedad; no fuerza navegación ni bloquea el acceso. Cerrar no altera el progreso. Nunca mostrar a roles sin permiso ni mezclar propiedades.

## Orden visual compartido de habitaciones
Planning, Calendario de tarifas y Tarifas base reutilizan roomOrder y una preferencia visual por propiedad en el navegador. Categoría hotelera es la predeterminada; piso y número son alternativas. La selección no cambia inventario, tarifas, permisos ni datos comerciales. El calendario tarifario abre un período móvil de 30 días, con unas 15 columnas visibles al 100% y desplazamiento horizontal para el resto. El selector de orden en las dos pestañas de tarifas se integra al encabezado de habitaciones; importes abreviados muestran el valor exacto en accesibilidad y tooltip.

## Identidad visual y experiencia de usuario
[Manual interno de diseño y UX](visual-ux-guidelines.md) es norma transversal para las 19 áreas Base y todos los adicionales. Mantener una única identidad y componentes comunes; priorizar claridad, densidad legible, interacción directa segura, accesibilidad y coherencia. Las diferencias por propiedad no justifican estilos ni flujos específicos. Aplicar su checklist antes de cada publicación.
