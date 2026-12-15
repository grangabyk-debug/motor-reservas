# QA integral Starter — 15/12/2026
Candidato funcional: bdf53d02ecd7289fc94048602b8db0e0b5c41061. CI: 49609141784, 49609142081, 49609141715 completados con success.
Supabase staging aislado wgoolznprwrjiwlgwrdo, comprobado inicialmente con 0 propiedades, usuarios, habitaciones y reservas.
## Motor directo: aprobado en DB real
Ejecutado BEGIN + migración candidata 20261215180000 + starter-public-booking-real-qa.sql + ROLLBACK.
Resultado: accepted_total 242.01 ARS; price_mismatch_rolled_back, reservation_created, idempotent, inventory_consumed, no_payment, consent_saved: true.
Consulta posterior: 0 propiedades, usuarios, reservas y pagos; nueva RPC ausente (migración revertida). No se llamó endpoint HTTP ni se enviaron correos.
## Cierre financiero: aprobado en DB real
Reejecutado starter-daily-finance-close-real-qa.sql en staging.
Resultado: closed_ars 1000, closed_usd 20, adjustments 400, batches 2; immutable, rolled_back, no_duplicate, sequence_guard, cross_tenant_denied, historical_unchanged, confirmation_required: true.
Es evidencia de las funciones de servidor; no acredita las nuevas pantallas de Caja.
## Gates pendientes
Verificar entorno web candidato y variables aisladas, crear tenants de QA persistentes sólo en staging con servicios externos deshabilitados, pruebas interactivas Opera de reserva/cambio/folio/caja/check-in/out/housekeeping, permisos y responsive. Revisar concurrencia de reserva manual y cobros, cupos, y flujos de presupuestos. No aplicar migración ni promover a producción sin cerrar gates. No implica paridad Cloudbeds.

## Cierre inicial del rediseño y evidencia de CI (15/12/2026)
Candidato b57097c0abc67bc495a4cafaab9b5fec13ace6d7, PR 180. Los tres workflows aprobaron: 49631557263 Architecture CI, 49631557436 Validación de versión, 49631557242 Night audit isolated QA. Logs del job 152853776906: 325 tests, 325 pass, 0 fail, 0 skipped. Build y rutas HTTP sin DB real aprobados (152853742429); auditoría financiera en PostgreSQL desechable aprobada (152853740926), incluyendo RLS, concurrencia, correcciones y moneda. No equivalen a QA browser autenticado. La migración candidata del motor directo sigue sin publicación; evidencia de su QA reversible anterior arriba.
### Bloqueos comprobados del entorno
Vercel proyecto motor-reservas-app: rama excluida por vercel.json; deployment cancelado por ignored-build-step; SSO de preview activo. Inventario de variables (sin descifrar): NEXT_PUBLIC_SUPABASE_URL, publishable key y claves de servidor tienen targets compartidos Preview/Production, sin override de staging o rama actual observado. También existen variables de integraciones compartidas. No se acredita aislamiento. Supabase get_project para wgoolznprwrjiwlgwrdo devolvió Project not found y list_projects sólo mostró motor-reservas y comercio-lleno, ambos activos. No inferir eliminación definitiva: actualmente no accesible. No usar Comercio Lleno como staging. No se cambiaron variables, protección, despliegue ni DB.
### Defecto de revisión corregido
Ruta histórica /preview/pms-next contenía un mock de PMS, precios USD y prueba gratuita de 30 días obsoletos. Se sustituyó por redirect a la landing canónica, metadata noindex y prueba de regresión (fff173c4c98bbd4a0842efe0e7c286fe339157f1). Pendiente CI de esta corrección. No es una preview del nuevo sistema.
### Estado
QA automático aprobado para b57097c; candidato corregido pendiente de CI. QA interactivo y capturas del nuevo PMS bloqueados hasta disponer de entorno web/DB aislado verificable o acordar procedimiento excepcional explícito con revisión de migración, rollback y QA dedicada. No crear recursos de pago ni relajar protección sin autorización. Producción intacta.

### Incidencia QA — cancelar pago desde ficha (15/12/2026)
Reportada por Gabriel. Antes Registrar pago en Folio navegaba a Caja diaria, donde Cancelar cerraba sólo el modal. Candidato b54986a6a6edcb36bfda30b101802a6b837c2c2d: el mismo formulario canónico se abre dentro del folio seleccionado con lectura del turno de caja por propiedad, permiso de Caja diaria vigente y sin navegación. Cancelar/cerrar descarta sólo el formulario; guardar conserva el circuito anterior y refresca folio y caja; cierre deshabilitado durante guardado. Sin cambios en RPC, permisos de servidor o DB. Prueba de regresión de cableado añadida; pendiente CI y QA interactivo (ficha completa, Planning, Caja diaria, cobro y cancelación). No publicar en producción.
