# QA pendiente — salida de pasajeros, cierre hotelero e importación
14/12/2026. Candidato fix/guest-checkout-folio-guard; NO aplicar el SQL como migración hasta completar QA aislado. Producción observada: eb24e8cff4ebdf7c5c107d1b9b05233ec1de142a, Vercel READY. Supabase staging MIGRATIONS_FAILED e INACTIVE; consulta rechazada. No se modificaron datos de producción.

## Salida de pasajeros
Se conserva autorización operativa y se serializa primero la reserva, después el pasajero. Si sale el último huésped de una habitación, el candidato delega en hl_checkout_reservation_room_atomic; si es la última habitación, esa función delega en el checkout completo. Excepción de saldo debe revertir la salida del pasajero y su evento. La UI no ejecuta check-in implícito y diferencia habitación liberada, estadía finalizada y salida individual. Se verificaron 10 condiciones estáticas sobre archivos recuperados de GitHub, no ejecución PL/pgSQL ni compilación JSX.

### Casos obligatorios de ejecución
1. Pasajero no final de habitación: sale sólo él; sin liberar ni cambiar saldo.
2. Último pasajero con deuda de folio: rechazo, sin cambiar pasajero, disponibilidad, reserva, housekeeping ni eventos.
3. Último pasajero sin deuda, otra habitación vigente: sólo se libera la habitación correspondiente y se marca sucia (respetar fuera de servicio/mantenimiento); grupo sigue activo.
4. Último pasajero de última habitación, deuda global: rechazo atómico de todos los cambios.
5. Último pasajero de última habitación, saldo global y folios conciliados: finaliza reserva, mantiene precio contratado, registra estado y libera inventario.
6. Pago anulado/rechazado, devolución parcial y moneda extranjera: mismo saldo en reservas y folios. Verificar asignaciones devueltas.
7. Reintento, concurrencia habitación/pasajero, habitaciones con futuros ingresos, habitaciones históricas, huésped sin habitación, propiedad ajena/rol no permitido y habitación ya liberada.
8. Verificar en Opera con datos QA autorizados, Base y Full; planning, housekeeping, ficha, caja y movimientos.

## Auditoría nocturna
Existe hl_operational_date (fecha calculada automáticamente por zona horaria y hora de corte), hotel_cash_sessions (turnos), hotel_accounting_periods (meses) y AuditWorkspace (actividad, no cierre). Durazno: fecha operativa 14/12/2026; consulta de estado bruto halló 44 reservas alojadas con fecha de salida <= fecha operativa, 61 reservas pendientes/confirmadas con llegada anterior, 0 sesiones abiertas bajo filtro status='open'. No interpretar esos recuentos como ocupación efectiva; distinguir fechas de salida por habitación, estado real, no-show y corte local antes de diseñar indicadores. No avanzar la fecha ni marcar huéspedes automáticamente. Propuesta: revisión previa de sólo lectura integrada a Caja y finanzas; luego cierre persistente por propiedad/fecha, idempotente, autorizado, con snapshot por moneda y actor, sin alterar turnos ya cerrados. Definir si fecha operativa explícita sustituye la fecha derivada o sólo se registra cierre: no modificar sin validar todos sus consumidores. Probar cambios tardíos, doble cierre, pendientes, permisos, zona horaria, cambio de día, pagos, reintegro, grupos, aislamiento y reintentos.

## Importación
Existen ImportCenter.jsx, importCenterParser.js, servicio importCenter.js y las tablas hotel_import_batches/rows. RPCs validate/commit activos; commit usa hl_create_reservation_atomic, y omite duplicadas e históricas. No está integrado a OnboardingWorkspace. Hallazgos:
- parseDelimited trunca silenciosamente a 2500 filas; rechazar explícitamente exceso antes de crear lote.
- commit transforma cualquier estado que no sea pendiente en confirmada; impedir importar canceladas/no-show/finalizadas u otros estados desconocidos como activas; distinguir históricos y alojados y mostrar motivo.
- validación compara current_date de la BD en lugar de fecha local explícita; verificar corte, solapamiento dentro del mismo lote, concurrencia, habitaciones liberadas, revalidación y permisos de escritura de staging.
- verificar efectos de pagos históricos sobre caja/folios, deduplicación, moneda, impuestos, ausencia de notificaciones/sync externo, y rollback completo. La migración de reservas futuras debe ser opcional y no bloquear puesta en marcha. Usar un único backend, sin duplicarlo; adaptar la interfaz al PMS actual.

## QA reversible posterior (14/12/2026)
Se ejecutó el candidato SQL como función temporal en una transacción revertida con datos ficticios de Durazno, con supresión de colas de importación/automatización y sin persistir reservas, eventos ni movimientos. Pasaron: bloqueo por deuda, registro de pasajeros incompleto, salida individual con otro pasajero activo, cierre completo con saldo cero, liberación parcial del grupo y rollback. Los estados de las reservas 82 y 259 volvieron a alojado. No acredita concurrencia, todos los perfiles, monedas o reintegros ni QA visual de la nueva versión. Publicación autorizada por Gabriel. Versión anterior de aplicación para rollback: eb24e8cff4ebdf7c5c107d1b9b05233ec1de142a.
