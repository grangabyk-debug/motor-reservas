# Enlaces del motor de reservas

18 de diciembre de 2026 · Staging

## Uso

En Motor de reservas → Enlaces, elegí las fechas o dejalas libres. Ajustá la ocupación, la categoría y el plan. También podés usar Crear enlace en Tarifas y disponibilidad → Planes y paquetes. Se abre el motor de la misma propiedad con el plan elegido. La acción aparece con permiso para ambos módulos y con un plan activo que todavía no venció.

El resumen acompaña las elecciones. Copiá la dirección o el botón HTML para insertar en una página. La vista previa es privada, sin búsqueda de disponibilidad, evento público ni posibilidad de reservar. Si el motor está pausado se puede preparar el enlace sin reactivarlo. Para crear el primer enlace se necesita guardar la identidad del motor.

Los planes con promoción completan el código. Cualquier persona con la dirección puede verlo. Compartilo solo con los destinatarios previstos. En hoteles con adultos y menores, el huésped completa las edades al consultar. Nunca incluyas nombres, teléfonos, documentos ni información de pago en la dirección.

## Comportamiento

- Con Starter y Motor vigentes, el personal autorizado usa el generador sin depender de Sitio web. Solo se consultan los planes activos de la propiedad con los permisos existentes. No hay tablas, claves, escrituras, automatizaciones ni servicios nuevos.
- La ruta interna usa direct_tab=links y, opcionalmente, plan. El motor resuelve el identificador contra el catálogo autorizado del hotel. Si venció o no pertenece a ese catálogo, se exige otra selección.
- La ruta pública admite check_in y check_out, guests o adults y kids, room_type, rate_plan y promo. Se conservan checkIn y checkOut. El valor base prioriza la tarifa estándar. En enlaces con plan y fechas libres, nights, lead y from sugieren una estadía según el mínimo de noches, la anticipación y el inicio de vigencia. Se recalcula al abrir el enlace y se puede editar. Una búsqueda sin restricciones conserva el orden habitual.
- La consulta devuelve solo las ofertas que permite el motor. La selección del enlace se aplica sobre esos resultados. Las demás categorías aparecen como alternativas. Si la selección no tiene cupo se informa al huésped y se le permite revisar otras opciones.
- El precio, la capacidad, los cierres, la vigencia, las políticas y la disponibilidad siguen sujetos a validación del motor en la búsqueda y la confirmación. El enlace no garantiza tarifa ni reserva. El enlace no se acorta ni envía automáticamente.
- Referencia funcional de [Cloudbeds para enlaces de reservas](https://myfrontdesk.cloudbeds.com/hc/es/articles/115004684433). Los parámetros del PMS pertenecen a Habitación Llena.

## Control y reversión

Ejecutar node --test scripts/test-direct-booking-links.mjs y npm run build. Verificar acceso desde Tarifas y desde el motor, fechas inválidas, código visible, menores, plan sin cupo, volver a todas las tarifas y ausencia de acceso sin el adicional. Probar solo con datos controlados. No confirmar reservas. Para revertir, restaurar el despliegue anterior de staging. No hay migración.
