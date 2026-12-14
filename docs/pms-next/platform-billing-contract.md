# Cobros de Habitación Llena — contrato de desarrollo

## Separación obligatoria
- La suscripción Starter y los adicionales se cobran a la cuenta comercial de Habitación Llena, nunca usando los tokens OAuth de los hoteles.
- Los cobros de estadía, señas, saldos y garantías pertenecen al alojamiento y se concilian en su reserva/folio/caja. No mezclar cuentas, movimientos, referencias ni devoluciones.
- Fuente del precio contratado: hotel_subscriptions.price_amount, price_currency, billing_cycle y condiciones autorizadas; no recalcular desde el cotizador público sin aceptación.
- Para el piloto de SaaS: ARS, mensual, suscripción sin plan asociado mediante POST /preapproval con status pending y checkout alojado de Mercado Pago; no capturar tarjetas en Habitación Llena.
- Separar precio recurrente fijo de excedentes: 1.000 emails por mes calendario; ARS 500 por cada bloque iniciado de 100 adicionales. Inicialmente emitir liquidación revisable independiente por excedentes, nunca alterar en silencio la cuota de una suscripción autorizada. Un futuro importe variable exige aceptación explícita, conciliación y precio versionado.
- No generar facturas ni débitos automáticos hasta contar con registro de autorización, medio de pago, conciliación, idempotencia de períodos, y ambiente de pruebas.

## Hallazgos en la versión actual
- hotel_subscriptions existe, con estado, ciclo, precio, renews_at y external_subscription_ref. Mi suscripción informa que no genera cargos y no consulta facturas.
- app/api/hotel/mercadopago/payment-request permite links ARS y verifica saldo/roles; el cálculo actual suma importes de folio y pagos sin separar monedas. Revisar antes de ampliar pagos automáticos.
- webhook hotel consulta al proveedor con token de propiedad y valida referencia/moneda/importe. No verifica firma x-signature ni eventos posteriores de devolución/contracargo en el flujo observado. No ampliar a débito automático hasta corregir y probar.
- accessTokenFor exige reconexión cuando expira OAuth; falta renovación segura de token y manejo de concurrencia.
- El motor directo sigue condicionado por el guard SQL de pago en propiedad / políticas sin prepago. No prometer checkout completo por la existencia de links.
- El contador de correos ya está en producción, pero requiere conciliación de registros no persistidos antes de convertirlo en fuente facturable.

## Etapas
1. Aplicación comercial independiente de Mercado Pago, credenciales TEST separadas del OAuth hotelero; confirmar titular comercial y datos fiscales. Verificar webhook firmado y validación contra API. Prueba con pagador test.
2. Contrato de orden/liquidación persistente por propiedad, período y concepto, instantánea de precio/moneda, identificador único, auditoría, conciliación y estados pendientes/pagados/rechazados/cancelados/reembolsados. No usar pagos de reserva para facturar el SaaS.
3. Alta de suscripción desde Mi suscripción, consentimiento al importe y frecuencia, checkout alojado, activación sólo al confirmar estado y pago según política; recuperación de pagos fallidos, gracia y avisos. Cancelación/pause explícitos, no ocultar historial. Ningún bloqueo de reservas de huéspedes por un intento aislado.
4. Administración central: vencimientos, cobros, conciliación, excedentes, facturas, métodos de pago y gestión de fallos.
5. Circuito hotel: corregir monedas y permisos, firma, conciliación idempotente, OAuth refresh; probar señas, links, checkout del motor y devoluciones en sandbox. Política de garantía/no show requiere autorización y consentimiento.

Referencias oficiales verificadas 13/12/2026:
- https://www.mercadopago.com.ar/developers/es/docs/subscriptions/integration-configuration/subscription-no-associated-plan/introduction
- https://www.mercadopago.com.ar/developers/es/docs/subscriptions/subscription-management
- https://www.mercadopago.com.ar/developers/es/docs/subscriptions/additional-content/your-integrations/notifications/webhooks

Estado: diseño aprobado como propuesta técnica; no se han creado suscripciones, cobrado dinero ni configurado credenciales nuevas. Staging aún sin baseline completo.

## Receptor diagnóstico de Mercado Pago
Variables de prueba PUBLIC_KEY, ACCESS_TOKEN y WEBHOOK_SECRET con prefijo HL_BILLING_MP_TEST_ confirmadas por metadatos de Vercel Production (Sensitive). URL de prueba /api/platform/billing/mercadopago/webhook. GET describe modo diagnóstico; POST valida HMAC SHA-256, id de query, request-id, timestamp (10 min), cuerpo acotado y tópico. Sólo acusa recibo y registra tópico sin datos personales. No consulta proveedor, no persiste, no modifica suscripciones, no cobra ni concilia. Un 200 de simulador prueba transporte/firma, no acredita pago. Retirar modo diagnóstico antes de configurar webhook productivo. Próxima etapa requiere integración aislada, registros idempotentes y consulta de recursos autorizados. Documentación: https://www.mercadopago.com.ar/developers/es/docs/subscriptions/additional-content/your-integrations/notifications/webhooks

## Diagnóstico y contrato de alta pendiente
Gabriel confirmó simulador de suscripciones HTTP 200 en producción; receptor diagnóstico no concilia. Candidato /pms-admin/facturacion: GET privado valida autorización por RPC y consulta /users/me usando exclusivamente variable TEST, devuelve estados y no datos personales. Indicador test_user sólo si proveedor lo declara; ausencia no demuestra modo real ni prueba. Sin POST/PUT al proveedor. Funciones puras para construir suscripción pending sin plan asociado y validar monto, moneda, frecuencia, referencia y destino de checkout; aún no invocadas por interfaz. Requiere ledger durable, verificación del pagador de prueba, QA aislada y consentimiento antes de emitir un link real. Referencia oficial https://www.mercadopago.com.ar/developers/es/reference/online-payments/subscriptions/create-preapproval/post . No usar credenciales productivas reales en piloto.

## Piloto: cuentas y registro aislado
Capturas de Gabriel confirman diagnóstico autenticado, indicador test_user y dos cuentas de prueba argentinas (vendedor y comprador). No almacenar contraseñas, códigos de verificación, ni copiar identificadores de la captura al repositorio. Validar identidad exacta del vendedor y comprador autorizado antes de POST /preapproval; no basta el prefijo de una clave. Candidato billing-test-ledger-candidate.sql: ledger de pruebas independiente de propiedades y suscripciones comerciales, consentimiento explícito, referencia UUID, único intento abierto por par vendedor/comprador y bloqueo ante resultado ambiguo; roles públicos denegados. No existe endpoint de escritura ni reconciliación todavía. No enviar POST, no emitir links, no habilitar cargos ni instalar en producción antes de completar QA aislado. El período de prueba comercial de 14 días requiere modelar free_trial y probar el calendario por separado; no confundirlo con sandbox.

## Candidato de circuito sandbox
Checkout pending con confirmación, claim durable previo a POST, verificación de ambas identidades test_user, país, email de prueba y aplicación, validación estricta de respuesta, bloqueo de resultados inciertos. GET manual consulta preapproval, authorized_payments/search y pago asociado; distingue autorización, aprobación, rechazo, reembolso y validación de tarjeta. No concede acceso ni modifica plan real. Interfaz admin reutiliza clases visuales comunes. Bloqueado por defecto; requiere DB separada con ledger instalado, configuración de IDs y credencial verificadora del comprador (no contraseña) y token vendedor de prueba; no usar credenciales reales. Si proveedor no ofrece credencial verificadora de comprador o datos suficientes, sustituir por mecanismo de verificación documentado antes de activar. No se implementa aún persistencia de eventos webhook ni conciliación definitiva. Piloto usa precio de prueba sin free_trial para verificar primer cobro; 14 días comerciales se prueban aparte. Referencias: https://www.mercadopago.com.ar/developers/es/docs/subscriptions/integration-test/payment-approval y https://www.mercadopago.com.ar/developers/es/docs/subscriptions/subscription-management .
