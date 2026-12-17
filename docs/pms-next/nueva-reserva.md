# Nueva reserva en recepción

## Flujo de staging

1. Origen, fechas, adultos, menores y código opcional. La referencia externa se conserva por separado.
2. Elegir hasta cinco habitaciones y distribuir los huéspedes. Consultar el precio por estadía y asignar la tarifa de cada habitación. La consulta por noche conserva las sugerencias de estadía dividida como orientación.
3. Identificar al titular, elegir estado y registrar servicios compatibles. El folio de la primera habitación recibe los cargos iniciales.
4. Revisar habitación, plan, impuestos, política y total. Crear no cobra. Al confirmar, se vuelven a verificar los planes y cupos.

## Tarifas

Desde Tarifas, en Planes, una plantilla crea un borrador inactivo. Las tarifas previas sin código quedan sugeridas. Para un descuento desde tres noches, configurar mínimo 3, porcentaje −20, vigencia, categorías y aplicación automática. En cuatro noches se descuentan las cuatro. No se aplica por debajo del mínimo. Los menores cuentan para la ocupación sin distinción de edad en las tarifas.

La automática solo reduce el precio sin asociar una política especial. Una elección expresa de base se respeta. Los planes manuales se despliegan aparte. Un código con una sola coincidencia sin política especial se preselecciona. Un plan con política específica exige selección y la política se comparte en toda la reserva. No se acumulan planes con descuentos manuales. Presupuestos conservan sus precios. El modo de recepción no cambia la publicación de planes activos en el motor habilitado.

## Pendiente antes de publicar en producción

- [ ] QA manual de recorridos, vuelta entre pasos, restauración de borradores, móvil y teclado.
- [ ] Verificar dos recepcionistas compitiendo por el último cupo y la conciliación de folios con impuestos y pagos.
- [ ] Probar el motor directo, las promociones con código y las modificaciones posteriores. No se habilitan cambios de fechas o habitación que invaliden un plan contratado.
- [ ] Validar precios y políticas reales con el hotel. Sin activación automática de plantillas.
