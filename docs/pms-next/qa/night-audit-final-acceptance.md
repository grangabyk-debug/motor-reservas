# Aceptación final de auditoría nocturna
Fecha: 14/12/2026. PR #158. La versión publicada ejecuta revisiones, NO cierre financiero.
## QA manual en Opera, sólo Durazno y datos ficticios
1. Abrir https://www.habitacionllena.com/pms-next?view=finance&finance_tab=nightaudit y confirmar propiedad.
2. Activar switch de revisiones automáticas, mantener 22:00 / 02:00 / 08:00, pulsar Guardar horarios. Confirmar Programación activa y recargar; debe persistir. Si no se quiere programar tareas, desactivar y guardar.
3. Fecha local de hoy: Registrar revisión preventiva. Confirmar resultados e intento persistidos; repetir y verificar que no se crea otro intento.
4. Fecha de ayer: Revisar cierre. Esperar estado registrado o con pendientes según datos reales; nunca cierre contable definitivo. Abrir una incidencia con Ver reserva y comprobar que corresponde a la reserva identificada.
5. Volver a Auditoría, misma fecha: Generar resumen, después Consultar resumen en OlivIA. Verificar datos guardados, notificación interna si hay incidencias y vínculo a Finanzas. Recargar y verificar historial.
6. Restaurar programación al estado anterior si fue una prueba. No borrar reservas ni realizar cobros reales.
## Gates financieros aún pendientes
- Staging wgoolznprwrjiwlgwrdo: rebase solicitado a rama existente (sin reset ni nueva rama de pago); pasó de MIGRATIONS_FAILED a CREATING_PROJECT y RUNNING_MIGRATIONS. Aún no se verificó ACTIVE_HEALTHY ni tablas, Auth o variables aisladas. No utilizar main para QA de escrituras financieras.
- Verificar fuente canónica incluyendo depósitos, folios, FX, crédito, facturas parciales, excedentes de pago, fechas y cuentas. No reconstruir tarifas históricas faltantes con promedios. Cierre sólo desde fecha de puesta en marcha definida, sin backfill implícito.
- Verificar que todas las escrituras reales y webhooks respetan coordinación; casos de bloqueo, reintento, reintegro, período mensual, fecha civil/contable y concurrencia. Validar diario congelado y ajustes en informes financieros reales; no sustituir el ledger vigente hasta completar reconciliación.
- Después de instalar release financiero validado en entorno aislado, con fixture limpio: cerrar día, comprobar fecha contable e importes por moneda; repetir sin duplicar; registrar devolución parcial y luego total en día posterior, verificar originales intactos y ajustes exactos; probar rol sin acceso y propiedad ajena. Estos pasos NO están disponibles actualmente en producción.
