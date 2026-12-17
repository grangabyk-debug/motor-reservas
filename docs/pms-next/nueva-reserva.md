# Nueva reserva en recepción

## Flujo de staging

1. Origen, fechas, adultos, menores y código opcional. La referencia externa se conserva por separado.
2. Elegir hasta cinco habitaciones y distribuir los huéspedes. Consultar el precio por estadía y asignar la tarifa de cada habitación. Cuando no hay disponibilidad continua suficiente, se pueden elegir dos tramos en Estadía. La búsqueda contempla un cambio, hasta 30 noches y 250 habitaciones, con todos los huéspedes en una unidad por tramo. Se crean dos reservas a tarifa base en una transacción. Comparten una referencia en notas y conservan folios independientes. Los cobros, check-in, cancelaciones y cambios posteriores se administran por separado. Sin códigos, presupuestos, descuentos ni extras iniciales para esta modalidad.
3. Identificar al titular, elegir estado y registrar servicios compatibles. El folio de la primera habitación recibe los cargos iniciales.
4. Revisar habitación, plan, impuestos, política y total. Crear no cobra. Al confirmar, se vuelven a verificar los planes y cupos.

## Tarifas

Desde Tarifas, en Planes y paquetes, una plantilla crea un borrador inactivo. Las tarifas previas sin código quedan sugeridas. Para un descuento desde tres noches, configurar mínimo 3, porcentaje −20, vigencia, categorías y aplicación automática. En cuatro noches se descuentan las cuatro. No se aplica por debajo del mínimo. En recepción se carga la edad de cada menor en años cumplidos al ingresar. Propietarios y gerencia pueden configurar el límite en Tarifas y disponibilidad → Ocupación y adicionales. El valor inicial incluye los 3 años. Un menor por adulto puede compartir cama sin cargo. Se conservan la cantidad real de pasajeros y las edades en la reserva. Los demás menores ocupan plaza y se cotizan como adultos. Esta regla no altera el motor público ni los presupuestos anteriores.

La automática solo reduce el precio sin asociar una política especial. Una elección expresa de base se respeta. Los planes manuales se despliegan aparte. Un código con una sola coincidencia sin política especial se preselecciona. Un plan con política específica exige selección y la política se comparte en toda la reserva. No se acumulan planes con descuentos manuales. Presupuestos conservan sus precios. El modo de recepción no cambia la publicación de planes activos en el motor habilitado.

## Controles de staging

- Crear y actualizar planes requiere permisos de columna para application_mode y las políticas existentes de propietario, gerente o responsable de tarifas en el hotel.
- El editor permite elegir vigencia, anticipación, estadía, ocupación y política. La simulación es orientativa.
- La nueva reserva resume fechas, habitaciones, planes, servicios e impuestos. El resumen móvil se puede expandir.
- Verificar los modelos con node --test scripts/test-reservation-category-model.mjs scripts/test-reception-offers.mjs.

## Pendiente antes de publicar en producción

- [ ] QA manual de recorridos, vuelta entre pasos, restauración de borradores, móvil y teclado.
- [ ] Verificar dos recepcionistas compitiendo por el último cupo y la conciliación de folios con impuestos y pagos.
- [ ] Probar el motor directo, las promociones con código y las modificaciones posteriores. No se habilitan cambios de fechas o habitación que invaliden un plan contratado.
- [ ] Validar precios y políticas reales con el hotel. Sin activación automática de plantillas.

## Revisión de recepción

La sugerencia busca una habitación de capacidad exacta o la combinación exacta con menos habitaciones, en el orden de categorías, pisos y unidades de Planning. Para grupos de cuatro o más que necesitan combinar unidades se indica si sobran plazas. Para dos o tres personas una unidad superior en capacidad solo puede elegirse manualmente. Las tarifas de la lista son bases por noche. El plan se vuelve a cotizar al cambiar la selección y antes de guardar. Las plantillas de preconfirmación, confirmación y presupuesto incluyen el plan contratado y los menores sin cargo. El correo se revisa desde Enviar por email de la ficha.

Pendientes de revisión posterior en el orden solicitado

- [ ] Tarifas y disponibilidad, restricciones y explicación de conflictos de salida tardía.
- [ ] Paridad entre Planning y ficha para cambiar habitación, dividir y fusionar.
- [ ] Ficha, pre-registro y detalle de pagos con acciones accesibles en pantallas pequeñas.
- [ ] Folios, permisos de anulación, trazabilidad, transferencias de cargos abonados y distribución de importes y facturas por persona o empresa.

## Tarifas y disponibilidad en recepción

- Disponibilidad física muestra unidades libres. Vendibles estima una noche desde la fecha indicada, con precio, restricciones de entrada, estadía y salida y cupos grupales por categoría.
- La política del hotel define quién comparte cama. Por categoría se guarda una regla habitual y temporadas prioritarias sin superposición, plazas incluidas por grupo y precios finales por adulto y menor excedentes. Por defecto quedan inactivos.
- Los adicionales de categoría se suman después de calcular el precio del plan. Un adicional propio del plan reemplaza el de categoría. El régimen de comidas describe qué incluye el precio acordado, sin crear un cargo de servicio.
- El cálculo corresponde a nuevas estadías continuas de recepción a tarifa de calendario o plan. Los presupuestos, tarifas negociadas, tramos y canales externos conservan su circuito.
- Pendiente de QA visual en staging. Probar límites de edad, fechas parciales, propuestas con y sin código, dos habitaciones, coincidencia de confirmación, correo y folio.

## Centro tarifario · segunda revisión en staging

- Matriz por unidad, disponibilidad física, categoría y plan. Las vistas comerciales simulan el precio por noche. La venta se verifica por estadía al cotizar. La información comercial se carga al entrar en la vista, sin consultas por celda.
- Tarifas base concentra precios, períodos nombrados y ocupación. Los diferenciales se calculan al aplicar el intervalo sobre los precios vigentes. No hay vinculación automática a futuro. Las temporadas de ocupación tienen prioridad sobre el intervalo habitual.
- Planes admite cierres por noche y productos de catálogo por noche o plaza y noche. El precio incluye los servicios. La protección mantiene su importe ante descuentos porcentuales. El folio muestra el desglose sin cargos duplicados ni asientos independientes.
- Planning y ficha consultan el precio previsto del movimiento. Se valida el plan vigente para cambios simples. La extensión conserva el importe anterior y agrega sólo nuevas noches. Las modificaciones grupales con planes y las reservas con historial de tramos requieren revisión específica.
- El motor comparte cierres y cálculos del plan. La disponibilidad pública por cantidad total de huéspedes no discrimina edades para las temporadas de ocupación de recepción.
- QA operativo, usuarios de roles distintos, escenarios con facturación y comprobación pública de punta a punta pendientes. Sin cambios de producción.
