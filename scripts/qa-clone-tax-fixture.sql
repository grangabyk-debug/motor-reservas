-- Disposable QA only. Real create RPC and selected defaults; not a migration.
create sequence public.qa_clone_reservation_id start with 10000;
alter table public.reservas alter column id set default nextval('public.qa_clone_reservation_id');
grant usage on sequence public.qa_clone_reservation_id to authenticated;
alter table public.reservas alter column cantidad_huespedes set default 1;
alter table public.reservas alter column estado set default 'pendiente'::text;
alter table public.reservas alter column created_at set default now();
alter table public.reservas alter column tarifa_noche set default 0;
alter table public.reservas alter column noches set default 0;
alter table public.reservas alter column vehiculos set default 0;
alter table public.reservas alter column cochera_total set default 0;
alter table public.reservas alter column extra set default 0;
alter table public.reservas alter column precio_total set default 0;
alter table public.reservas alter column es_menor set default false;
alter table public.reservas alter column pasajeros set default '[]'::jsonb;
alter table public.reservas alter column early_checkin set default false;
alter table public.reservas alter column late_checkout set default false;
alter table public.reservas alter column no_show set default false;
alter table public.reservas alter column early_checkin_importe set default 0;
alter table public.reservas alter column late_checkout_importe set default 0;
alter table public.reservas alter column descuento_tipo set default 'none'::text;
alter table public.reservas alter column descuento_valor set default 0;
alter table public.reservas alter column descuento_importe set default 0;
alter table public.reservas alter column subtotal set default 0;
alter table public.reservas alter column moneda set default 'ARS'::text;
alter table public.reservas alter column tipo_cambio set default 1;
alter table public.reservas alter column precio_total_usd set default 0;
alter table public.reservas alter column servicios set default '[]'::jsonb;
alter table public.reservas alter column habitaciones_ids set default '{}'::bigint[];
alter table public.reservas alter column habitaciones_detalle set default '[]'::jsonb;
alter table public.reservas alter column canal_reserva set default 'pms'::text;
alter table public.reservas alter column mascotas set default '[]'::jsonb;
alter table public.reservas alter column mascotas_total set default 0;
alter table public.reservas alter column web_checkin_status set default 'not_sent'::text;
alter table public.reservas alter column tipo_estadia set default 'overnight'::text;
alter table public.reservas alter column package_snapshot set default '{}'::jsonb;
alter table public.reservas alter column no_show_penalty_amount set default 0;
alter table public.reservas alter column no_show_penalty_status set default 'none'::text;
alter table public.reservas alter column cancellation_policy_snapshot set default '{}'::jsonb;
alter table public.reservas alter column cancellation_penalty_amount set default 0;
alter table public.reservas alter column cancellation_penalty_status set default 'none'::text;
alter table public.reservas alter column iva_porcentaje set default 21;
alter table public.reservas alter column iva_importe set default 0;
alter table public.reservas alter column impuestos_desglosados set default true;
alter table public.reservas alter column room_checkout_dates set default '{}'::jsonb;
alter table public.reservas alter column descuento_scope set default '{}'::jsonb;
CREATE OR REPLACE FUNCTION private.hl_services_base_total(p_services jsonb)
 RETURNS numeric
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'public', 'pg_temp'
AS $function$
  select coalesce(sum(
    case
      when nullif(item->>'total','') is not null then (item->>'total')::numeric
      when nullif(item->>'precio_total','') is not null then (item->>'precio_total')::numeric
      else
        coalesce(nullif(item->>'precio','')::numeric, nullif(item->>'price','')::numeric, 0)
        * greatest(coalesce(nullif(item->>'cantidad','')::numeric, nullif(item->>'qty','')::numeric, 1), 0)
        * case
            when coalesce(item->>'modo_cobro','') in ('per_night','per_person_night')
              then greatest(coalesce(nullif(item->>'noches','')::numeric, 1), 1)
            else 1
          end
    end
  ),0)
  from jsonb_array_elements(
    case when jsonb_typeof(coalesce(p_services,'[]'::jsonb))='array'
      then coalesce(p_services,'[]'::jsonb)
      else '[]'::jsonb
    end
  ) as item;
$function$;
CREATE OR REPLACE FUNCTION public.hl_create_reservation_atomic(p_reservation jsonb, p_payments jsonb DEFAULT '[]'::jsonb)
 RETURNS reservas
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v public.reservas%rowtype;
  p jsonb;
  v_property uuid;
  v_user uuid;
  v_discount_type text;
  v_discount_value numeric;
  v_discount_amount numeric;
  v_discount_reason text;
  v_discount_origin text;
  v_vat_rate numeric;
  v_vat_amount numeric;
  v_net_amount numeric;
  v_tax_breakdown boolean;
  v_iva_condition text;
  v_contract_total numeric;
  v_tax_cfg jsonb;
begin
  if p_reservation is null or jsonb_typeof(p_reservation)<>'object' then
    raise exception using errcode='22023',message='Datos de reserva inválidos.';
  end if;
  if p_payments is null then p_payments:='[]'::jsonb; end if;
  if jsonb_typeof(p_payments)<>'array' then
    raise exception using errcode='22023',message='Los pagos iniciales deben ser una lista.';
  end if;

  v_property:=nullif(p_reservation->>'property_id','')::uuid;
  v_user:=nullif(p_reservation->>'user_id','')::uuid;
  if v_property is null then
    raise exception using errcode='23502',message='Falta la propiedad de la reserva.';
  end if;

  select coalesce(settings->'taxes','{}'::jsonb) into v_tax_cfg
  from public.property_settings
  where property_id=v_property;
  v_tax_cfg:=coalesce(v_tax_cfg,'{}'::jsonb);

  v_discount_type:=coalesce(nullif(trim(coalesce(p_reservation->>'descuento_tipo','')),''),'none');
  v_discount_value:=greatest(0,coalesce(nullif(p_reservation->>'descuento_valor','')::numeric,0));
  v_discount_amount:=greatest(0,coalesce(nullif(p_reservation->>'descuento_importe','')::numeric,0));
  v_discount_reason:=nullif(trim(coalesce(p_reservation->>'descuento_motivo','')),'');
  v_discount_origin:=nullif(trim(coalesce(p_reservation->>'descuento_origen','')),'');

  if v_discount_amount>0 then
    if v_discount_type not in ('percent','amount','porcentaje','monto') then
      raise exception using errcode='22023',message='Elegí un tipo de descuento válido.';
    end if;
    if v_discount_reason is null then
      raise exception using errcode='22023',message='Indicá el motivo del descuento.';
    end if;
    if v_discount_origin is null then v_discount_origin:='manual'; end if;
  else
    v_discount_type:='none';
    v_discount_value:=0;
    v_discount_amount:=0;
    v_discount_reason:=null;
    v_discount_origin:=null;
  end if;

  v_tax_breakdown:=coalesce(nullif(v_tax_cfg->>'enabled','')::boolean,true);
  v_vat_rate:=case when v_tax_breakdown then greatest(0,coalesce(
    nullif(v_tax_cfg->>'vat_rate','')::numeric,
    21
  )) else 0 end;
  v_net_amount:=greatest(0,coalesce(
    nullif(p_reservation->>'precio_sin_impuestos_nacionales','')::numeric,
    case when nullif(p_reservation->>'subtotal','') is not null
      then greatest(0,(p_reservation->>'subtotal')::numeric-v_discount_amount)
      else null end,
    case when nullif(p_reservation->>'precio_total','') is not null and v_tax_breakdown and v_vat_rate>0
      then (p_reservation->>'precio_total')::numeric/(1+v_vat_rate/100)
      when nullif(p_reservation->>'precio_total','') is not null
      then (p_reservation->>'precio_total')::numeric
      else null end,
    0
  ));
  v_vat_amount:=case when v_tax_breakdown then round(v_net_amount*v_vat_rate/100,2) else 0 end;
  v_contract_total:=round(v_net_amount+v_vat_amount,2);
  v_iva_condition:=nullif(trim(coalesce(p_reservation->>'condicion_iva_huesped','')),'');
  if v_iva_condition is not null and v_iva_condition not in ('consumidor_final','responsable_inscripto','monotributo','exento','cliente_exterior','no_categorizado') then
    raise exception using errcode='22023',message='Condición de IVA inválida.';
  end if;

  insert into public.reservas(
    property_id,user_id,guest_profile_id,alojamiento_id,habitacion_id,habitaciones_ids,habitaciones_detalle,
    fecha_entrada,fecha_salida,tipo_estadia,nombre_huesped,email_huesped,telefono_huesped,dni_huesped,
    direccion_huesped,provincia_estado_huesped,pais_huesped,cantidad_huespedes,canal_reserva,codigo_canal,
    tarifa_noche,noches,subtotal,descuento_tipo,descuento_valor,descuento_importe,descuento_motivo,descuento_origen,
    precio_sin_impuestos_nacionales,iva_porcentaje,iva_importe,impuestos_desglosados,condicion_iva_huesped,
    precio_total,moneda,notas,partner_id,group_id,garantia_tipo,garantia_marca,garantia_ultimos4,garantia_vencimiento,
    medio_pago_preferido,vehiculos,tipo_vehiculo,dominio_vehiculo,cochera_total,mascotas,mascotas_total,servicios,pasajeros,
    hora_llegada_estimada,hora_salida_estimada,estado,no_show,cancellation_policy_id,cancellation_policy_snapshot
  ) values(
    v_property,v_user,nullif(p_reservation->>'guest_profile_id','')::uuid,nullif(p_reservation->>'alojamiento_id','')::bigint,nullif(p_reservation->>'habitacion_id','')::bigint,
    array(select value::bigint from jsonb_array_elements_text(coalesce(p_reservation->'habitaciones_ids','[]'::jsonb))),
    coalesce(p_reservation->'habitaciones_detalle','[]'::jsonb),nullif(p_reservation->>'fecha_entrada','')::date,
    nullif(p_reservation->>'fecha_salida','')::date,coalesce(nullif(p_reservation->>'tipo_estadia',''),'overnight'),
    coalesce(p_reservation->>'nombre_huesped',''),nullif(p_reservation->>'email_huesped',''),nullif(p_reservation->>'telefono_huesped',''),
    nullif(p_reservation->>'dni_huesped',''),nullif(p_reservation->>'direccion_huesped',''),nullif(p_reservation->>'provincia_estado_huesped',''),
    nullif(p_reservation->>'pais_huesped',''),greatest(1,coalesce(nullif(p_reservation->>'cantidad_huespedes','')::integer,1)),
    coalesce(nullif(p_reservation->>'canal_reserva',''),'Directa'),nullif(p_reservation->>'codigo_canal',''),
    coalesce(nullif(p_reservation->>'tarifa_noche','')::numeric,0),coalesce(nullif(p_reservation->>'noches','')::integer,0),
    coalesce(nullif(p_reservation->>'subtotal','')::numeric,0),v_discount_type,v_discount_value,v_discount_amount,v_discount_reason,v_discount_origin,
    v_net_amount,v_vat_rate,v_vat_amount,v_tax_breakdown,v_iva_condition,
    v_contract_total,coalesce(nullif(p_reservation->>'moneda',''),'ARS'),nullif(p_reservation->>'notas',''),
    nullif(p_reservation->>'partner_id','')::uuid,nullif(p_reservation->>'group_id','')::uuid,nullif(p_reservation->>'garantia_tipo',''),
    nullif(p_reservation->>'garantia_marca',''),nullif(p_reservation->>'garantia_ultimos4',''),nullif(p_reservation->>'garantia_vencimiento',''),
    nullif(p_reservation->>'medio_pago_preferido',''),greatest(0,coalesce(nullif(p_reservation->>'vehiculos','')::integer,0)),
    nullif(p_reservation->>'tipo_vehiculo',''),nullif(p_reservation->>'dominio_vehiculo',''),coalesce(nullif(p_reservation->>'cochera_total','')::numeric,0),
    coalesce(p_reservation->'mascotas','[]'::jsonb),coalesce(nullif(p_reservation->>'mascotas_total','')::numeric,0),
    coalesce(p_reservation->'servicios','[]'::jsonb),coalesce(p_reservation->'pasajeros','[]'::jsonb),
    nullif(p_reservation->>'hora_llegada_estimada',''),nullif(p_reservation->>'hora_salida_estimada',''),
    coalesce(nullif(p_reservation->>'estado',''),'confirmada'),coalesce(nullif(p_reservation->>'no_show','')::boolean,false),
    nullif(p_reservation->>'cancellation_policy_id','')::uuid,coalesce(p_reservation->'cancellation_policy_snapshot','{}'::jsonb)
  ) returning * into v;

  for p in select value from jsonb_array_elements(p_payments) loop
    if coalesce(nullif(p->>'monto','')::numeric,0)<=0 then
      raise exception using errcode='22023',message='Hay un pago inicial con monto inválido.';
    end if;
    if nullif(trim(coalesce(p->>'metodo','')),'') is null then
      raise exception using errcode='22023',message='Hay un pago inicial sin medio de pago.';
    end if;
    insert into public.pagos(property_id,user_id,reserva_id,monto,metodo,moneda,nota)
    values(v.property_id,coalesce(nullif(p->>'user_id','')::uuid,v_user),v.id,(p->>'monto')::numeric,trim(p->>'metodo'),coalesce(nullif(p->>'moneda',''),'ARS'),nullif(p->>'nota',''));
  end loop;
  return v;
end;
$function$;
CREATE OR REPLACE FUNCTION public.hl_clone_reservation_atomic(p_reserva_id bigint, p_room_id bigint, p_start date, p_reprice boolean DEFAULT false, p_copy_extras boolean DEFAULT true, p_copy_notes boolean DEFAULT true)
 RETURNS reservas
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_source public.reservas%rowtype;
  v_room public.habitaciones%rowtype;
  v_created public.reservas%rowtype;
  v_length integer;
  v_units integer;
  v_end date;
  v_rate numeric;
  v_non_room numeric;
  v_total numeric;
  v_payload jsonb;
begin
  if auth.uid() is null then
    raise exception using errcode='42501', message='Tenés que iniciar sesión para duplicar una reserva.';
  end if;

  select * into v_source
  from public.reservas
  where id=p_reserva_id
  for share;

  if not found then
    raise exception using errcode='P0002', message='La reserva original no existe.';
  end if;

  if not private.user_has_property_role(v_source.property_id,array['owner','admin','manager','reception']::text[]) then
    raise exception using errcode='42501', message='No tenés permisos para duplicar reservas en esta propiedad.';
  end if;

  if p_start is null then
    raise exception using errcode='22023', message='Elegí la fecha de entrada de la copia.';
  end if;

  select * into v_room
  from public.habitaciones
  where id=p_room_id
    and property_id=v_source.property_id
    and activa is distinct from false;

  if not found then
    raise exception using errcode='22023', message='La habitación elegida no está disponible en esta propiedad.';
  end if;

  if coalesce(v_room.capacidad,1) < greatest(1,coalesce(v_source.cantidad_huespedes,1)) then
    raise exception using errcode='22023', message='La habitación elegida no tiene capacidad suficiente para esta reserva.';
  end if;

  if coalesce(v_source.tipo_estadia,'overnight')='day_use' then
    v_length:=0;
    v_units:=1;
    v_end:=p_start;
  else
    v_length:=greatest(1,v_source.fecha_salida-v_source.fecha_entrada);
    v_units:=v_length;
    v_end:=p_start+v_length;
  end if;

  v_rate:=case when p_reprice then coalesce(v_room.precio,v_source.tarifa_noche,0) else coalesce(v_source.tarifa_noche,0) end;
  v_non_room:=case when p_copy_extras then greatest(0,coalesce(v_source.precio_total,0)-(coalesce(v_source.tarifa_noche,0)*v_units)) else 0 end;
  v_total:=greatest(0,(v_rate*v_units)+v_non_room);

  v_payload:=jsonb_build_object(
    'property_id',v_source.property_id,
    'user_id',auth.uid(),
    'alojamiento_id',v_room.alojamiento_id,
    'habitacion_id',v_room.id,
    'habitaciones_ids',jsonb_build_array(v_room.id),
    'fecha_entrada',p_start,
    'fecha_salida',v_end,
    'tipo_estadia',coalesce(v_source.tipo_estadia,'overnight'),
    'nombre_huesped',coalesce(v_source.nombre_huesped,''),
    'email_huesped',v_source.email_huesped,
    'telefono_huesped',v_source.telefono_huesped,
    'dni_huesped',v_source.dni_huesped,
    'direccion_huesped',v_source.direccion_huesped,
    'provincia_estado_huesped',v_source.provincia_estado_huesped,
    'pais_huesped',v_source.pais_huesped,
    'cantidad_huespedes',greatest(1,coalesce(v_source.cantidad_huespedes,1)),
    'canal_reserva',coalesce(v_source.canal_reserva,'Directa'),
    'codigo_canal',null,
    'tarifa_noche',v_rate,
    'noches',case when coalesce(v_source.tipo_estadia,'overnight')='day_use' then 0 else v_length end,
    'precio_total',v_total,
    'moneda',coalesce(v_source.moneda,'ARS'),
    'notas',case when p_copy_notes then v_source.notas else null end,
    'partner_id',v_source.partner_id,
    'group_id',v_source.group_id,
    'garantia_tipo',null,
    'garantia_marca',null,
    'garantia_ultimos4',null,
    'garantia_vencimiento',null,
    'medio_pago_preferido',v_source.medio_pago_preferido,
    'vehiculos',case when p_copy_extras then coalesce(v_source.vehiculos,0) else 0 end,
    'tipo_vehiculo',case when p_copy_extras then v_source.tipo_vehiculo else null end,
    'dominio_vehiculo',case when p_copy_extras then v_source.dominio_vehiculo else null end,
    'cochera_total',case when p_copy_extras then coalesce(v_source.cochera_total,0) else 0 end,
    'mascotas',case when p_copy_extras then coalesce(v_source.mascotas,'[]'::jsonb) else '[]'::jsonb end,
    'mascotas_total',case when p_copy_extras then coalesce(v_source.mascotas_total,0) else 0 end,
    'servicios',case when p_copy_extras then coalesce(v_source.servicios,'[]'::jsonb) else '[]'::jsonb end,
    'pasajeros',coalesce(v_source.pasajeros,'[]'::jsonb),
    'hora_llegada_estimada',v_source.hora_llegada_estimada,
    'hora_salida_estimada',v_source.hora_salida_estimada,
    'estado','confirmada',
    'no_show',false
  );

  v_created:=public.hl_create_reservation_atomic(v_payload,'[]'::jsonb);
  return v_created;
end;
$function$;
revoke all on function public.hl_create_reservation_atomic(jsonb,jsonb) from public,anon;
grant execute on function public.hl_create_reservation_atomic(jsonb,jsonb) to authenticated;
revoke all on function public.hl_clone_reservation_atomic(bigint,bigint,date,boolean,boolean,boolean) from public,anon;
grant execute on function public.hl_clone_reservation_atomic(bigint,bigint,date,boolean,boolean,boolean) to authenticated;
