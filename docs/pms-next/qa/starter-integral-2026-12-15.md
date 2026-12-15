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
