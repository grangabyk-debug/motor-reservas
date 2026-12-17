# Punto 15 · Experiencia de Habitación Llena
17 de diciembre de 2026 · Staging

Las marcas indican implementación, no QA. Base y adicionales comparten la misma interfaz. Los permisos se evalúan por usuario y propiedad.

## Landing y acceso
- [x] Ordenar navegación, portada, recorrido del producto, tipos de alojamiento, personas, plan, ayuda y preguntas. Conservar anclas, vías de contacto y cotización en curso.
- [x] Dar protagonismo a hosterías y cabañas, con fotos ilustrativas y créditos. Mantener los retratos de Gabriel y Vanina con su aclaración.
- [x] Unificar encabezado comercial, tipografía, márgenes y acciones. Eliminar ornamentos de IA y reducir la cantidad de llamadas a la acción por sección.
- [x] Usar la misma fuente de precios del punto 14. Motor directo independiente y once adicionales. No presentar integraciones pendientes como disponibles.
- [x] Acceso de dos columnas en escritorio, formulario prioritario en móvil. Mantener recuperación, visualización de contraseña, correo recordado y retorno seguro.

## Navegación y operación
- [x] Identificar sección activa en escritorio, accesos compactos y móvil. Corregir la selección de subáreas y permitir cerrar el menú móvil con Escape.
- [x] Incorporar salto al contenido y foco visible. Mantener accesos de teclado y áreas según rol.
- [x] Buscar secciones habilitadas, huéspedes, reservas y habitaciones. Flechas, Enter, Escape, cierre táctil y retorno de foco. No conservar resultados de otro hotel.
- [x] Unificar barra superior, menú, contraste, iconos, radios y estados de interacción en ambos temas. Conservar señales de alerta y acción principal.
- [x] Evitar consultas obsoletas al escribir. Evitar animaciones innecesarias, cargar los medios secundarios bajo demanda y respetar movimiento reducido.

## Controles técnicos
- [x] Comprobar estructura JSX y mapa del PMS. Los tests de catálogo, propuestas, menú y acceso suman 40 verificaciones automáticas.
- [x] Mantener el cotizador y el chat comercial en la misma línea visual. Conservar cálculo, selección, condiciones y enlaces de demo.
- [x] Sincronizar el reloj al volver a la pestaña y evitar actualizaciones del reloj en segundo plano. Las notificaciones siguen su circuito habitual.

## Pendiente de QA manual · punto 16
- [ ] Probar a 320, 390, 768, 1024 y 1440 px, zoom de 200 %, teclado, lector de pantalla, contraste en los dos temas y conexión lenta.
- [ ] Comprobar fotos, carga alternativa, enlaces y video. Probar demo, asesoría y cotización conservada, altas y acceso con credenciales válidas e inválidas.
- [ ] Verificar vencimiento y recuperación de sesión, cambio de hotel, cierre desde móvil, roles personalizados y usuario con dos propiedades. Revisar aislamiento en resultados, notificaciones y enlaces profundos.
- [ ] Recorrer las 37 vistas. Revisar títulos, botones, filtros, tablas, formularios, vacíos, errores, modales, cambios sin guardar y estados de carga. Comprobar Planning, acciones del folio y alertas en tiempo real.
- [ ] Medir tiempos y consumo, revisar desbordes y regresiones por módulo antes de publicar en producción.
