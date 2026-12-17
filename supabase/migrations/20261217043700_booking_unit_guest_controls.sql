-- Keep guest identification out of public configuration, receipts and reception notes.
create table private.hl_direct_guest_fields (
 reservation_id bigint primary key references public.reservas(id) on delete cascade,
 property_id uuid not null references public.properties(id) on delete cascade,
 fields jsonb not null
);
alter table private.hl_direct_guest_fields enable row level security;
revoke all on private.hl_direct_guest_fields from public,anon,authenticated;
create function public.hl_direct_guest_fields(p_property uuid,p_number text)
returns jsonb language sql stable security definer set search_path='' as $$
 select g.fields from private.hl_direct_guest_fields g join public.reservas r on r.id=g.reservation_id and r.property_id=g.property_id
 where g.property_id=p_property and r.numero_reserva::text=btrim(p_number)
 and private.user_has_property_role(p_property,array['owner','admin','manager']::text[]) limit 1
$$;
revoke all on function public.hl_direct_guest_fields(uuid,text) from public,anon,authenticated;
grant execute on function public.hl_direct_guest_fields(uuid,text) to authenticated;
do $migration$
declare src text;
begin
 src:=pg_get_functiondef('public.hl_public_booking_availability(text,date,date,integer)'::regprocedure);
 if position($old$select h.id,$old$ in src)=0 then raise exception 'Unexpected definition of hl_public_booking_availability(text,date,date,integer)';end if;
 src:=replace(src,$old$select h.id,$old$,$new$select h.id,
           case when e.room_type_rules->coalesce(nullif(trim(h.tipo),''),'Habitación')->>'choose_unit'='true' then h.id::text end as unit_id,
           h.nombre as unit_name,min(n.price) as lowest,$new$);
 if position($old$select room_type,bed.rooming,min(net_total)$old$ in src)=0 then raise exception 'Unexpected definition of hl_public_booking_availability(text,date,date,integer)';end if;
 src:=replace(src,$old$select room_type,bed.rooming,min(net_total)$old$,$new$select room_type,bed.rooming,unit_id,case when unit_id is not null then max(unit_name) end unit_name,
           (array_agg(lowest order by net_total,id))[1] lowest,min(net_total)$new$);
 if position($old$group by room_type,bed.rooming$old$ in src)=0 then raise exception 'Unexpected definition of hl_public_booking_availability(text,date,date,integer)';end if;
 src:=replace(src,$old$group by room_type,bed.rooming$old$,$new$group by room_type,bed.rooming,unit_id$new$);
 if position($old$'key',room_type||':'$old$ in src)=0 then raise exception 'Unexpected definition of hl_public_booking_availability(text,date,date,integer)';end if;
 src:=replace(src,$old$'key',room_type||':'$old$,$new$'unit_id',unit_id,'unit_name',unit_name,'lowest_price',round(lowest*v_factor,2),
    'key',room_type||coalesce(':unit:'||unit_id,'')||':'$new$);
 execute src;
 src:=pg_get_functiondef('public.hl_public_booking_plan_availability(text,date,date,integer,text)'::regprocedure);
 if position($old$'rate_plan_id',p.id$old$ in src)=0 then raise exception 'Unexpected definition of hl_public_booking_plan_availability(text,date,date,integer,text)';end if;
 src:=replace(src,$old$'rate_plan_id',p.id$old$,$new$'lowest_price',round((case when p.price_mode='fixed' then p.value*v_factor else (r->>'lowest_price')::numeric*(1+p.value/100) end + greatest(0,p_guests-p.included_guests)*p.extra_guest_net*v_factor),2),'rate_plan_id',p.id$new$);
 execute src;
 src:=pg_get_functiondef('public.hl_public_booking_create(text,jsonb)'::regprocedure);
 if position($old$where h0.property_id=e.property_id$old$ in src)=0 then raise exception 'Unexpected definition of hl_public_booking_create(text,jsonb)';end if;
 src:=replace(src,$old$where h0.property_id=e.property_id$old$,$new$where h0.property_id=e.property_id
    and (case when e.room_type_rules->v_type->>'choose_unit'='true'
       then h0.id::text=p_payload->>'unit_id' else nullif(p_payload->>'unit_id','') is null end)$new$);
 if position($old$'accepted_terms',true,'accepted_at',now()$old$ in src)=0 then raise exception 'Unexpected definition of hl_public_booking_create(text,jsonb)';end if;
 src:=replace(src,$old$'accepted_terms',true,'accepted_at',now()$old$,$new$'accepted_terms',coalesce(p_payload->'accepted_terms'='true'::jsonb,false),'accepted_at',case when p_payload->'accepted_terms'='true'::jsonb then now() end$new$);
 execute src;
 src:=pg_get_functiondef('public.hl_public_booking_create_validated(text,jsonb)'::regprocedure);
 if position($old$  if char_length(ph)>80 or ph !~ '^[+]?[0-9().[:space:]-]+$' then
    raise exception 'Completá los datos obligatorios del titular.';
  end if;
  if char_length(regexp_replace(ph,'[^0-9]','','g'))<7 or char_length(regexp_replace(ph,'[^0-9]','','g'))>15 then
    raise exception 'Completá los datos obligatorios del titular.';
  end if;
  if coalesce(p_payload->'accepted_terms','false'::jsonb)<>'true'::jsonb then
    raise exception 'Debés aceptar las condiciones de la reserva.';
  end if;
$old$ in src)=0 then raise exception 'Unexpected definition of hl_public_booking_create_validated(text,jsonb)';end if;
 src:=replace(src,$old$  if char_length(ph)>80 or ph !~ '^[+]?[0-9().[:space:]-]+$' then
    raise exception 'Completá los datos obligatorios del titular.';
  end if;
  if char_length(regexp_replace(ph,'[^0-9]','','g'))<7 or char_length(regexp_replace(ph,'[^0-9]','','g'))>15 then
    raise exception 'Completá los datos obligatorios del titular.';
  end if;
  if coalesce(p_payload->'accepted_terms','false'::jsonb)<>'true'::jsonb then
    raise exception 'Debés aceptar las condiciones de la reserva.';
  end if;
$old$,$new$  select * into e from public.hotel_booking_engines where slug=lower(trim(p_slug)) and enabled=true for share;
  if not found then raise exception 'Motor no disponible';end if;
  if ph<>'' or (e.room_type_rules->'__hl_search_v1'->>'phoneRequired') is distinct from 'false' then
  if char_length(ph)>80 or ph !~ '^[+]?[0-9().[:space:]-]+$' then
    raise exception 'Completá los datos obligatorios del titular.';
  end if;
  if char_length(regexp_replace(ph,'[^0-9]','','g'))<7 or char_length(regexp_replace(ph,'[^0-9]','','g'))>15 then
    raise exception 'Completá los datos obligatorios del titular.';
  end if;
  end if;
  if (e.room_type_rules->'__hl_search_v1'->>'termsRequired') is distinct from 'false' and coalesce(p_payload->'accepted_terms','false'::jsonb)<>'true'::jsonb then
    raise exception 'Debés aceptar las condiciones de la reserva.';
  end if;
$new$);
 execute src;
 src:=pg_get_functiondef('public.hl_booking_checkout(text,jsonb)'::regprocedure);
 if position($old$   if not replay then
     if not exists$old$ in src)=0 then raise exception 'Unexpected definition of hl_booking_checkout(text,jsonb)';end if;
 src:=replace(src,$old$   if not replay then
     if not exists$old$,$new$   if not replay then
     if nullif(p_payload->>'arrival','') is not null and (settings->>'arrival' is distinct from 'true' or (p_payload->>'arrival')!~'^([01][0-9]|2[0-3]):[0-5][0-9]$' or coalesce(settings->'blockedHours','[]'::jsonb) ? left(p_payload->>'arrival',2)) then raise exception 'HL_ARRIVAL_BLOCKED';end if;
     if (e.room_type_rules->typ->>'choose_unit'='true') is true and nullif(line->>'unit_id','') is null then raise exception 'HL_UNIT_REQUIRED';end if;
     if not exists$new$);
 if position($old$     note:=concat_ws$old$ in src)=0 then raise exception 'Unexpected definition of hl_booking_checkout(text,jsonb)';end if;
 src:=replace(src,$old$     note:=concat_ws$old$,$new$     insert into private.hl_direct_guest_fields(reservation_id,property_id,fields) values ((booking->>'id')::bigint,e.property_id,jsonb_strip_nulls(jsonb_build_object(
       'Nombre',nullif(left(p_payload->>'firstName',80),''),
       'Apellido',nullif(left(p_payload->>'lastName',80),''),
       'Nacionalidad',case when settings->>'nationality'='true' then nullif(left(p_payload->>'nationality',70),'') end,
       'Género',case when settings->>'gender'='true' then nullif(left(p_payload->>'gender',50),'') end,
       'Identificación fiscal',case when settings->>'taxId'='true' then nullif(left(p_payload->>'taxId',40),'') end,
       'Empresa',case when settings->>'company'='true' then nullif(left(p_payload->>'company',100),'') end,
       'Identificación fiscal de la empresa',case when settings->>'companyTax'='true' then nullif(left(p_payload->>'companyTax',40),'') end,
       'Llegada',case when settings->>'arrival'='true' then nullif(p_payload->>'arrival','') end)));
     note:=concat_ws$new$);
 if position($old$   bookings:=bookings||$old$ in src)=0 then raise exception 'Unexpected definition of hl_booking_checkout(text,jsonb)';end if;
 src:=replace(src,$old$   bookings:=bookings||$old$,$new$   if nullif(line->>'unit_id','') is not null then
     booking:=booking||jsonb_build_object('unit_name',(select h.nombre from public.habitaciones h where h.property_id=e.property_id and h.id::text=line->>'unit_id'));
   end if;
   bookings:=bookings||$new$);
 execute src;
end $migration$;