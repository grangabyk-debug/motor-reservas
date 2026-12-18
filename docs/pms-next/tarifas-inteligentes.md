# Tarifas inteligentes · staging

## Dónde se usa

Ingresar en Informes → Adicionales → Tarifas inteligentes. La ruta sigue siendo revenue. Se conserva el diseño marino y dorado de Habitación Llena. El administrador sigue el flujo de calendario, lista, detalle por noche y decisiones por lote del [Administrador de tarifas de Cloudbeds](https://myfrontdesk.cloudbeds.com/hc/es/articles/115002673474). Las opciones de medición se basan en su [guía de ocupación](https://myfrontdesk.cloudbeds.com/hc/es/articles/34036092685211).

1. En Reglas y alertas, configurar precios mínimos y máximos finales por categoría si corresponde. Dejar ambos campos vacíos permite trabajar sin límites absolutos. Guardar reglas recalcula las propuestas en la consulta siguiente.
2. Configurar alertas y variaciones porcentuales entre −30 % y +30 %. Una regla de 0 % avisa sin proponer un cambio. Elegir medición global, individual o combinada, categorías afectadas, noches de vigencia, días de anticipación, redondeo y prioridad. La primera coincidencia activa reemplaza las reglas predeterminadas. Los ajustes no se acumulan.
3. Cargar eventos locales y consultar los feriados nacionales verificados disponibles en el calendario de Tarifas. Es posible deshabilitar los feriados argentinos. Comparación admite referencias manuales por noche y categoría en la misma moneda.
4. Revisar 7, 14 o 30 noches dentro de los próximos 365 días. La cabecera indica ocupación del hotel incluso si se filtra una categoría. Cada celda abre datos, disponibilidad, restricciones, reglas y comparables. La edición manual permite una base y diferenciales de importe para esa noche. Las restricciones se editan en el centro tarifario.
5. Aprobar o rechazar en la celda o por lista, con un máximo de 60 propuestas por lote. La simulación multiplica el cupo remanente por la tarifa final y el porcentaje hipotético vendido. No predice demanda ni contempla descuentos o comisiones. Solo la confirmación de precios modifica el calendario.
6. Registro de actividad muestra las últimas 300 decisiones del intervalo consultado. Deshacer actúa sobre una noche y categoría. Exige que el calendario y la configuración fiscal sigan intactos. Las decisiones anteriores del módulo se pueden consultar por separado.

## Cómo se calcula

- Consultas bajo demanda en la zona horaria de la propiedad. Se cuentan las habitaciones activas, descontando bloqueos sin duplicar habitaciones ocupadas. Se contemplan reservas con varias habitaciones, salidas individuales, inventario pendiente de asignación, vencimientos tentativos y cupos grupales. El cupo de grupo reduce la disponibilidad y no infla la ocupación.
- Para las noches consultadas se comparan las altas aún vigentes de los últimos siete días con las de los siete anteriores. La tendencia no representa el historial de cancelaciones.
- Por defecto, desde 75 % de ocupación se sugiere +10 %. Una fecha especial propone +8 % si no hay señal superior. El crecimiento de altas desde el umbral bajo propone media suba. Por debajo de 35 % a siete días o menos, sin crecimiento, se sugiere −5 % salvo viernes, sábados o fechas protegidas. El hotel puede editar estos números. Las propuestas pueden sugerir revisar una estancia mínima de dos noches.
- Se requieren precios explícitos, positivos e iguales en la categoría. El sistema excluye cierres, noches completas y precios fuera de los límites. El panel reutiliza el cálculo de rendimiento para ADR y RevPAR con reservas asignadas en la moneda de tarifas. El denominador del informe incluye habitaciones activas. El calendario usa capacidad operativa.
- La lectura y el guardado se concentran en hl_smart_rates. Se verifica suscripción vigente, acceso al hotel, módulo y permisos. Propietario, gerente y rol de revenue con acceso a tarifas pueden escribir. Las tablas privadas tienen RLS y no exponen escritura directa. Los roles personalizados respetan el acceso a las vistas.
- El servidor bloquea y vuelve a calcular antes de confirmar. Si cambia la propuesta, se rechaza el lote. Solo se actualizan precio neto y fecha de modificación de las filas existentes. Se verifica el importe final según el contrato fiscal, incluso con decimales. Se conservan restricciones y reservas. Se impide reaplicar una misma decisión por segunda vez. Un cambio posterior del calendario impide restaurar valores antiguos.
- El administrador opera a pedido con aprobación humana. Sin cron, envío externo de datos, recopilación automática de competidores, cambios automáticos de precios o integración nueva de pago. El panel anterior de PriceLabs requiere abrir explícitamente su sección independiente. Los canales ya activos siguen las políticas habituales del calendario compartido. Este lote no activa canales.

## Verificación

- Ejecutar npm run build para correr la batería de prebuild y compilar. Las pruebas específicas están en scripts/test-smart-rates.mjs.
- En staging aislado, scripts/qa-smart-rates-staging.sql exige una propiedad de prueba con el adicional, precios uniformes, un segundo hotel Base y ausencia de reglas de prueba conflictivas. Usar solo en un entorno de pruebas con canales pausados. El guion termina con ROLLBACK. Valida acceso, deshabilitación, conflictos, precios finales, topes, reglas, descarte, lotes, modificación manual y deshacer.
- El circuito local del navegador usa respuestas simuladas y datos agregados. La prueba de Supabase usa transacciones de staging. No se guardaron tarifas comerciales como parte de la verificación.
