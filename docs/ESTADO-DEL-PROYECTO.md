# ESTADO DEL PROYECTO — registro vivo
Fecha: 12/12/2026. Actualizar después de cada lote de cambios o QA; consultar GitHub vigente antes de usar un chat previo.
## Producción verificada
Dominio www.habitacionllena.com, Vercel motor-reservas-app, deployment dpl_ApeZpe6WEPVu9oWpRrzQYQXLY2fp, commit funcional f492f2a709e61138219603030d1919b0788886f7. Rollback anterior: dpl_Cn3M8Qf9cjgS98PrsJVNYzzfLga7. main incluye documentación posterior. Supabase motor-reservas. Durazno y Reyna tienen Base; Aurora grants adicionales de prueba. No confundir grants con módulos terminados.
## Realizado
Políticas comunes y ciclo de activación/desactivación; calendario real de precios y rango; venta online por unidad y vista previa privada; defaults compartidos, alta de propiedades, navegación adicional separada, roles y catálogo Base. Pruebas de combinaciones 4096 para menú/permisos, no E2E completo. Última compilación publicada: 67 pruebas del conjunto principal y 8 de navegación aprobadas (registro de sesión anterior); revisión visual exhaustiva pendiente.
## Auditoría comercial inicial
Landing real: app/page.jsx -> PublicMaintenance -> CommercialLaunch -> PlanBuilder / OliviaShowcase. La mayor parte del resumen Base coincide; correos declaran envíos pendientes correctamente; FAQs excluyen Channel y ARCA. Detectado: FAQ de hasta 15 hab frente al cotizador hasta 30 y >30 a medida; referencia de suscripción 59.900 hasta 15 frente a 79.900 del cotizador; motor y configuración insuficientemente detallados en resumen; Channel/ARCA/revenue sin estado de validación explícito; arca/whatsapp sin grant propio en catálogo técnico. Preparar cambios de texto en staging; conservar precios, contratos y condiciones reales. No reactivar la antigua LandingEditorial.
## Seguridad — primera pasada, no certificación
- 147 tablas públicas con property_id tienen RLS habilitada; ninguna de ese conjunto sin RLS.
- Simulación de rol anon y propietario Durazno sin acceso a Reyna: 12 tablas críticas, cero filas ajenas o acceso denegado; propias sí visibles cuando existen. Sólo conteos, transacción rollback. No prueba escrituras, todas las RPC ni todos los roles.
- Código proxy.js: rutas desconocidas del dominio principal redirigen a /; usePmsSession usa Auth y rechaza property no autorizado. /book/<slug> es público intencionalmente, sólo información comercial; revisar token de gestión y API pública. No se verificó aún navegación anónima en navegador real en esta pasada.
- Advisor: 4 avisos (RLS sin policy informativo, SECURITY DEFINER ejecutable por anon y authenticated, protección de contraseñas filtradas deshabilitada). Revisar cada función/permiso y remediar tras QA; no revocar indiscriminadamente las funciones públicas legítimas.
- Pendientes prioritarios: prueba cruzada de escritura reversible en staging, todos los roles/RPC/REST, Storage privado y URLs firmadas, tokens de reserva/check-in, webhooks y firmas, rate limits, claves server-side, CSP/cabeceras, dependencias y sesiones. Auditoría independiente antes de afirmar seguridad integral.
## Entornos
staging encontrada 396 commits detrás de main y sin despliegue Vercel verificado. Supabase sólo main; no existe base aislada para este PMS. Se solicitó crear rama Supabase staging y la herramienta exigió confirmación de costo; no creada. No ejecutar pruebas que escriban sobre producción ni publicar código sin staging aislado. Ver docs/ENTORNOS-Y-RELEASES.md.
## Prioridades y criterio de cierre
1. Rama staging sincronizada por fast-forward; provisionar DB aislada con aprobación de costo y configurar Preview con variables propias, sin credenciales reales. Verificar identidad de entorno y bloquear efectos externos.
2. Concordancia de catálogo/landing; QA visual de candidato y de todas las áreas Base; cerrar seguridad prioritaria y regresiones.
3. Cerrar Base mediante recorrido funcional completo de dos hoteles y uno Full, altas nuevas, roles, responsive y Opera; registrar evidencia y errores. No declarar 100% por compilar.
4. Desarrollar módulos adicionales de uno en uno y validar sus combinaciones.
5. Actualizar estado con SHA, entorno, migraciones, pruebas, limitaciones, release/rollback y pendientes. No duplicar la fuente de verdad ni dejar listas desactualizadas.

## Candidato preparado en staging
Se sincronizó staging por fast-forward con main sin perder historial. Se prepararon cambios en la landing/cotizador para describir mejor Base, reconciliar alcance por cantidad de habitaciones, distinguir adicionales en validación y corregir la referencia de precio de Mi suscripción. No modifica precios ni suscripciones existentes. Pendiente build, pruebas y QA en staging aislado; no publicado en producción.

## Registro de auditoría y rama de trabajo
- Candidato de landing y suscripción: commit 1aaa680fd30b69d8112627adca62e3bef70de9b8 en staging; no aprobado ni desplegado a producción. Revisar el estado actual de la rama antes de continuar.
- Costo devuelto por Supabase para rama de pruebas: 0,01344 por hora; requiere aprobación explícita. No se creó la rama DB.
- Revisión adicional de catálogo: 1 vista pública accesible con security_invoker; 24 funciones SECURITY DEFINER ejecutables por anon y 125 por authenticated (incluye las 24); auditar autorización de cada una, no equivalen automáticamente a vulnerabilidades. Storage: 7 buckets privados y 1 público, verificar contenido/policies del público. La consulta web anónima de las URLs no estuvo disponible; no se certificó acceso HTTP desde navegador.

## Actualización comercial y entornos (12/12/2026)
Gabriel autorizó la creación de Supabase staging y publicación directa temporal por falta de acceso a Preview. DB staging creada sin datos productivos (wgoolznprwrjiwlgwrdo), con MIGRATIONS_FAILED y sin tablas públicas; no conectar Vercel hasta reparar y verificar. Se amplía cotizador a 14 módulos (9 nuevos marcados En desarrollo), con precios orientativos de mercado, y se corrige alta asistida y referencia comercial de 15 habitaciones a ARS 79.900. No activar adicionales ni cambiar contratos existentes. Ver excepción temporal en AGENTS/ENTORNOS. Release compilada y publicada: 84 pruebas automáticas aprobadas (70+6+8), alias de producción verificado. Opera: 14 módulos presentes, estados y precios, y registro con cotización de 15 habitaciones y cuatro adicionales: ARS 229.500 (Base 79.900). Sin enviar solicitud ni cobrar. Logs de error/fatal del deployment: sin registros en la ventana revisada. No se ejecutó alta real ni clics en el cotizador. Staging DB sin migraciones aplicadas; falta reconstruir esquema antes de usarla.

## Ajuste de registro comercial (12/12/2026)
Se reemplaza el párrafo de cotización en /registro por un resumen visual por concepto, estado de adicionales e importe final. Sólo se muestra al llegar con una cotización válida; el acceso directo no muestra precios. Modificar plan vuelve a la landing conservando habitaciones y adicionales. No se alteran precios, solicitudes, suscripciones ni autorización. Pendiente verificar build y dominio.
