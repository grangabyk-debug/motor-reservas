# ENTORNOS Y RELEASES — regla obligatoria
## Inventario y estado 12/12/2026
- Producción: main, Vercel motor-reservas-app, www.habitacionllena.com, Supabase motor-reservas. Sólo datos reales autorizados.
- Staging: rama staging existente; al inicio de esta auditoría estaba 396 commits detrás de main, sin deployment verificado ni DB independiente. La actualización de rama no constituye un entorno habilitado.
- Preview: URLs temporales de ramas de trabajo; deben apuntar exclusivamente a base de pruebas y no a producción.
- Supabase staging: pendiente crear rama/instancia sin datos productivos con aprobación de costo. No reutilizar el proyecto de Comercio Lleno. No copiar secretos ni datos personales.
## Procedimiento de cada cambio
1. Leer AGENTS, contrato, plan básico, catálogo, estado y este documento. Verificar SHA de main, staging, versión real y DB de destino.
2. Sincronizar staging con main mediante fast-forward/merge revisado, nunca force-push ni borrar trabajo pendiente. Crear rama de trabajo desde staging actualizado, actualizar documentación y pruebas.
3. Build y pruebas CI. Aplicar migraciones compatibles primero a DB aislada; verificar que proyecto Supabase de Preview NO es producción. Separar credenciales, Auth, Storage, webhooks y correo/pagos; usar sandbox, datos ficticios, sin envíos ni cobros reales. Si no se puede demostrar aislamiento, bloquear QA con escrituras y despliegues.
4. QA en Preview/staging: Base, módulo relevante, Full, nuevos tenants, permisos, aislamiento, errores, dispositivos y Opera; evidencia. Mantener staging al día después de cada release sin borrar trabajo no publicado.
5. Aprobación explícita del lote y revisión de seguridad; PR a main con checks. Verificar migraciones, backups y compatibilidad. Construir candidato de producción sin asignar dominio si se dispone de esa modalidad, verificar y promover. No publicar automáticamente por cada cambio.
6. Smoke de producción no destructivo, comprobar dominio y SHA, monitorear. Si falla, rollback de aplicación compatible; migraciones correctivas, no rollback destructivo improvisado.
7. Actualizar ESTADO-DEL-PROYECTO con fechas, SHA, despliegues, migraciones, QA y pendientes. Mantener documentos en GitHub y enlazar desde Proyecto ChatGPT.
## Controles requeridos antes de considerar staging habilitado
DB/proyecto ref distinto, variables Preview branch-scoped, prueba de identidad, login y dos tenants ficticios, separación Auth/Storage, proveedores sandbox/off, cron/webhooks aislados, build exitoso y URL verificada. Confirmar protección de main y gate de promoción; no asumir que reglas documentadas están técnicamente impuestas. Si herramienta exige autorización de costo o permisos, declarar bloqueo y no sortearlo.
Ver también docs/PMS_RELEASE_RUNBOOK.md.
