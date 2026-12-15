# PMS Next — Contrato de precios comerciales

## Regla de producto

Habitación Llena trabaja de cara al hotel con **precios finales**. Si la propiedad tiene IVA activo, el importe que escribe el operador ya incluye el IVA.

Ejemplo con IVA 21%:

- El propietario carga `$ 110.000`.
- El huésped paga `$ 110.000`.
- El PMS calcula internamente el neto y el IVA para folios, reportes y facturación.

El operador no debe calcular ni sumar IVA manualmente.

## Superficies alcanzadas

- Tarifas y disponibilidad.
- Extras y servicios.
- Precios comerciales usados al crear o cotizar una reserva.
- Venta directa / motor de reservas cuando consume esas tarifas.

## Almacenamiento

Las fuentes canónicas pueden conservar importes netos (`habitaciones.precio`, `hotel_rate_calendar.price`, `hotel_charge_catalog.amount`) para mantener un desglose fiscal consistente. La UI convierte siempre:

```text
precio final ingresado -> neto almacenado
neto almacenado -> precio final mostrado
```

Nunca se debe volver a sumar IVA sobre un importe que ya fue interpretado como precio final.

## Cambios porcentuales

Los botones de aumento/reducción de Tarifas y disponibilidad calculan el porcentaje sobre el **precio final con IVA incluido** y recién después convierten el resultado a neto para persistirlo. De esa manera el redondeo comercial coincide con lo que ve y vende el hotel.

## Histórico

Cambiar esta regla no reescribe reservas históricas ni altera automáticamente el total que ya estaba comunicado a un huésped. Las propiedades existentes se migran a `price_tax_mode = tax_included` conservando los netos almacenados; por eso el precio final vigente se mantiene hasta que el propietario decida modificarlo.

## Centro tarifario
Tarifas y disponibilidad es la única pantalla de mantenimiento de precios existentes: calendario comercial, referencias base y moneda. Configuración de habitaciones conserva referencias de sólo lectura al editar; para altas se permite definir el valor inicial. El calendario refleja la regla vigente del servidor: importe específico por unidad y fecha; si falta, se hereda sólo un precio único de categoría en esa fecha; si no existe o hay varios, se marca sin tarifa/ambigua. Nunca sustituir una tarifa de venta inexistente por la referencia base. CTA se aplica al ingreso, CTD al día real de salida, Stop Sell a las noches ocupadas y estadía mínima al máximo exigido entre las noches. Servidor centraliza las reglas en private.hl_rate_restriction_reason. Para extender sin cambiar la entrada, se validan noches nuevas y salida nueva, sin reaplicar restricciones a noches ya contratadas. La disponibilidad física y las restricciones comerciales son diferentes. Reservas históricas no se recalculan. No activar distribución ni tarifas inteligentes en Base.

## Inicialización y fechas especiales (candidato)
Precio de categoría como referencia para altas, unidad puede personalizar su referencia. El asistente comercial crea sólo celdas sin registro ni precio heredado, preserva restricciones/valores existentes y requiere revisión y confirmación. Se pueden elegir porcentajes sobre la referencia, sin acumular fin de semana y feriado; el aumento no es automático. El onboarding verifica 365 días desde hoy y distingue celdas con precio, cerradas y faltantes. El motor nunca se activa automáticamente. Feriados informativos y generación manual por reglas básicas no equivalen a revenue inteligente.

La integridad de calendario exige FK compuesta (property_id,habitacion_id), además de RLS; migración 20261212180229. La referencia de feriados 2027 se basa en Visit Argentina, fechas adicionales del proveedor son orientativas y no se garantizan días turísticos no publicados individualmente. No se ejecutan ajustes sin confirmación.

## Inicialización integrada a Puesta en marcha
Una vez guardadas moneda, impuestos y unidades con tarifa base, el hotel puede generar los 365 días desde la propia puesta en marcha, sin volver a ingresar precios ni elegir habitaciones individualmente. Vista previa de referencias y cantidad de fechas; ajustes opcionales en cero inicialmente; confirmación explícita. Reutiliza prepareInitialRates y la escritura insert-only del centro tarifario, verifica snapshot antes de guardar y preserva precios/restricciones existentes. No activa el motor; no aplica cambios automáticos a hoteles existentes. En más de 10.000 celdas, divide por fechas completas y permite retomar faltantes si hay un fallo parcial.

## Alta guiada de inventario
La tarifa base de categoría se ingresa una sola vez al crear el tipo; se distingue visualmente de la tarifa comercial diaria. En altas guiadas la unidad hereda la referencia y no exige repetir el precio. La personalización posterior se realiza desde Tarifas base; la generación de calendario conserva valores existentes y no activa venta online. Fuera de la guía se conserva el ingreso de referencia inicial por unidad.

## Presentación en ficha de reserva
Cargos y extras muestran importes finales con el IVA histórico incluido, priorizando total_final del servicio cuando exista. La conciliación sigue usando los importes netos; el resumen inferior conserva base fiscal, IVA y total. No volver a gravar los snapshots finales ni cambiar los precios ingresados. Los centavos legítimos se conservan: corregir redondeo en origen, no ocultar ni redondear todos los saldos a pesos enteros.

## Reasignaciones de habitación y uso cotidiano (15/12/2026)
El valor operativo de alojamiento, extras, tarifas y diferencias se muestra como precio comercial final (la cifra que paga el huésped), no como base imponible. El IVA histórico sigue en el cálculo, desglose fiscal, comprobantes X, facturas e informes pertinentes. Planning y ficha utilizan la misma decisión de cambio de habitación y el calendario comercial; no la referencia base. Toda reasignación simple abre la confirmación centrada incluso si las tarifas coinciden. Mantener tarifa no agrega un excedente cuando las fechas no cambian; cambios de fechas requieren recalcular según servidor. Sin tarifa o moneda compatible no se promete un importe nuevo. No sobrescribir la tarifa efectiva retornada por el RPC con la referencia de habitación. Grupos y división de estadía conservan su operación autorizada y muestran las tarifas finales. Añadir habitación refleja calendario y no ofrece editar una referencia que el RPC ignora. No modificar IVA, histórico ni datos de una propiedad particular.

El catálogo de servicios utiliza el mismo contrato de ingreso final que el centro tarifario: convierte a neto al guardar, incluso si una configuración histórica indicaba modo excluido. No se cambia la configuración fiscal almacenada ni los importes existentes. Los cargos, tarifas, cotizaciones y tarjetas operativas no repiten etiquetas fiscales por artículo; se preserva el desglose fiscal explícito y documentos.

## Momento de decisión de cambio de habitación desde ficha
La elección mantener/actualizar se presenta al seleccionar la habitación destino, usando el calendario ya leído por el selector. Confirmar sólo modifica el borrador y actualiza el resumen; cancelar no cambia el borrador. Guardar usa la decisión registrada sin repetir la pregunta, revalidando disponibilidad y, si se eligió actualizar, tarifa vigente. Si se cambian fechas/destino o la tarifa de actualización cambia, se requiere nueva decisión antes de guardar. No modificar el circuito del Planning ni los RPC.
