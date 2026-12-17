-- Server-only checkout. Keep reservation/price/stock checks inside one transaction.
create table private.hl_booking_batches (
 engine_id uuid not null references public.hotel_booking_engines(id) on delete cascade,
 request_key text not null,
 basket_id uuid not null default gen_random_uuid(),
 signature text not null,
 primary key(engine_id,request_key)
);
alter table private.hl_booking_batches enable row level security;
revoke all on private.hl_booking_batches from public,anon,authenticated;
create function public.hl_booking_checkout(p_slug text,p_payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 e public.hotel_booking_engines%rowtype;
 items jsonb:=p_payload->'items'; line jsonb; booking jsonb; bookings jsonb:='[]';
 settings jsonb; rec private.hl_booking_batches%rowtype;
 k text:=p_payload->>'request_id'; fingerprint text:=encode(sha256(convert_to(p_payload::text,'UTF8')),'hex');
 replay boolean; n int; i int:=0; qty int; adults int; kids int; cap int; typ text; note text;
 total numeric:=0; curr text; meta public.hotel_room_types%rowtype;
begin
 if coalesce(k,'') !~ '^[a-zA-Z0-9_-]{16,120}$' or jsonb_typeof(items) is distinct from 'array' then raise exception 'HL_CART_INVALID';end if;
 n:=jsonb_array_length(items);
 if n not between 1 and 10 then raise exception 'HL_CART_LIMIT';end if;
 select * into strict e from public.hotel_booking_engines where slug=lower(trim(p_slug)) and enabled for share;
 settings:=e.room_type_rules->'__hl_search_v1';
 perform pg_advisory_xact_lock(hashtextextended('checkout:'||e.id::text,0));
 select * into rec from private.hl_booking_batches where engine_id=e.id and request_key=k;
 replay:=found;
 if replay then
   if rec.signature<>fingerprint then raise exception 'HL_CART_REUSED';end if;
 else
   insert into private.hl_booking_batches(engine_id,request_key,signature) values(e.id,k,fingerprint) returning * into rec;
 end if;
 for line in select value from jsonb_array_elements(items) loop
   i:=i+1;
   typ:=trim(line->>'room_type');
   qty:=(line->>'guests')::int;
   kids:=coalesce((line->>'children')::int,0);
   adults:=qty-kids;
   if qty is null or qty not between 1 and 20 or coalesce(typ,'')='' then raise exception 'HL_CART_INVALID';end if;
   if kids<0 or adults<1 then raise exception 'HL_CART_OCCUPANCY';end if;
   if not replay then
     if not exists(select from public.habitaciones h where h.property_id=e.property_id and coalesce(nullif(trim(h.tipo),''),'Habitación')=typ and coalesce(h.activa,true) and coalesce(h.online_bookable,true)) then raise exception 'HL_CART_UNAVAILABLE';end if;
     cap:=coalesce(nullif(e.room_type_rules->typ->>'public_limit','')::int,10);
     if (select count(*) from jsonb_array_elements(items) j where trim(j->>'room_type')=typ)>cap then raise exception 'HL_CART_LIMIT';end if;
     if settings->>'mode'='split' then
       select * into meta from public.hotel_room_types t where t.property_id=e.property_id and trim(t.name)=typ and t.active and t.online_bookable order by t.id limit 1;
       if found and (adults>meta.adults or kids>meta.children) then raise exception 'HL_CART_OCCUPANCY';end if;
     elsif kids<>0 then raise exception 'HL_CART_OCCUPANCY';end if;
   end if;
   booking:=public.hl_public_booking_create_checked(p_slug,(p_payload-'items'-'voucher_slug')||line||jsonb_build_object(
     'request_id',md5(rec.basket_id::text||':'||i::text),'voucher_slug','','check_in',p_payload->>'check_in','check_out',p_payload->>'check_out'));
   if (booking->>'property_id')::uuid is distinct from e.property_id or coalesce((booking->>'idempotent_replay')::boolean,false)<>replay then raise exception 'HL_CART_INVALID'; end if;
   if curr is not null and curr is distinct from booking->>'currency' then raise exception 'HL_BOOKING_PRICE_CHANGED';end if;
   curr:=booking->>'currency';total:=total+(booking->>'total')::numeric;
   if not replay then
     note:=concat_ws(E'\n',
       case when n>1 then 'Reserva directa · '||left(rec.basket_id::text,8)||' · habitación '||i||' de '||n end,
       case when settings->>'mode'='split' then 'Adultos: '||adults||' · Menores: '||kids end,
       case when settings->>'arrival'='true' and (p_payload->>'arrival')~'^([01][0-9]|2[0-3]):[0-5][0-9]$' then 'Llegada estimada: '||(p_payload->>'arrival') end,
       case when settings->>'company'='true' and nullif(p_payload->>'company','') is not null then 'Empresa: '||left(p_payload->>'company',100) end,
       case when settings->>'requests'='true' and nullif(p_payload->>'requests','') is not null then 'Pedido del huésped: '||left(p_payload->>'requests',400) end);
     update public.reservas set
       notas=concat_ws(E'\n',nullif(notas,''),nullif(note,'')),
       habitaciones_detalle=jsonb_set(habitaciones_detalle,'{0}',(habitaciones_detalle->0)||
         jsonb_build_object('direct_booking_batch',rec.basket_id)||
         case when settings->>'mode'='split' then jsonb_build_object('adultos',adults,'menores',kids) else '{}'::jsonb end)
       where id=(booking->>'id')::bigint and property_id=e.property_id;
     if not found then raise exception 'HL_CART_INVALID'; end if;
   end if;
   bookings:=bookings||jsonb_build_array(booking||jsonb_build_object('guests',qty,'children',kids));
 end loop;
 return jsonb_build_object('bookings',bookings,'currency',curr,'total',total,'idempotent_replay',replay,'reference',left(rec.basket_id::text,8));
end $$;
revoke all on function public.hl_booking_checkout(text,jsonb) from public,anon,authenticated;
grant execute on function public.hl_booking_checkout(text,jsonb) to service_role;
