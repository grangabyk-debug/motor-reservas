# Tarifas y disponibilidad en staging

## Uso

La matriz abre por tipo de habitación. El selector alterna entre habitaciones, planes, precios individuales y disponibilidad física. El resumen superior siempre abarca el hotel. Los filtros de la grilla permiten combinar categorías y planes. El buscador reduce las unidades incluidas en los cambios de categoría. Para consultar el valor por unidad, usar Precios por unidad.

Información controla los totales. Opciones muestra u oculta inventario, cupos, restricciones, temporadas y adicionales. La tarifa base editable es el importe final de la noche sin los adicionales por ocupación. Los valores derivados se calculan y se editan desde su plan. La disponibilidad comercial efectiva se verifica al reservar. El total de una noche descuenta los cupos de grupos por categoría y controla la salida al día siguiente.

Seleccionar una celda para reemplazar su valor. Enter pasa a la fecha siguiente, Escape cancela la celda y Descartar elimina el lote sin escribir. La revisión identifica cada habitación, noche y valor que cambiará. Una mezcla de importes se muestra como rango. El asterisco indica una unidad sin importe dentro de una categoría con precio. Las fechas anteriores son de consulta desde el inicio del mes previo según el huso horario del hotel. El inventario histórico no se reconstruye con el estado físico de hoy.

La cantidad asignada para venta indica cuántas unidades visibles están sin cierre, incluidas las ocupadas. Se administra con los cierres de venta existentes. Conservar las abiertas primero evita rotaciones innecesarias. Restablecer abre las seleccionadas para esas fechas, sin cambiar reservas, mantenimiento ni cupos grupales. No permite sobreventa ni equivale a inventario libre. El cupo diario del plan es un tope propio. Cerrar el plan afecta a todas sus categorías en las fechas elegidas y mantiene los demás planes y la base.

Desde Tarifas base se elige una categoría, se cargan precios por día de la semana y restricciones simultáneas, o se copia un intervalo. Para copiar otra categoría, sus unidades deben coincidir en precios y condiciones. Los días sin marcar se conservan. Los precios de referencia se mantienen aparte. Copiar un plan abre una propuesta inactiva sin el código promocional original. Desactivar desde Editar conserva el histórico.

## Alcance y comprobaciones del 17 de diciembre de 2026

- Base compartida y permisos existentes por propiedad. La edición requiere propietario, gerente o revenue y las políticas del servidor. Los módulos de distribución y venta directa mantienen sus propios permisos. Sin migraciones, activaciones ni modificaciones en producción.
- Comprobaciones locales de precios, combinaciones de restricciones, intervalos, historial, copia, filtros, teclado, plan cerrado, descarte y rechazo de una lectura desactualizada. Interfaz en Chromium con datos simulados y anchos de 390, 768, 1280 y 1315 píxeles. Pruebas de reglas en scripts/test-rate-workspace.mjs.
- Comprobación independiente con transacción revertida en la base de staging. Actualización de precio y restricciones, historial de tarifa base, cierre de plan y lectura denegada a un usuario sin membresías. El operador de prueba tiene acceso a las dos propiedades, por lo que no demuestra el aislamiento de dos operadores con membresías separadas.
- Pendiente de validación integral con sesiones reales de cada perfil, motor directo y distribución. El historial existente cubre las tarifas base y sus restricciones. El control de cambios de la matriz relee antes de guardar, sin bloqueo transaccional entre esa lectura y la escritura.

## Comparación con Cloudbeds

Se consultaron la [matriz nueva](https://myfrontdesk.cloudbeds.com/hc/es/articles/55657843951643), la [guía de la matriz](https://myfrontdesk.cloudbeds.com/hc/es/articles/221693948), las [tarifas base](https://myfrontdesk.cloudbeds.com/hc/es/articles/222397807), las [restricciones de estadía](https://myfrontdesk.cloudbeds.com/hc/es/articles/231541807), los [bloqueos](https://myfrontdesk.cloudbeds.com/hc/es/articles/360045697914) y los [planes y paquetes](https://myfrontdesk.cloudbeds.com/hc/es/articles/217997498).

Hay diferencias deliberadas de identidad visual, revisión previa, conservación de fechas no seleccionadas, límites físicos y acceso por propiedad. No hay paridad en sobreventa, cupos independientes por noche del plan, derivación entre planes encadenados, corte por hora de última reserva, matriz multipropiedad, eliminación con desvinculación de canales ni actualización masiva simultánea de varios planes. La anticipación se configura por plan en días. No presentar las integraciones como verificadas.
