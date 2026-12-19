# Starter · QA visual de la entrega 4

19 de diciembre de 2026 · Rama staging · Revisión del despliegue aecb008 con un perfil propietario del plan Starter.

Se cargaron las 28 vistas habilitadas y se revisaron sus pantallas iniciales en Opera, con ventanas de 1024 y 1314 px de ancho y 645 px de alto según la etapa del recorrido. No se generaron reservas, pagos, invitaciones ni mensajes. Sin datos personales ni capturas de las cuentas en este registro.

| Vistas revisadas | Hallazgo y ajuste |
| --- | --- |
| Dashboard, Reservas, Informes de recepción | Las etiquetas largas se superponían y algunos contadores repetían el total. La actividad se organiza por el ancho del panel. En pantallas angostas las acciones quedan junto a cada reserva. Se revisaron los filtros activos y la entrada a la copia de turno. |
| Huéspedes, Conversaciones, Peticiones | Se alineó la búsqueda, se le dio espacio al selector de canales y se redujeron los indicadores en cero. La lista de peticiones se conserva aun sin alertas. |
| Cotizaciones, Grupos, Control diario | Se normalizaron fechas y el estado de aceptación. El selector de grupo comparte la fila con la acción de alta si hay espacio. |
| Caja diaria, Finanzas | Se reforzó el contraste de importes en modo claro y se normalizó la fecha de entrada en reservas recientes. Los cálculos y cierres se mantienen. |
| Housekeeping, Inventario, Mantenimiento | El menú de acciones se despliega dentro de la ventana. Se unificaron los botones de inventario y se reemplazaron las seis columnas vacías por un mensaje cuando no hay órdenes. |
| Control operativo, Equipo | Se aclaró qué hace la automatización de limpieza. Se mejoró la lectura del nivel de acceso. No se habilitaron reglas ni se cambiaron roles. |
| Tarifas y disponibilidad, Planning, Informes, Actividad | Se revisaron cabecera, pestañas, controles y tablas. Las matrices conservan desplazamiento horizontal propio. |
| Configuración, Servicios y extras, Integraciones | Se redujo el énfasis de Guardado sin cambios. Se dejó el requisito de cada integración en su tarjeta, sin rótulo de inclusión general. |
| Puesta en marcha, Multipropiedad, Mi suscripción | Se distinguió la propiedad activa de las opciones para cambiar de hotel y se ajustó la barra lateral en pantallas bajas. |
| Ayuda, Soporte | Se agregaron indicaciones de turno y se quitaron textos internos. Se ajustaron campos y acciones de contacto. |

## Verificación complementaria

En Chromium aislado con datos sintéticos se revisaron las variantes de actividad con y sin reservas entre 320 y 1440 px y los componentes de navegación móvil, avisos y copia de turno entre 320 y 640 px. Los casos de posición del menú cubren la última fila y bordes de pantalla. El PDF de prueba usó 66 habitaciones ficticias.

La prueba se limita a la presentación y los controles del plan. Quedan fuera del recorrido los flujos que cambian datos, cada combinación de permisos, la impresión física y la entrega de avisos en equipos móviles reales. Los avisos requieren el PMS abierto y el dispositivo sin suspensión. Una copia descargada refleja el momento de generación y no se actualiza sin conexión.

## Segunda pasada

En el despliegue 7b66d47 se abrieron de nuevo Dashboard, Peticiones, Conversaciones, Configuración, Housekeeping, Equipo, Mantenimiento e Informes de recepción. Se comprobó la nueva posición de los controles, el acceso al PDF y la lectura de los estados. En Dashboard, la barra de ayuda coincidía con el total de la lista a 645 px de alto. Se acercó el pie a las filas y se retiró cuando no hay registros. En Mantenimiento se mejoró la lectura del estado vacío y se agregó el filtro Abiertas junto a Cerradas y Todas.

El menú de acciones se probó con Enter, Tab y Escape en una presentación aislada de los controles a 320, 390, 640, 1024 y 1314 px de ancho. Las pruebas no ejecutaron acciones sobre reservas.
