# Habitación Llena — Manual interno de diseño y UX
Versión 1.4 · 14/12/2026 · Norma transversal del producto

## 1. Propósito y prioridades
Habitación Llena debe sentirse moderno, profesional, tecnológico, práctico e intuitivo. La tecnología reduce esfuerzo, no agrega complejidad. El usuario debe poder identificar qué hacer, dónde y con qué resultado sin capacitación innecesaria. Prioridad: completar y validar el plan básico antes de ampliar adicionales. Los módulos nuevos heredan esta misma identidad, componentes y patrones. Aplicar conjuntamente AGENTS.md y el contrato multitenant; este manual no modifica permisos ni alcance comercial.

## 2. Identidad visual vigente
Paleta extraída del código existente, no una propuesta de rebranding. En caso de discrepancia entre CSS base y overrides, la referencia efectiva del modo claro es el checkpoint de marca de app/pms-next/page.jsx y los estilos compartidos. Migrar duplicaciones a tokens comunes de manera controlada, sin alterar la identidad visual ni estados existentes.

| Rol | Color | Uso |
|---|---|---|
| Azul marino | #19283E | Inicio del degradado de navegación |
| Azul profundo | #14243A | Final del degradado de navegación |
| Azul tinta de acción | #142338 | Texto sobre dorado |
| Dorado cálido | #FFCF71 | Acción primaria y navegación activa |
| Dorado hover | #FFC15A | Interacción de acción principal |
| Ocre | #92570C | Acento de texto, selección y foco claro |
| Ocre secundario | #A06417 | Acento complementario |
| Fondo general claro | #F5F3EF | Lienzo efectivo |
| Fondos auxiliares | #F7F5F0 / #F0EEE9 | Tokens bg y bg2 |
| Blanco | #FFFFFF | Paneles sólidos y formularios |
| Texto | #19283D | Contenido principal |
| Texto secundario | #58687A | Metadatos y aclaraciones |
| Línea | #DCE1E7 | Divisores y bordes |
| Línea fuerte | #C7D0DA | Bordes de mayor contraste |
| Borde dorado | #D8AC57 | Acción primaria de tarifas |
| Fondo lateral de controles | #22364D | Paneles internos de navegación |
| Texto lateral | #F2F6FC | Navegación sobre azul |

Modo oscuro: conservar los tokens efectivos del tema, incluyendo fondo #070C16, fondo secundario #0B1220, panel #111A2B, texto #EEF4FF, secundario #9AA9BF, dorado de foco #FFCF71. Comprobar contraste en ambos modos; no copiar colores de fondo claro dentro de componentes oscuros. Reutilizar --bg, --bg2, --panel, --panelSolid, --text, --muted, --line, --lineStrong, --accent, --accent2, --green, --red y --gold según su rol. No inventar paletas por hotel ni por módulo. El dorado señala acción o selección, no éxito, deuda o estado de habitación.

### Estados operativos: preservar semántica existente
- Planning (planningLifecycle.module.css): preventa #18D82A; venta #087D1E; check-in #1538E8; in-house #FF7A35; check-out #EF1E25; postventa #929292; no-show #111111. No cambiar estos colores silenciosamente ni usar el dorado para sustituirlos.
- Pagos del Planning (planningPayment.module.css): sin pago #4F5867; parcial #E2AA24; pagado #10B8C8; revisión patrón #9B66E8 / #D9C6F8. Mantener la banda de pago diferenciada del estado de reserva.
- Housekeeping (PlanningCalendarCore.jsx): sucia #D75555; en limpieza #D9902F; limpia #3B82F6; inspeccionada #2D9F62. Preservar correspondencia con el módulo; no confundir limpieza con ocupación.
- Tarifas (rates.module.css): libre #39946B; ocupada/bloqueada #8D99AA; venta cerrada #C95060; sin tarifa/ambigua #CE922E. Conservar colores y leyenda contextual. El significado de los colores pertenece a su dominio, no todos los verdes significan lo mismo. Acompañar con texto, icono o patrón accesible; no depender únicamente del color.

## 3. Sistema de componentes y jerarquía
- Una acción primaria destacada por contexto (sin competir con la acción global Nueva reserva); dorado cálido, texto oscuro, verbo claro. Secundarias neutras, discretas; destructivas diferenciadas, no doradas. No usar flechas decorativas ni iconos ambiguos.
- Priorizar el área de trabajo. Encabezados compactos, sin descripciones repetidas; filtros y preferencias secundarios agrupados, desplegables en su contexto, ayuda mediante información/tooltip con alternativa accesible en táctil. No esconder acciones frecuentes o errores importantes.
- Tipografía Inter con fallbacks actuales. Referencia de pms-visual-system.module.css: cuerpo 15 px, controles 14 px, secundarios 12 px, tabla 13 px; en matrices densas mantener legibilidad y piso de 10 px exigido por el guard. No lograr densidad reduciendo todo a texto ilegible.
- Bordes redondeados moderados: 8–12 px en controles, 12–16 px en paneles (recomendación coherente con código existente, no reemplazar tokens a ciegas). Espaciados consistentes de 4/8/12/16 px. Sombras suaves para jerarquía y flotantes; referencia --hl-surface-shadow: 0 16px 44px rgba(27,39,66,.07). Evitar cajas dentro de cajas, sombras fuertes, gradientes decorativos excesivos y glassmorphism sobre datos densos.
- Reusar PmsIcon, shell, navegación, botones de guardado, toasts, búsqueda, controles de filtros, zoom y orden compartidos donde existan. Antes de crear un componente revisar equivalentes; no duplicar estilos globales ni alterar todos los módulos por un ajuste local.
- Estados vacíos útiles, carga sin saltos, errores recuperables y feedback real. Nunca botones ficticios, éxito prematuro ni ocultar fallos.

## 4. Interacción: directa, moderna y segura
- Click/tap sobre el objeto para abrir su detalle; edición en contexto o panel lateral si evita perder el lugar. Usar modal solo cuando la tarea requiere atención exclusiva o confirmación. Mantener foco, retorno, selección y posición de scroll cuando sea posible.
- Planning como referencia de manipulación directa: arrastrar reservas, extender estadía desde el borde y seleccionar rangos. Mostrar destino/fecha/importe, estados válidos e inválidos, cancelar con Escape, confirmar cambios sensibles y mantener alternativas por teclado y toque. No imponer arrastre si una acción simple es más clara.
- Push/pop: feedback táctil visual suave, hover -1 px y press scale ~.982, transición compartida 170 ms cubic-bezier(.2,.78,.24,1), entradas de paneles ~200 ms según CSS vigente. Animación funcional, no espectáculo; respetar prefers-reduced-motion. Evitar que la animación mueva el objetivo durante una acción o provoque scroll/solapamientos.
- Las acciones que cambian disponibilidad, reservas, precios, dinero o permisos deben conservar validaciones, autorización de servidor, relectura de conflictos, revisión de impacto y guardado confirmado. No sacrificar seguridad por reducir clics. Mostrar antes/después en cambios masivos. Deshacer cuando sea seguro y realmente soportado; no prometerlo si no existe.
- Diferenciar edición no guardada, guardando, guardado y error. Prevenir doble envío y pérdida de cambios; conservar guard de navegación. Preferencias visuales no alteran datos comerciales.

## 5. Coherencia entre pantallas
| Área | Patrón de referencia |
|---|---|
| Dashboard | Información prioritaria de hoy, acciones directas y alertas reales; no saturar con tarjetas. |
| Planning | Calendario protagonista, navegación temporal y zoom, encabezado y habitación fijos, leyenda contextual, movimiento directo. |
| Calendario de tarifas | 30 días cargados, aproximadamente 15 visibles al 100% en escritorio, scroll horizontal, precio exacto accesible, edición por celda/intervalo con revisión. |
| Tarifas base | Mismo orden de habitaciones; referencias de categoría/unidad claramente separadas del calendario comercial. |
| Reservas y huéspedes | Búsqueda y filtros discretos, ficha clara, resumen y acciones según estado y permiso. |
| Housekeeping | Estados reconocibles, habitación y tarea visibles; actualización clara y feedback real. |
| Caja y finanzas | Totales, moneda, saldos y estados inequívocos; revisar cobros y operaciones sensibles. |
| Configuración y puesta en marcha | Secciones claras, guardado coherente, pasos y estado real de avance. |
| Informes y soporte | Filtros y resultados protagonistas, exportación/contexto y mensajes accesibles. |
Orden común categoría por defecto, piso y habitación como alternativas. La preferencia es local por propiedad y compartida entre Planning y las dos pestañas de tarifas; selector mínimo junto al encabezado de habitaciones cuando sea viable. No cambiar el orden por una transición de vista. Mantener 30 días cargados aunque el zoom cambie.

## 6. Accesibilidad, rendimiento y dispositivos
- Verificar notebook 1280×720, escritorio, tablet y móvil; son tamaños objetivo de QA, no tamaños de pantalla exclusivos. Priorizar superficie de trabajo y evitar scroll global horizontal; permitir desplazamiento interno intencional en matrices.
- Controles compactos con área táctil suficiente (objetivo 44×44 CSS px en móvil donde sea viable), etiquetas accesibles y foco visible; no confundir icono pequeño con zona clicable pequeña. Menús deben abrir sin quedar recortados por overflow o debajo de cabeceras; Escape y retorno de foco en flotantes.
- Contraste objetivo WCAG AA: 4.5:1 texto normal, 3:1 texto grande y elementos gráficos funcionales según corresponda. No se afirma que la interfaz actual cumpla íntegramente; comprobar durante QA. Teclado, lectores de pantalla, zoom del navegador y estados de carga/error.
- No cargar datos ni ejecutar mutaciones innecesarias por cambios de zoom, orden o filtros visuales. Evitar renders pesados y animaciones que traben el trabajo. No exponer datos de otro tenant ni degradar Base al habilitar módulos.

## 7. Checklist obligatorio de aceptación por área
1. ¿Se entiende la tarea principal en pocos segundos? ¿Se puede completar sin capacitación innecesaria?
2. ¿Se eliminaron controles redundantes sin ocultar funciones necesarias? ¿Se mantiene una jerarquía clara y espacio útil?
3. ¿Respeta azul/dorado, tipografía, iconos, componentes compartidos y semántica de estados, en claro y oscuro?
4. ¿Navegación, orden, filtros, edición, retorno y feedback coinciden con las otras áreas?
5. ¿Acciones directas tienen validaciones y alternativa teclado/táctil? ¿Se preservan permisos y guardado real?
6. ¿Funciona en notebook, escritorio y móvil sin solapamientos, recortes ni problemas de contraste? ¿Responde fluidamente?
7. ¿Se probaron éxito, error, vacío, carga, permisos y cambios sin guardar? ¿Todos los hoteles con el mismo plan y rol tienen las mismas capacidades?
8. ¿Se revisó código, guard visual, pruebas automáticas y comportamiento real en entorno autorizado? ¿Se documentaron pruebas no realizadas? Una captura o build no certifica por sí solo el circuito funcional.
No cerrar el básico como 100% hasta completar la revisión de sus 19 áreas con evidencia funcional. Adicionales deben extender la base sin sustituirla.

## 8. Fuentes técnicas y mantenimiento
- app/pms-next/page.jsx (checkpoint de marca, overrides de navegación y acciones)
- app/pms-next/pms-next.module.css, pms-visual-system.module.css (tokens, tipografía, interacción)
- app/pms-next/components/shell/pmsGlassShell.module.css, CompactResponsiveStyles.jsx (shell, responsive)
- app/pms-next/features/planning/planningControls.module.css, planningCanvas.module.css, planningLifecycle.module.css, planningPayment.module.css, PlanningCalendarCore.jsx
- app/pms-next/features/rates/rates.module.css, RateMatrixView.jsx, rateViewport.mjs
- app/pms-next/core/roomOrder.js, useRoomViewOrder.js y RoomOrderSelect.jsx
- AGENTS.md, docs/pms-next/multitenant-product-contract.md, docs/PLAN-BASICO.md, docs/ENTORNOS-Y-RELEASES.md.
Actualizar este manual cuando se apruebe un cambio de identidad o patrón transversal. No sustituye las reglas de producto, seguridad y release. No es una certificación de implementación completa; las metas de UX y accesibilidad son criterios de aceptación futuros.

## Guía contextual de puesta en marcha
En modo guiado usar una acción siguiente claramente destacada (anillo dorado estático, sin parpadeo) y una instrucción breve. Incluir identidad, preferencias, impuestos, pisos, tipos, habitaciones, calendario, equipo y finalización. Respetar validación y estados deshabilitados; no forzar avances que impidan cargar múltiples registros. Fuera de puesta en marcha no mostrar el resaltado especial. La tarifa base de categoría se ingresa una vez; calendario comercial se genera desde puesta en marcha y mantiene desde Tarifas y disponibilidad.

## Menús flotantes de sesión y acciones contextuales
Los portales del PMS deben heredar la tipografía, tokens y tema del contenedor del PMS (no del body público). Mantener filas compactas, iconos compartidos, alineación con el disparador y márgenes seguros en viewport. Evitar tooltips nativos redundantes sobre controles que abren un menú. El cierre de sesión conserva su acción explícita; no se ejecuta al pasar el cursor.

## Botones secundarios comunes
Las acciones de navegación entre módulos y recuperación de errores deben utilizar un control secundario del sistema (pmsAction.module.css), con fondo de panel, borde neutro, Inter y foco visible. No usar botones HTML con apariencia nativa. El sistema visual incorpora una base de especificidad cero para botones de texto sin clase ni estilo; los controles especializados conservan sus reglas propias. El dorado sólido se reserva para la acción principal del contexto.


## Encabezados únicos, densidad y contraste contextual (14/12/2026)
- El título que ya figura en la cabecera fija del PMS es suficiente. No repetirlo como título de workspace ni añadir una segunda descripción genérica. Los títulos de secciones internas sí deben distinguir su contenido.
- Agrupar solapas, estado y acciones de ayuda en una misma fila cuando haya ancho disponible. Usar una segunda fila sólo si hace falta por responsive; evitar cabeceras vacías o filas con una única acción alineada al extremo. Priorizar mostrar contenido operativo a zoom 100%, especialmente en notebook de 1280×720.
- En superficies oscuras dentro de un workspace claro, redefinir localmente tokens de texto principal y secundario según el fondo; un color heredado del tema general no basta porque los estilos globales pueden aplicarlo directamente a h1/h2/h3. Comprobar los colores efectivos, no sólo los declarados, en ambos temas y con los extremos de gradientes. Mantener al menos 4.5:1 para texto normal.
- Evitar duplicar controles que hacen exactamente lo mismo: un único icono de información con nombre accesible y foco visible por tarjeta; conservar acción comercial independiente y operativa. Alinear nombre, icono, precio y acciones entre tarjetas sin reducir la legibilidad.
- Revisar este manual y las capturas reales antes de publicar cualquier cambio visual. Agregar guardas de regresión de código y contraste donde sea viable; distinguir verificaciones calculadas, captura real y pruebas de interacción. No alterar permisos, precios ni alcance comercial por ajustes de presentación.

## Patrón común de solapas y tarjetas Starter
- Adoptar data-hl-tabs en grupos de navegación internos existentes, con aria-selected, aria-pressed o aria-current según su semántica. Selección dorada suave con texto contrastado; no usar violeta (reservado a IA) ni dorado sólido para navegación. data-hl-tabs="compact" sólo en controles operativos densos; mantener accesibilidad, guard de cambios y navegación real. El patrón se define en pms-visual-system.module.css.
- Mi suscripción: cuatro solapas coherentes, encabezados azul marino compactos con tokens de contraste locales, métricas claras, tarjetas de 12–14 px de radio, icono propio plan_summary (el icono grid de Dashboard no cambia). Usar SubscriptionDesign para encabezados y métricas. Conservar el catálogo aprobado.
- Evitar aplicar tarjetas comerciales a Planning, calendarios de tarifas, listas densas o chat cuando perjudique la operación. Los estados semánticos conservan sus colores. Eliminar visualizaciones decorativas que puedan confundirse con datos financieros (no inventar tendencias).
- Revisar por separado vistas principales, solapas, acciones, modales, estados, temas y responsive. El acceso por URL y la lectura de captura no acreditan acciones de escritura ni todas las solapas. Registrar alcance exacto de QA.

## Jerarquía de workspaces (v1.3)
- No dejar solapas flotando sobre el lienzo. Usar navegación principal contenida (data-hl-tabs="section", azul marino con selección dorada y texto oscuro) para grupos de vistas relacionadas. En niveles internos, usar panel claro/oscuro según tema, borde, selección suave y densidad compacta. Mantener Mi suscripción como referencia aprobada; no reemplazar su navegación.
- Agrupar categorías y acciones relacionadas en una única barra data-hl-bar. No usar una fila de cabecera con una sola acción a la derecha. Filtros, búsqueda y acciones de listas utilizan data-hl-filterbar. Mantener guardados, permisos y navegación sin cambios. En pantallas con subtítulo útil, usar data-hl-hero con colores locales contrastados; no repetir el título fijo.
- Evitar espacios entre niveles: 8–10 px de separación, 16 px de margen horizontal en escritorio, adaptación a móvil. Los indicadores pueden llevar acentos de borde para distinguir categorías sin simular alertas. Fondos azul marino, paneles sólidos y zonas de filtros diferenciadas; no colorear todo de dorado ni introducir gradientes decorativos sobre tablas.
- En Finanzas, pestañas y período comparten una barra incluso durante carga. En Informes, categorías y envíos comparten fila; en Equipo, acceso y navegación comparten franja, búsqueda e invitación comparten controles. En Configuración, formularios agrupados con títulos claros. Mantener matrices operativas y catálogos aprobados.
- Revisar capturas a tamaño real, contraste, acciones y contenido visible. El CSS compartido no sustituye una evaluación de composición por módulo. No declarar perfección ni QA exhaustivo por compilación o captura.

## Contorno permanente de solapas (v1.4)
- Toda solapa o botón de cambio de vista del patrón compartido data-hl-tabs debe tener un borde dorado fino visible sin hover. Usar --hl-tab-outline (#a77b36 en claro, #c5a46a en oscuro; sobre barra azul #c5a46a). Conservar el fondo seleccionado vigente: dorado sólido en navegación principal azul y dorado suave en niveles secundarios. No convertir todas las solapas en acciones primarias.
- Hover refuerza el borde sin modificar tamaño ni desplazar contenido. Foco de teclado independiente y visible; conservar aria-pressed, aria-selected, aria-current y disabled. Aplicar igualmente a las categorías del catálogo de módulos sin cambiar sus dimensiones.
- No extender indiscriminadamente a celdas, acciones destructivas, colores de estados operativos ni navegación lateral. Validar el borde frente a fondos claros y oscuros (objetivo 3:1 para contorno funcional).

## v2.0 — identidad visual editorial y operativa (15/12/2026)
Decisión de Gabriel: referencia funcional Cloudbeds actual (ubicación de acciones, secuencia, relaciones entre pantallas); implementación y apariencia Habitación Llena, no clon visual ni recursos de terceros. Paleta canónica en pms-visual-system.module.css: azul profundo #102236, marino #172b42, reflejo #263e59, dorado #ffcf71, borde cálido #b98a3a, tinta #142338, fondo frío #f7f9fc, texto secundario claro #566579. Inter y fallback del sistema, texto operativo 13–14px, esquinas de control 8px. Gradiente de metal satinado sólo en cabeceras y acción principal, reflejo interior fino y sombra de dos niveles; vidrio limitado al shell, nunca detrás de importes o tablas. Evitar elevación animada de botones, exceso de tarjetas, arcoíris, brillos intensos y copy genérico. Estados semánticos preservados, foco visible, contraste y reducción de movimiento. Landing: lenguaje concreto y evidencia real del producto; no promesas ni cifras decorativas. Revisar aparte, no cambia en este lote. Ficha: contexto persistente y área de trabajo única, resumen del folio lateral cuando hay espacio, apilado en panel de Planning. Referencias de noviembre/diciembre 2026 en roadmap; comprobar capturas y comportamiento en Opera antes de promover. No certificar identidad final hasta inspección real.

## v2.0 — referencias visuales consolidadas de operación (15/12/2026)
Complemento de diseño: [matriz de ocho áreas y brechas](cloudbeds-benchmark-roadmap.md#lote-11--relevamiento-visual-de-gabriel-15122026), elaborada con capturas públicas aportadas por Gabriel. Son objetivos de composición, no certificación de funciones ni cambios de alcance comercial.
- Una ficha contextual reutilizable, panel lateral expandible, resumen financiero persistente y menú de acciones cercano al objeto afectado; cierre y retorno conservan contexto, foco y cambios no guardados.
- Planning y matrices: cabeceras y primera columna fijas cuando sea viable, fecha actual dorada, datos y estados legibles, categorías plegables y desplazamiento horizontal; mantener zoom, selección y teclado. Las formas de barras no deben alterar límites temporales ni áreas de interacción.
- Dashboard orientado a recepción, tabla de actividad y acciones autorizadas; previsiones con período y metodología explícitos. Housekeeping tabular con condición, recepción y ocupación independientes; etiquetas y no sólo color.
- Nueva reserva con resumen persistente y pasos recuperables, sin perder datos al retroceder; importes, moneda, anticipo sugerido y pago efectivo diferenciados. Configuración con búsqueda y navegación contextual; sin duplicar pantallas o usuarios.
- Informes con catálogo, filtros y columnas visibles, totales coherentes, acciones contextualizadas, paginación y exportación de la vista solicitada. Identificar moneda y fuente de conversión cuando exista; nunca sumar monedas distintas ni presentar estimaciones como cobros reales.
- Mantener identidad marino/dorado propia, densidad legible, controles compartidos, estados semánticos y acceso por rol. No reutilizar capturas, activos, iconografía distintiva o CSS del competidor. Verificar desktop, tablet, móvil, modo claro/oscuro, foco y flujos reales en QA. No publicar si fallan los checks.

## 2.0 — edición de reserva por habitación (15/12/2026, candidato Preview)
Referencia: [Editar y administrar reservas](https://myfrontdesk.cloudbeds.com/hc/es/articles/217997218-Editar-y-administrar-reservas) y [Reservation Details tabs](https://myfrontdesk.cloudbeds.com/hc/en-us/articles/17794963964187-Manage-the-Reservation-Details-Page-tabs), más las dos capturas del editor anterior aportadas por Gabriel. Sustituir el modal largo por workspace de habitación seleccionada, búsqueda contextual de disponibilidad, datos/condiciones y operaciones separadas, resumen siempre identificado y revisión antes de guardar. Marca propia marino/dorado, superficies opacas, controles adaptables. No duplicar editores; selección de habitación no modifica la distribución de las demás; conservar verificación de tarifa/fecha/capacidad y decisión inmediata mantener/recalcular ante cambio. El resumen distingue total registrado de estimación de alojamiento y horarios; no es saldo ni cotización final. Las operaciones independientes (añadir, fusionar, dividir, reasignar grupos, bloquear) requieren cerrar o guardar el borrador antes de ejecutarse. No habilitar edición libre de tarifas facturadas o fechas históricas ni inventar una actualización transaccional grupal. Pendiente comparar imágenes privadas de Cloudbeds que aporte Gabriel, edición rápida por noche, edición de precio autorizada, fechas por habitación y QA real de cobro/folio. Preview Vercel fija sobre Supabase staging; agrupar cambios y publicar en producción sólo tras aprobación.


### Folio: densidad y legibilidad
Importes completos sin partir dígitos en el contexto de reserva, navegación de solapas clara con subrayado dorado en la activa, selector de moneda junto al título del resumen y equivalencias identificadas como estimación separada. Reducir espacios verticales redundantes sin quitar controles ni alterar datos.

### 16/12/2026 — Configuración contextual y modo claro del PMS (staging)
Por indicación de Gabriel, en modo claro el lateral principal conserva el azul marino. Esta pauta reemplaza las franjas oscuras y los bordes dorados permanentes de navegación interior. Usar superficies blancas, fondo gris claro, separadores neutros, selección dorada suave y foco visible. Mantener la semántica operativa y modo noche. Configuración agrupa Propiedad (perfil, políticas y orígenes), Alojamientos (tipos, habitaciones, pisos y conjuntos), Usuarios, Sistema, Correos, Finanzas, Productos e Integraciones según acceso. Cada categoría presenta sólo sus opciones. Búsqueda transversal, enlaces previos y puesta en marcha se conservan. No cambia el alcance del plan, los permisos ni los datos.
