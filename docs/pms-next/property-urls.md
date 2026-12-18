# Direcciones por hotel

Cada propiedad tiene un código numérico permanente generado por la base. Antes de desplegar aplicar la migración hl_permanent_hotel_codes en el mismo entorno. Las secuencias son independientes entre entornos. El UUID sigue siendo la clave interna. El código identifica al hotel y los permisos siguen dependiendo de la sesión, la membresía, los controles de cuenta y las políticas RLS.

Las rutas /{código}/dashboard, /{código}/calendar, /{código}/availability, /{código}/reservations/{id}, /{código}/guests y /{código}/settings abren el mismo PMS. El selector de hotel reinicia la pantalla en el dashboard de destino. La ruta explícita prevalece sobre el último hotel guardado. Los enlaces anteriores de /pms-next se convierten al ingresar. Una combinación contradictoria se rechaza.

Verificar con node --test scripts/test-property-paths.mjs y node scripts/test-public-booking-routing.mjs. Probar recarga, inicio de sesión, cambio de hotel, código inexistente y reserva de otra propiedad. La activación de dominios requiere configuración independiente de DNS y Vercel.
