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
