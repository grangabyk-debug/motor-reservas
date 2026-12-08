# Habitación Llena 1.0 — control de salida comercial

Estado: candidato de lanzamiento, NO autorizado para producción. No usar hoteles reales para pruebas.

## Ramas y entorno
- main: publicación estable. No mezclar automáticamente con desarrollo.
- pms-rebuild-zero: desarrollo integral existente, preservado.
- release/1.0: candidato comercial. Revisar diferencias con main y reconciliar ambos historiales.
- backup/pre-commercial-2026-12-07 y backup/production-2026-12-07: puntos de recuperación.
- staging existente: revisar y reconciliar antes de usarlo. No sobrescribir.
- No cambiar dominios de producción hasta autorización expresa y pruebas completas.
- Configurar un proyecto de Supabase de pruebas independiente (o local), con usuarios ficticios y sin datos/credenciales de producción. Confirmar costo antes de contratar servicios. Separar todas las claves de Supabase y proveedores, no solo URL. Definir HL_TEST_SUPABASE_HOST únicamente con el host de pruebas comprobado. Las variables requeridas deben estar en el entorno del proceso antes de npm run build. No copiar secretos al repositorio.
- No permitir envíos reales de WhatsApp, emails de clientes, pagos, ARCA, Channex ni IA de pago durante QA.
- El guard de compilación impide producción desde una rama distinta de main y previews apuntados al host real. No sustituye separar variables ni protege despliegues antiguos.

## Producto inicial
- ARS 59.900 mensuales (hipótesis comercial), hasta 15 habitaciones, prueba 14 días.
- PMS core, caja/finanzas operativas y housekeeping.
- Sin módulos avanzados de distribución, IA, web/motor, fiscal, CRM o automatizaciones como oferta inicial.
- Mantener módulos anteriores en el repositorio. El control de navegación no reemplaza autorización en servidor.
- No publicar como disponible facturación electrónica, cobros online, contratación automática o integración que no fue validada.

## Validación reproducible
`npm run test:release` y `npm run check:release-environment`.
`npm run build` ejecuta los guards existentes y los nuevos. Requiere entorno aislado configurado.
Se comprobó lógica de permisos con casos simulados y las reglas de entorno con Node.js; falta build completo y QA real.

## Base de datos
Revisar docs/release/phase1-db-review.sql en base aislada; es borrador con rollback deliberado, no una migración aplicada. La función actual de módulos habilita todos en trial y ciertas políticas pueden no consultar el módulo. Auditar todas las rutas, RPC y RLS que afecten datos y módulos. Verificar límites de habitaciones también en servidor, acceso entre propiedades, acciones fiscales y pagos, cancelación/vencimiento y acceso de recuperación/soporte. No aplicar cambios a producción hasta tener pruebas y rollback.

## Matriz de aceptación pendiente (ningún caso operativo marcado como aprobado)
| Circuito | Prueba | Resultado requerido |
|---|---|---|
| Alta | Hotel A y hotel B ficticios, invitación y primer acceso | Cada usuario ve exclusivamente su hotel |
| Configuración | Crear categorías, habitaciones 1–15, intentar habitación 16 | Límite de plan verificado en servidor |
| Roles | Propietario, recepción y limpieza | Menú y RPC autorizados, accesos negativos rechazados |
| Reservas | Directa, duplicación, cambio, extensión, cancelación, no show | Sin dobles reservas ni pérdida de historial |
| Estadía | Check-in, check-out, saldo pendiente | Reglas operativas y folio coherentes |
| Caja | Cobro dividido, egreso, reintegro, apertura/cierre | Totales y auditoría exactos |
| Housekeeping | Salida, habitación sucia, limpieza y lista diaria | Estados sincronizados |
| Informes | Ocupación, ingresos, ADR/RevPAR si corresponden | Conciliación contra datos ficticios |
| Suscripción | Prueba, activo, vencido, grace, cancelado | Acceso inicial únicamente; no módulos futuros |
| Seguridad | URL directa, RPC, REST, permisos cruzados | Denegación real del backend, no solo menú |
| Soporte | Nueva consulta, respuesta, feedback | Persistencia y visibilidad correctas; sin IA en base |
| Responsive | Escritorio, notebook, móvil, tema oscuro | Sin scroll innecesario, overlays ni texto cortado |
| Publicación | Versión candidata, actualización voluntaria, rollback | Sin cambio de dominio hasta decisión del titular |
| Comercial | Landing, precio, condiciones, alta y medio de pago | Oferta realista; ningún cobro de prueba real |
| Recuperación | Copia de seguridad y restauración en pruebas | Procedimiento comprobado, sin pérdida de datos |

No declarar lista para comercializar hasta aprobar esta matriz, construir y probar el candidato aislado, reconciliar cambios con main y obtener aprobación de publicación.

## Evidencia de verificación — 7 de diciembre de 2026

Candidato probado: `b4e18155478bc0f306ca327a1bcf91a655f5a1de`.
[GitHub Actions: ejecución 47748029298](https://github.com/grangabyk-debug/motor-reservas/actions/runs/47748029298): exitosa.
- 21/21 pruebas Node (permisos, configuración, redirecciones seguras y publicación).
- Compilación completa de Next.js exitosa y controles de arquitectura existentes aprobados.
- PostgreSQL descartable: pruebas de ciclo de suscripción, aislamiento simulado, 15 habitaciones, límite inferior, reactivación, traslado, compatibilidad y permisos de nueve RPC. Las tablas y firmas de RPC del fixture son reducidas, no equivalen a una réplica íntegra del PMS.
- Portadas cerrada y comercial renderizadas por Next.js local: flag, precio y contacto configurado verificados en HTML; no es revisión visual con navegador.
- Se reparó el acceso a /pms-admin a través de la puerta pública. Su RPC exige pertenencia a platform_admins. Se limitó el destino de login y recuperación a rutas internas autorizadas.
- La portada comercial requiere HL_PUBLIC_LAUNCH_ENABLED=1 y HL_SALES_EMAIL válido. No activar en producción hasta aprobación. El email utilizado en CI es ficticio y no se envían mensajes.
- La auditoría de producción fue de solo lectura. Encontró advertencias de SECURITY DEFINER ejecutables por roles anon y authenticated; no prueban por sí mismas explotación. Se preparó docs/release/phase1-capacity-rpc-review.sql con rollback deliberado. Las restricciones no fueron aplicadas a producción.
- Existe un historial divergente con main; hay 41 commits de main que no son ancestros de la rama de desarrollo original. Reconciliar, particularmente notificaciones, Planning, soporte y cambios de esquema, sin sobrescribir las funciones nuevas. No fusionar automáticamente.
- Supabase exige confirmación de coste para crear una rama de pruebas. No se creó ni contrató ninguna. El flujo CI utiliza un PostgreSQL efímero sin secretos reales; falta probar el esquema completo con autenticación, reservas, caja, housekeeping y permisos de extremo a extremo.
- No se habilitó la venta. Producción conserva el build 0243a1256cf71315a1f30af52006c25425b27856.

## Validación directa — 7 de diciembre de 2026
El titular confirmó que ambos hoteles y sus datos actuales son de prueba y autorizó simplificar QA utilizando la base existente. No se contrató otra base. Se aplicó la migración 20261207043420 para resolver restricciones antiguas de plan/estado, módulos Base, límite de habitaciones y permisos de nueve RPC. Se ejecutaron y revirtieron transacciones de QA contra funciones reales: alta de reserva de dos noches y folio, bloqueo por solapamiento, check-in, bloqueo de checkout con saldo, registro interno de pago, checkout y habitación sucia. Se verificó aislamiento de recepción entre propiedades (7 tablas y RPC de suscripción), ausencia de acceso de administrador y rechazo de alta de habitación por límite del plan. Los datos quedaron en 2 hoteles, 41 habitaciones, 187 reservas, 4 membresías y 0 suscripciones, sin reservas temporales. No se publicó el frontend comercial. Pendientes: flujo completo de caja, restantes operaciones de reservas, interfaz/responsive, validación integral de API y permisos, reconciliación main y separación de datos antes de incorporar clientes reales.

## Caja diaria — validación directa del 7 de diciembre de 2026
- Migración aplicada 20261207044139_hl_cash_session_integrity: índice único parcial por hotel para turno abierto y FK compuesta movimiento/turno/propiedad. Probadas ambas restricciones con rollback y verificadas instaladas.
- Simulación SQL bajo rol authenticated: apertura ARS 10.000 y USD 100, ingresos en efectivo ARS 2.500 y USD 35, egresos ARS 700 y USD 15, transferencia ARS 8.000 excluida de efectivo. Esperado ARS 11.800 y USD 120, contado ARS 11.700 y USD 120; diferencias -100 y 0. Cierre guardado y segundo cierre condicionado a status open no modifica fila. Rollback final. Se conservaron 5 turnos, 34 movimientos, 187 reservas y 0 movimientos temporales.
- Candidato comercial: cambios de interfaz impiden cierre si ledger incompleto/error y exigen que el turno siga abierto al guardar. CI de cambios de interfaz: https://github.com/grangabyk-debug/motor-reservas/actions/runs/47751128233. Sin publicación comercial. La simulación SQL no valida todos los cálculos de frontend, concurrencia de cobros/cierre, reportes ni interacción visual; pendientes.

## Reconciliación selectiva (7 de diciembre de 2026)
- Base release: df9083199862871ad9decbeb8739d5086fb78d2e; origen main: 0243a1256cf71315a1f30af52006c25425b27856. Sin merge de main.
- Recuperadas mejoras de lectura paginada y persistente, alertas de nuevas reservas, campana y recordatorios locales, diseño adaptable y navegación al listado de reservas. Conservados permisos comerciales, control de IA, estado de habitaciones grupales y referencias de cobros en caja. Ajuste del panel de Planning conserva estilos sticky y scroll de desarrollo. Soporte: solo capa visual, sin habilitar canales ni IA.
- Añadidas cinco pruebas de regresión para helpers de notificaciones; resultados del candidato pendientes de CI. Falta revisión visual autenticada y validación operativa de permisos, audio, persistencia y concurrencia. No se aplicaron migraciones ni se habilitaron ventas.
- Migraciones divergentes de main y demás cambios con conflicto siguen pendientes de revisión; no importar ni ejecutar automáticamente.

## Preview interno solicitado por el titular
El titular solicita acceso con su cuenta de hotel para QA manual. Solo release/1.0 en Vercel Preview protegido, con bandera exclusiva de rama, ventas cerradas, credenciales privilegiadas y de proveedores sustituidas por marcadores no funcionales. Se limita navegación a módulos Base, sin ampliar permisos del servidor; rutas API, administrador, motor público y recuperación de contraseña bloqueadas. No equivale a un entorno aislado: los cambios manuales afectan los dos hoteles de prueba compartidos. No ejecutar pruebas destructivas. El guard normal de producción y otros previews permanece. Quitar esta excepción y separar bases antes de clientes reales. CI y publicación deben verificarse en el commit resultante; no publicar main.

## Cierre actualizado — 7 de diciembre de 2026

Decisiones del titular: no contratar servicios adicionales; postergar protección administrativa de GitHub, invitaciones por email y demostración comercial. No enviar correos de prueba ni preparar la demostración en esta fase. Mantener ventas cerradas mientras se verifica la versión candidata.

| Área | Evidencia disponible | Pendiente antes de venta |
|---|---|---|
| Aislamiento | CI con PostgreSQL efímero, 157 tablas, 599 relaciones, 416 políticas, 289 checks y 187 reservas sintéticas | Supabase Auth/API y esquema operativo completo en entorno aislado; no usar preview antiguo compartido con clientes reales |
| Reservas, caja y housekeeping | SQL con funciones y triggers reales seleccionados; acciones y controles cruzados | Ciclo de usuario completo en navegador, concurrencia y operaciones todavía no cubiertas |
| Suscripción | Alta, prueba 14 días, plan Base, vencimiento, reactivación y renovación comprobados en SQL | Verificar capa HTTP y demás RPC privilegiadas; revisar y aplicar migraciones de seguridad solo con plan de recuperación |
| Suspensión | 24 tablas, extensión de reserva y ocho RPC adicionales; mantenimiento probado | Revisión de demás vías de acceso, incluidas integraciones; cambios SQL aún no aplicados |
| Panel privado | Verificación de sesión y RPC de autorización antes de montar UI; CI aprobado | Verificar sesión real de administrador tras publicación; no crear clientes ni enviar correos durante esta prueba |
| Reconciliación | Rama release/1.0 diverge de main, no fusionar masivamente | Integrar selectivamente y volver a probar el candidato completo |
| Comercial | Landing cerrada por defecto, 59.900 ARS / hasta 15 habitaciones | Activación expresa tras cierre de bloqueantes |
| Recuperación | Restauración probada sobre fixture sintético | Copia y restauración integral de base real; procedimiento de reversión de migraciones |
| Invitaciones y demostración | Postergadas expresamente | Fuera de esta fase |

Evidencias: [base y autorización](https://github.com/grangabyk-debug/motor-reservas/actions/runs/47909302196), [operación](https://github.com/grangabyk-debug/motor-reservas/actions/runs/47910212422), [ciclo comercial](https://github.com/grangabyk-debug/motor-reservas/actions/runs/47912189095), [suspensión y mantenimiento](https://github.com/grangabyk-debug/motor-reservas/actions/runs/47914028925), [panel privado](https://github.com/grangabyk-debug/motor-reservas/actions/runs/47914341537).

Hotfix independiente: commit 6dbbee2b913b15cd2868f182cfed81b35845b25f basado directamente en 0243a1256cf71315a1f30af52006c25425b27856, siete archivos y ninguna migración. [CI hotfix](https://github.com/grangabyk-debug/motor-reservas/actions/runs/47915128138) aprobado. Se actualizó main mediante avance rápido exclusivamente a este hotfix. Despliegue Vercel dpl_6Avpx3VRGz3DmpBcrYuy8vfx8N4C en compilación al registrar; no equivale a publicar release/1.0. Versión anterior conservada como recuperación. No contratar servicios ni activar venta.

### Publicación controlada del hotfix administrativo
Despliegue dpl_6Avpx3VRGz3DmpBcrYuy8vfx8N4C READY y promovido explícitamente; habitacionllena.com y www.habitacionllena.com resuelven al commit 6dbbee2b913b15cd2868f182cfed81b35845b25f. Comprobados HTTP 200 en /pms-admin, /pms-admin/nuevo y /pms-next; HTML de administración muestra verificación de acceso y no monta botón ni formulario antes de autorización. Opera navegó a /pms-admin, pero la lectura de pantalla autenticada agotó el tiempo: falta verificar sesión y datos en navegador. Supabase: un administrador registrado; seis RPC administrativas sin EXECUTE anon; controles de autorización revisados. Sin errores/fatales en los registros disponibles del despliegue en los últimos 15 minutos. Restaurada configuración de omisión de builds automáticos (exit 0 y autoAssignCustomDomains=false solicitados). No se aplicaron SQL ni se modificaron datos, no se activó la venta, no se enviaron correos. La versión candidata comercial sigue separada.

### QA de operación diaria — 7 de diciembre de 2026
- Opera con sesión autenticada: lectura de superadministrador (dos hoteles, 41 habitaciones, control de cuenta y soporte), Reservas (listado/búsqueda/filtros), Planning, Finanzas, Housekeeping e Informes. La extensión permite navegar y leer, no pulsar botones ni completar formularios. No equivale a una prueba E2E de navegador; no se enviaron correos ni se activaron integraciones.
- Hotel Demo Aurora: verificación previa de ausencia de conexiones de canal, pagos, automatizaciones activas y accesos remotos. Se ejecutaron transacciones con rol authenticated y rollback deliberado: alta y búsqueda, folio, rechazo de solapamiento, extensión de dos a tres noches (242000 a 363000 ARS, IVA incluido), check-in, rechazo de checkout con saldo, pago dividido efectivo/transferencia, registro de caja de 181500 ARS, checkout, estado sucia/limpia, cierre de caja y rechazo de cierre repetido, cancelación y bloqueo. Segunda transacción: cambio de habitación manteniendo precio, no-show/restauración con historial, reserva de dos habitaciones por 484000 ARS, check-in parcial y completo. Se detectó falta de tarifas de calendario en el demo para el rango inicial; se utilizaron tarifas temporales revertidas, sin cambiar configuración permanente.
- Defecto de duplicación reproducido en backend actual: original 242000 ARS, copia 200000 ARS con opción sin extras. Candidato SQL en docs/release/qa-clone-tax-review.sql: separa neto de IVA y calcula únicamente cargos copiados; pasa explícitamente base neta y subtotal al RPC real de alta. CI [47917995288](https://github.com/grangabyk-debug/motor-reservas/actions/runs/47917995288): compilación y pruebas de copia sin/con extras, repricing, no copiar pagos aprobadas en PostgreSQL descartable. No aplicado al backend publicado; queda pendiente preparar y aplicar migración controlada y repetir pruebas reales después. No se activó venta.
- Conteos finales verificados: 2 hoteles, 41 habitaciones, 187 reservas, 5 turnos y 34 movimientos; cero reservas QA residuales, sin pagos ni bloqueos temporales. Los folios y demás escrituras de las transacciones quedaron revertidos. Secuencias PostgreSQL pueden haber avanzado por su comportamiento no transaccional; no implica datos residuales.
- Pendiente: interacción completa por navegador, pruebas de UI/REST y concurrencia, conciliación de informes, flujos restantes y entorno web independiente. Invitaciones y demostración continúan postergadas.

### QA adicional y publicación de corrección fiscal — 7 de diciembre de 2026
- Ocupación: detectadas 16 noches de detalle con fecha efectiva de salida anterior al fin previsto en los datos ficticios de Durazno. Candidato occupancySegments.mjs corrige habitaciones y huéspedes por tramo, evita reintroducir habitaciones liberadas o transitorias mediante fallback legacy. Cuatro pruebas de regresión y build aprobados. No publicado todavía.
- Concurrencia: CI con dos sesiones PostgreSQL independientes y trigger real de integridad. Cinco carreras aprobadas (reserva individual, habitación secundaria de dos grupos, reserva primero/bloqueo segundo, bloqueo primero/reserva segundo, apertura de caja simultánea con migración de integridad). Candidato qa-room-block-lock-review.sql unifica advisory lock de reservas y RPC de bloqueo. No aplicado a base publicada; verificar otros caminos de escritura de bloqueos antes de aplicar. [Evidencia](https://github.com/grangabyk-debug/motor-reservas/actions/runs/47920014966).
- Caja: reconstrucción de los cuatro cierres históricos ARS con la fórmula del PMS (apertura + cobros válidos en efectivo sin cuenta corriente + movimientos manuales netos excluyendo espejos de pagos). Diferencia 0 en cada cierre. No se modificaron registros históricos; no equivale a verificar exportación PDF ni cierre concurrente contra cobros en curso.
- Salida grupal: transacción real en Demo Aurora y rollback; reserva por 484000 ARS, dos folios de 242000, rechazo de check-out impago, pago asignado sólo a primer folio, salida parcial y habitación sucia con total contratado preservado, rechazo del cierre grupal con segundo saldo, segundo pago y finalización al salir la última habitación. Todos aprobados.
- Hotfix de duplicación aplicado en Supabase: migración registrada 20261207211456_hl_clone_reservation_net_vat_hotfix. Definición anterior exacta conservada en rollback-clone-tax-hotfix.sql; verificación previa de coincidencia con la función ensayada. Cambio exclusivo de RPC de duplicación, sin modificar filas existentes. Prueba posterior con rol authenticated y rollback en Demo Aurora: original 242000, copia sin extras 242000, IVA 42000, copia opción predeterminada correcta, sin copiar pagos. Permisos anon=false/authenticated=true. Se registró el SQL exacto aplicado en migrations. Conteos finales 187 reservas, 5 sesiones, 34 movimientos, cero reservas y pagos QA residuales; secuencias no transaccionales pueden avanzar.
- Aún pendiente: publicación de informe de ocupación, aplicación controlada del bloqueo compartido, revisión de otras vías de escritura, pruebas completas de formularios/REST y conciliación de ADR/RevPAR, exportaciones, integración final de candidato. Correos y demo postergados. Venta sigue cerrada.

### Reconciliación comercial y soporte — 7 de diciembre de 2026
- La ejecución 47922134766 finalizó success (compilación, informes, exportación y SQL/concurrencia). Perfil comercial confirmado: base, ARS 59900, 15 habitaciones, 14 días, módulos core_pms/finance/housekeeping. Las pruebas de Opera siguen correspondiendo a la web estable, no al candidato.
- Comparación por árboles completos desde ancestro común 882929082778961c1071d6b20d1bba2c67f60195: main tenía 29 archivos modificados, 12 ya iguales, 4 sin cambio en release y 13 divergentes. No fusionar todo sin revisión. Recuperado PlatformSupport.jsx y su montaje en el panel de clientes del candidato; no se habilitaron módulos avanzados. La versión estable ya tenía este componente. La migración histórica 20260915212000 no figura aplicada en Supabase; no copiarla ni aplicarla ciegamente porque redefine funciones operativas y requiere revisión de cambios posteriores.
- Prueba de soporte en Demo Aurora con roles authenticated y rollback: alta de consulta y mensaje, suplantación de soporte rechazada, cambio de estado por hotel rechazado, respuesta admin, transición waiting_hotel, lectura del mensaje por hotel, cierre y rechazo de mensajes en hilo cerrado, idea y cambio de estado visibles. No había un usuario externo a Aurora entre los dos miembros no admin para esa comprobación específica; no se validó acceso cruzado de soporte en esta prueba. Las políticas RLS se revisaron y no se enviaron correos ni se llamó al endpoint de notificación. Conteo posterior cero tickets, ideas y mensajes QA.
- Se agregó qa-browser-auth.mjs: Chromium con Supabase ficticio e interceptación de red, validación de formulario de ingreso y redirecciones privadas; no usa credenciales ni base real. Primera ejecución 47923565771 compiló correctamente pero falló instalación de Chromium por incompatibilidad con Ubuntu 26.04; se fijó runner ubuntu-24.04. Reejecución 47923780715: build y SQL aprobados; estado de navegador pendiente al registrar. No es una prueba E2E autenticada del PMS; no equivale a crear reservas desde interfaz. No se contrató servicio adicional.

### Landing pública y revisión de cierre
- Se promovió únicamente el despliegue de producción dpl_4CTTY2jyNKBgAjF66mZjFiYrKnN8, commit c296b8a26cf205d7cfe552de5674a933ff1b81be, basado en la versión estable. Ambos dominios confirmados READY; Opera leyó la nueva landing y la contratación permanece deshabilitada. CI visual 47927589777 aprobado. La revisión posterior de texto y jornada hotelera del candidato 71bc21d sigue separada. Sin cambio de datos, plan ni contratación de servicios.
- Candidato comercial CI 47928305464 completo: compilación, formularios de login en Chromium con autenticación ficticia, permisos, SQL y concurrencia aprobados. No equivale a una sesión autenticada real de extremo a extremo.
- Se agrega prueba aislada de soporte con permisos por columna, trigger real, dos hoteles y administrador sintéticos; comprueba lectura y escritura cruzadas, suplantación, respuesta, idea y cierre. Resultado pendiente de CI. Correos y demostración siguen fuera de alcance.

### Cierre de pruebas de rediseño y soporte
- Landing publicada: 83c81f51a20418a781e72bf6d6e239b0e8870cb4, dpl_8MaXyGCPW53MBtpSMdGjLTzw5i4n READY. Pruebas de las tres resoluciones 47930519243 aprobadas. Verificación HTTP actual: página, precio, contratación cerrada, sin numeración ni franja. Opera no respondió en dos consultas de esta revisión; no se considera una nueva inspección visual.
- CI comercial 47930707992: SQL y compilación completos aprobados, incluida separación de soporte entre hoteles. Se corrigió sintaxis de guion en 554f2714dcea2d2ab24878218f55720d55d59a07.
- Alta comercial: se añade validación pura del contrato de alta antes de cualquier llamada externa; capacidad y módulos base fijos, prueba de 14 días o desactivada, valores numéricos y enumeraciones validados; conserva precio acordado por administrador. No se prueban invitaciones ni se ejecutan altas reales. Resultado del nuevo CI pendiente.

### Revisión de bloqueos y última compilación
- CI 47937383578: compilación y SQL completos aprobados, incluida validación de alta comercial sin enviar invitaciones.
- En producción, `bloqueos` ya tiene `trg_hl_enforce_room_block_integrity` con el mismo advisory lock por propiedad/habitación que las reservas. La prueba anterior no incluía este trigger real: se incorporan sus dependencias y pruebas simultáneas de inserción directa, dos bloqueos, fechas contiguas y modificación que se superpone. No aplicar cambio al RPC de bloqueo hasta terminar estas pruebas y revisar compatibilidad. No se modificó la base publicada.

### QA de operaciones excepcionales — 7 de diciembre de 2026
- CI 47965838202 completado con compilación y SQL aprobados, incluidos los nuevos cálculos de moneda efectivamente recibida.
- Transacciones con rollback en reservas sintéticas: cancelación eximida conserva pago de 82250; restauración sin recalcular reproduce defecto: reserva total 0 y folio 390000. Candidato qa-cancel-restore-contract-review.sql (no aplicado) recupera snapshot de historial para fechas y habitaciones idénticas sin penalidad cobrada; prueba temporal con DDL y rollback devuelve 390000, IVA, folio y pago correctos. Respaldadas definiciones originales. Pendiente: restaurar con descuento, fechas/room diferentes, penalidades cobradas, función legacy, seguridad de procedencia de snapshot y política para histórico sin contrato; no publicar aún. 47 canceladas, 5 con snapshot de cancelación; 5 de las 42 sin snapshot tienen total 0. No se inventaron valores.
- Cancelación parcial de grupo: quita habitación sin pagos, conserva otra, total 210000 y saldo 110000. No-show futuro rechazado. No-show real en Aurora: marca, historial original, libera inventario, bloqueo de reactivación por habitación bloqueada, restauración cuando se libera, total original 242000. Aprobados con rollback.
- División de estadía sin recalcular: error reproducido, suma de tramos 344876.03 en lugar de 390000. No publicar corrección hasta reconciliar IVA, cargos, detalle nocturno, pagos y restricciones de grupos; no se modificó la reserva.
- Depósitos: aplicación de 20000 ARS idempotente, devolución de depósito retenido y rechazo de reutilización; depósito USD para reserva ARS rechazado sin FX. No se validó devolución bancaria externa. Todo revertido.
- Caja manual: ingresos/egresos/devoluciones separados ARS y USD, variaciones netas +5000 ARS y +15 USD aprobadas a nivel datos. Defectos de backend: permite egreso negativo y movimiento nuevo en sesión cerrada. La UI exige importe positivo y sesión abierta; falta defensa DB, revisar ajustes legítimos, pagos automáticos y concurrencia de cierre. No aplicar guardia indiscriminada sin pruebas. Todos los casos revertidos.
- Verificación final: cero reservas, depósitos, bloqueos y movimientos temporales residuales. Tres reservas QA permanentes intactas con saldos previos. No facturación fiscal, correo, servicios adicionales ni publicación de aplicación.

### Overlays y operaciones pendientes
- Se corrige el tooltip de cuatro acciones del encabezado mediante portal a document.body, posición fija limitada al viewport, cierre al perder foco, mouse, desplazamiento, resize o Escape. Pruebas de geometría; aún falta comprobación visual interactiva autenticada. Se añaden pruebas de identidad de lecturas, paginación y preferencias de sonido. No equivalen a verificar reproducción audible ni persistencia real en Supabase.
- Prueba temporal con rollback de late checkout grupal: habitación 402, cargo neto 10000, IVA 2100, total grupo 432100, pago previo 100000 preservado y folios conciliados. Fusión individual/grupal rechazada por guardia de consistencia de asignación aunque la UI permite seleccionar; pendiente revisión del contrato de fusión, no desactivar trigger indiscriminadamente.

- RPC real del formulario grupal hl_set_group_room_special_stay_atomic: early y late en habitación 402, activación +24500 ARS, repetición idempotente, desactivación restaura 420000 y conserva 100000 de pago. Rollback en ambos casos. Se corrige vista previa para respetar 0% configurado en lugar de mostrar 35%; se agregan regresiones. No aplicado aún a producción.

### Últimas pruebas de estadías especiales
- CI 47975250385 completado con éxito (SQL y compilación, incluidas regresiones de recargo 0% y tooltip). No se publicó la interfaz.
- Day Use: intento temporal en Demo Aurora con fecha de entrada y salida idénticas, 10:00–17:00, tarifa manual y RPC hl_create_reservation_atomic. Falló en private.enforce_reservation_room_integrity: "Cada habitación necesita una salida posterior a su entrada". La función acepta igualdad de fechas a nivel de reserva para tipo day_use y valida horas, pero la rechaza en el bucle por habitación. Corrección pendiente: distinguir igualdad de fechas para day_use de un intervalo horario inválido; conservar bloqueo y comprobación de superposición con tsrange. No relajar validación para pernoctación. Reprobar creación, choque horario, horas invertidas, Stop Sell, check-in/out y cargos en entorno aislado. Prueba revertida.
- No-show parcial con penalidad: el primer guion falló por referencia SQL ambigua en preflight; el conector bloqueó el segundo intento. No se considera probado. No cambiar permisos ni eludir bloqueo.
- Regímenes: se agregan regresiones de cálculo de Solo alojamiento por habitación, Media pensión por persona, Pensión completa con base configurable, IVA incluido/excluido/exento, desayuno base y conversión de ajustes. No equivalen a validar cambio de régimen en una estadía real. Resultado CI pendiente.

### Correcciones de cierre
- CI 47976375263 completado: Day Use y protección de caja aprobadas a nivel de triggers con datos sintéticos. Pendiente instalación, integración completa RPC de Day Use y cierre de caja concurrente con cálculo del saldo.
- Hotfix del tooltip estable a9a15789f5a10452cab9c995d2641fcf39dcd684 publicado: CI 47976709788 aprobado, despliegue dpl_A8qjWVz4ewEF1GsMJqEeMAG6DveV activo en ambos dominios; cinco rutas respondieron 200 antes de promoción. Opera agotó tiempo, no se verificó hover real.
- Fusión: wrapper real establece app.hl_merge_secondary_id antes de llamar impl_v1; el trigger de habitaciones bloquea archivar secundaria grupal aunque la principal ya tenga sus habitaciones. Candidato limita excepción a contexto de fusión, secundaria exacta, estado fusionada, sin habitaciones y primaria activa de la misma propiedad con todas las habitaciones. Prueba aislada del traspaso de inventario y rechazo de operaciones incorrectas; no es prueba integral de fusión contable. No instalado. CI pendiente.

- Day Use actual RPC: candidate permits creation and folio, original check-in incorrectly expires same-date stays. Additional candidate uses civil timestamp for Day Use and preserves operational date for overnight. Checkout records civil day for Day Use and marks remaining rooms dirty. Temporary integrated QA: PASS create, folio, checkin, unpaid checkout rejection, payment, checkout, cleaning; rolled back. No hosted changes installed.
