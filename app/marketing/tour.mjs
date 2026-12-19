// Recorridos públicos. Las imágenes son de demostración y no consultan hoteles.
export const photos={
 cabanas:[23999340,"Cabañas de madera al pie de un bosque"],
 hosterias:[5029310,"Patio de una hostería pequeña con pileta y árboles"],
 hostels:[35165103,"Dormitorio compartido de un hostel con camas de madera"],
 recepcion:[3771110,"Campanilla de bronce sobre el mostrador de recepción"],
 lago:["1791651764279-6631f3a5b9e2","Alojamiento de madera junto a un lago entre los pinos"]
}
export function photoUrl(key,w=1400){
 const [id]=photos[key]
 return typeof id==="number"?"https://images.pexels.com/photos/"+id+"/pexels-photo-"+id+".jpeg?auto=compress&cs=tinysrgb&w="+w:"https://images.unsplash.com/photo-"+id+"?auto=format&fit=crop&q=82&w="+w
}
export const screens={
 copia:["Copia de turno","Opciones para descargar el PDF del día","","copia"],
 turno:["El panel del turno","Llegadas, salidas y habitaciones de hoy","Al tomar el turno, revisá quién llega y qué salidas tienen saldo pendiente. Abrí la reserva desde la lista para consultar el detalle.","turno"],
 planning:["Planning","Buscá un lugar para la próxima reserva","Consultá la ocupación por habitación y fecha. Si alguien pide una noche más, revisá la disponibilidad antes de extender la estadía.","planning-demo-v3"],
 reservas:["Reservas","Una ficha para cada estadía","Buscá por huésped, número o correo. Consultá fechas, habitaciones asignadas y origen, y dejá una nota para el próximo turno.","reservations-demo-v3"],
 recepcion:["Recepción","Prepará las llegadas del día","Desde los informes de recepción, consultá los ingresos y las salidas. Revisá los desayunos incluidos y los que quedan por confirmar.","reception-demo-v3"],
 limpieza:["Limpieza","¿Ya se puede entregar la llave?","El equipo de limpieza actualiza el estado de cada habitación. Recepción puede ver qué unidades siguen sucias, cuáles están limpias y cuáles ya se inspeccionaron.","housekeeping-demo-v3"],
 caja:["Caja y cobros","Del anticipo al cierre de caja","Revisá los cargos y los pagos en el folio. Al cerrar el turno, compará los movimientos registrados con el efectivo contado.","finance-demo-v3"],
 tarifas:["Tarifas","Prepará los próximos fines de semana","Revisá el precio y las restricciones por fecha y categoría. Podés ajustar la estadía mínima o cerrar la venta para un período.","rates-demo-v3"],
 informes:["Informes","Compará períodos con datos de tu hotel","Consultá la ocupación, la tarifa diaria promedio y el ingreso por habitación disponible. Revisá el rendimiento por categoría y canal.","reports-demo-v3"]
}
export const products={
 recepcion:["Recepción","De la primera llegada al cierre de caja","Seguí un turno de recepción en imágenes. Revisá la lista del día, encontrá cada reserva, coordiná la limpieza y controlá el saldo antes de la salida.",["turno","planning","reservas","limpieza","caja","recepcion"]],
 reservas:["Planning y reservas","Encontrá una habitación disponible en el momento","Desde la primera consulta hasta un cambio de fechas, trabajá con el calendario, la ficha de la reserva y las tarifas del alojamiento.",["planning","reservas","tarifas"]],
 tarifas:["Tarifas y disponibilidad","Cada fecha tiene su precio","Definí las condiciones de estadía por categoría, revisá la ocupación y compará cómo rindieron las fechas que te interesan.",["tarifas","planning","informes"]],
 limpieza:["Limpieza y mantenimiento","De la salida del huésped a la habitación lista","Repartí el trabajo de limpieza y revisá qué unidades necesitan atención. Cuando algo se rompe, registrá una orden y asigná un responsable.",["limpieza","turno","planning"]],
 caja:["Caja y finanzas","Las cuentas claras en cada cambio de turno","Registrá señas y pagos, consultá los cargos de cada reserva y entregá la caja con los movimientos del turno a la vista.",["caja","reservas","informes"]],
 informes:["Informes","Los números detrás de la ocupación","Elegí un período, revisá los resultados y volvé al detalle de las reservas. Cada informe corresponde al alojamiento que tenés abierto.",["informes","recepcion","caja"]]
}
export const lodging={
 cabanas:["Cabañas","Cada cabaña, con su propio calendario","Cuando una familia reserva varias unidades, reunilas en una misma reserva. El equipo puede revisar qué cabaña se libera primero y cuál sigue ocupada.",["planning","limpieza","caja"]],
 hosterias:["Hosterías y posadas","Del desayuno a la última llegada","Revisá los desayunos de la mañana, las salidas previstas y los pedidos que recibió el equipo. Dejá las novedades de cada estadía para el próximo turno.",["recepcion","turno","limpieza"]],
 hostels:["Hostels","Coordiná los ingresos de cada grupo","Organizá las reservas por habitación, identificá a los integrantes de un grupo y registrá sus pagos. Si vendés camas individuales, consultanos antes de contratar para revisar tu configuración.",["reservas","planning","caja"]],
 hoteles:["Hoteles independientes","Una misma agenda para todo el hotel","Cada integrante entra con su usuario y sus permisos. Recepción consulta las llegadas, limpieza actualiza los estados y administración revisa la caja.",["turno","tarifas","informes"]]
}
export const route=(key)=>"/"+(lodging[key]?"alojamientos/":"producto/")+key
export const faq=[
 ["¿Qué incluye Starter?","Reservas, presupuestos, grupos, recepción, tarifas, caja, limpieza, mantenimiento, inventario, compras e informes. También incluye la gestión de huéspedes, servicios y permisos del equipo."],
 ["¿Puedo traer mis reservas de otro sistema?","Desde Puesta en marcha podés importar reservas futuras con un archivo CSV. Antes de cargarlo, revisá cómo se corresponden las habitaciones y los datos de cada reserva."],
 ["¿Necesito contratar el motor de reservas?","Podés registrar las reservas que recibís por teléfono, correo o mostrador con Starter. El motor para recibir reservas desde un enlace público es un adicional en validación, independiente del sitio web."],
 ["¿Qué pasa si se corta internet?","El sistema funciona en línea. Antes del turno podés guardar un PDF con las llegadas, salidas, alojados y tareas de limpieza. La copia refleja el momento de descarga y no permite hacer cambios."],
 ["¿El sistema emite facturas o sincroniza con canales externos?","El registro de cobros está incluido. La facturación electrónica con ARCA y Channel Manager son adicionales en validación. Su disponibilidad se confirma antes de la contratación."],
 ["¿Cómo se calcula el precio?","El abono depende de la cantidad de habitaciones. Para más de 30, preparamos una propuesta a medida. Podés sumar módulos opcionales y ver el costo estimado en Precios."],
 ["¿Puedo probarlo con mi equipo?","Pedí una demostración y contanos qué tareas querés revisar. Coordinar una reunión o pedir una propuesta no genera un cobro."]
]

// Cada recorrido ilustra una única situación, de principio a fin.
export const examples={
 cabanas:[
  "Una familia pide dos cabañas para el mismo fin de semana. Revisá las fechas de las dos unidades en el Planning y reunilas en una reserva.",
  "El domingo una cabaña se libera temprano. Podés priorizar su limpieza y consultar si ya se puede entregar, aunque la otra siga ocupada.",
  "Antes de despedir al grupo, abrí el folio de la reserva y revisá qué pagos se registraron y qué servicios quedan por cobrar."
 ],
 hosterias:[
  "Antes de abrir el comedor, consultá el informe de desayunos del día. Separá los incluidos en la estadía de los que todavía requieren confirmación.",
  "Si la misma persona atiende el desayuno y el mostrador, le sirve tener las salidas pendientes a mano. Desde el panel puede abrir cada reserva.",
  "Al liberar una habitación, revisá su estado con el equipo de limpieza. Si hay una reparación, registrala en Mantenimiento para que el siguiente turno pueda seguirla."
 ],
 hostels:[
  "Si llega una delegación, agrupá las habitaciones y revisá quiénes integran la reserva. Podés registrar los ingresos por habitación, aunque el grupo llegue en distintos horarios.",
  "Contrastá las fechas de las habitaciones asignadas antes de aceptar una extensión. El calendario permite ver si otra reserva empieza el día de la salida.",
  "Si el coordinador ya dejó una seña, revisá el folio antes de registrar el saldo. Así evitás volver a pedir un importe que ya se pagó."
 ],
 hoteles:[
  "Empezá por las salidas que quedan pendientes. Desde el panel, el equipo puede abrir la ficha de cada estadía antes de recibir a las próximas familias.",
  "Si la ocupación crece para el próximo fin de semana, revisá la disponibilidad por categoría y las condiciones de estadía de esas fechas.",
  "Después del fin de semana, compará la ocupación y la tarifa promedio con otro período. El ingreso por habitación disponible te permite mirar los dos resultados juntos."
 ],
 reservas:[null,
  "Si la consulta llega por teléfono, buscá primero al huésped. Confirmá las fechas, la cantidad de personas y la habitación antes de registrar la reserva. Si todavía está decidiendo, prepará un presupuesto.",
  "Al convertir el presupuesto, volvé a confirmar la disponibilidad y revisá el precio para las fechas elegidas. Si la familia cambia el día de llegada, consultá las restricciones del nuevo período."
 ],
 tarifas:[null,
  "Antes de ajustar un fin de semana largo, mirá qué categorías tienen lugar y dónde hay bloqueos. Revisá también las noches anteriores y posteriores.",
  "Compará con un período similar. Si cambió la tarifa promedio, revisá qué categorías se vendieron y cuál fue la ocupación antes de definir el siguiente ajuste."
 ],
 limpieza:[null,
  "Si hay dos salidas y una familia llega temprano, identificá la unidad que se necesita primero. Desde Recepción podés consultar qué habitación corresponde a cada ingreso.",
  "Una reparación puede cruzarse con una estadía futura. Revisá el calendario y, si hace falta retirar la habitación de la venta, controlá el bloqueo para esas fechas."
 ],
 caja:[null,
  "Al recibir una seña, registrá el pago en la reserva que corresponde. Antes del ingreso, verificá la imputación y el saldo pendiente en el folio.",
  "Al final del turno, compará el efectivo contado con lo registrado en caja. Para analizar el mes, revisá por separado los resultados de alojamiento y la ocupación."
 ],
 informes:[null,
  "Para organizar la mañana, revisá las llegadas, salidas y los desayunos. Elegí la fecha que necesitás y compartí con el equipo únicamente el listado correspondiente.",
  "Una reserva con saldo pendiente puede figurar en la ocupación del día. Revisá los movimientos de caja para saber qué se cobró efectivamente."
 ]
}
