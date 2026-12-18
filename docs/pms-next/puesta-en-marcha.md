# Puesta en marcha

El asistente agrupa las siete verificaciones del PMS en cinco etapas. El avance se deriva de los datos guardados por hotel. Cambiar de etapa nunca confirma una tarea. La importación CSV y los planes son opcionales. Completar esta guía no abre canales ni publica inventario.

Aplicar primero la migración hl_setup_calendar. La función usa los permisos del solicitante y agrupa las noches por habitación, precio y cierre, con desplazamientos de fecha. El cliente utiliza el cálculo común de tarifas y contrasta la revisión antes de generar precios. La guía y el recordatorio utilizan la misma lectura. Cuando hay una falla de tarifas se puede continuar con las demás etapas. La generación y la finalización requieren una revisión válida.

Ejecutar node --test scripts/test-setup*.mjs scripts/test-discard-navigation.mjs. Probar lectura parcial, reintento, cambio de pestaña y navegación de regreso desde configuración. Verificar que una propiedad sin membresía no devuelve noches.
