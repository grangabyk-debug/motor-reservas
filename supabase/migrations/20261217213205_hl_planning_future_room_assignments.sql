-- New assignments are distinct from the commercial contract and OTA mappings.
alter table public.reservas
 add column planning_pending_rooms jsonb not null default '[]'::jsonb
 check (jsonb_typeof(planning_pending_rooms)='array'),
 add column planning_revision bigint not null default 0;
create index hl_pending_inventory_idx on public.reservas(property_id,fecha_entrada,fecha_salida)
 where planning_pending_rooms<>'[]'::jsonb and not no_show and estado in ('confirmada','tentativa','pendiente');

-- Server-owned queue. The revision also invalidates stale editors opened before a regular move.
create function private.hl_planning_revision_guard() returns trigger
language plpgsql set search_path='' as $$
declare managed boolean:=new.id is not null and current_user=pg_get_userbyid((select proowner from pg_proc where oid='private.hl_planning_revision_guard()'::regprocedure))
 and coalesce(current_setting('app.hl_planning_assignment',true),'')=new.id::text;
begin
 if tg_op='INSERT' then
  if new.planning_pending_rooms<>'[]'::jsonb then raise exception 'Creá la reserva antes de desasignar.';end if;
  new.planning_revision:=0;return new;
 end if;
 if new.planning_pending_rooms is distinct from old.planning_pending_rooms and not managed then
  raise exception using errcode='42501',message='Usá la operación de asignación del Planning.';
 end if;
 if old.planning_pending_rooms<>'[]'::jsonb and not managed and not new.no_show and new.estado not in ('cancelada','fusionada') and
 (new.estado in ('alojado','finalizada') or (new.habitacion_id,new.habitaciones_ids,new.habitaciones_detalle,new.fecha_entrada,new.fecha_salida,new.property_id,new.cantidad_huespedes,new.tipo_estadia,new.early_checkin,new.late_checkout)
 is distinct from (old.habitacion_id,old.habitaciones_ids,old.habitaciones_detalle,old.fecha_entrada,old.fecha_salida,old.property_id,old.cantidad_huespedes,old.tipo_estadia,old.early_checkin,old.late_checkout)) then
  raise exception 'Asigná las habitaciones pendientes antes de modificar la estadía o ingresar huéspedes.';
 end if;
 new.planning_revision:=old.planning_revision+1;
 return new;
end $$;
revoke all on function private.hl_planning_revision_guard() from public,anon,authenticated;
create trigger zzzz_planning_revision before insert or update on public.reservas for each row execute function private.hl_planning_revision_guard();

-- Retain the contracted unit in the financial projection only. The actual reservation
-- and guest room IDs are cleared. Folios and payments stay identifiable while pending.
create function private.hl_planning_financial_rooms(r public.reservas) returns public.reservas
language plpgsql immutable set search_path='' as $$
declare u jsonb; rid bigint;
begin
 for u in select value from jsonb_array_elements(r.planning_pending_rooms) loop
  rid:=(u->>'source')::bigint;
  r.habitaciones_ids:=array_append(r.habitaciones_ids,rid);
  r.habitacion_id:=coalesce(r.habitacion_id,rid);
  r.habitaciones_detalle:=r.habitaciones_detalle||jsonb_build_array(u->'detail');
 end loop;
 return r;
end $$;
revoke all on function private.hl_planning_financial_rooms(public.reservas) from public,anon,authenticated;

-- Reuse existing invariants. Abort rather than patching an unexpected version.
do $patch$
declare f regprocedure; s text; a text;
begin
 f:='private.enforce_reservation_room_integrity()'::regprocedure;
 s:=pg_get_functiondef(f);a:='if coalesce(array_length(v_room_ids,1),0)=0 then';
 if strpos(s,a)=0 then raise exception 'Unexpected integrity guard'; end if;
 execute replace(s,a,a||$body$
    if new.planning_pending_rooms<>'[]'::jsonb and new.estado in ('confirmada','pendiente','tentativa') then return new; end if;
$body$);
 foreach f in array array['private.hl_sync_reservation_folios_internal_legacy(bigint)'::regprocedure,'private.hl_sync_reservation_folios_internal(bigint)'::regprocedure] loop
  s:=pg_get_functiondef(f);a:='if not found then return; end if;';
  if strpos(s,a)=0 then raise exception 'Unexpected folio projection'; end if;
  execute replace(s,a,a||$body$
  if r.planning_pending_rooms<>'[]'::jsonb then r:=private.hl_planning_financial_rooms(r);end if;
$body$);
 end loop;
 f:='private.hl_preserve_group_guest_count_on_room_removal()'::regprocedure;
 s:=pg_get_functiondef(f);a:='if old.estado<>''alojado''';
 if strpos(s,a)=0 then raise exception 'Unexpected guest count guard';end if;
 execute replace(s,a,'if new.planning_pending_rooms=old.planning_pending_rooms and old.estado<>''alojado''');
 f:='private.hl_keep_single_room_move_consistent()'::regprocedure;
 s:=pg_get_functiondef(f);a:='if cardinality(coalesce(v_room_ids';
 if strpos(s,a)=0 then raise exception 'Unexpected unit guard';end if;
 execute replace(s,a,'if new.planning_pending_rooms<>''[]''::jsonb or cardinality(coalesce(v_room_ids');
end $patch$;

-- Allocate a floating category hold per night, giving larger parties priority.
-- No physical block is saved. Booking another free unit recomputes the pool.
create function private.hl_planning_pool(pid uuid,a date,b date)
returns table(night date,unit bigint)
language plpgsql stable set search_path='' as $$
declare p record; last_day date; taken bigint[]; candidate bigint;
begin
 for p in
  select dt::date as day,x->>'category' as category,(x->>'places')::integer as places,x->>'key' as token
  from public.reservas r cross join lateral jsonb_array_elements(r.planning_pending_rooms) x
  cross join lateral generate_series(greatest((x->>'start')::date,a)::timestamp,(least((x->>'end')::date,b)-1)::timestamp,interval '1 day') dt
  where r.property_id=pid and r.planning_pending_rooms<>'[]'::jsonb and not r.no_show and r.estado in ('confirmada','tentativa','pendiente')
    and r.fecha_entrada<b and r.fecha_salida>a
  order by day,places desc,token
 loop
  if last_day is distinct from p.day then taken:='{}';last_day:=p.day;end if;
  select h.id into candidate from public.habitaciones h where h.property_id=pid and h.activa and h.tipo=p.category
   and h.capacidad>=p.places and h.estado not in ('mantenimiento','fuera_servicio') and not(h.id=any(taken))
   and not exists(select from public.bloqueos l where l.property_id=pid and l.habitacion_id=h.id and l.fecha_desde<=p.day and l.fecha_hasta>p.day)
   and not exists(select from public.reservas z where z.property_id=pid and not z.no_show and z.estado not in ('cancelada','fusionada','finalizada')
    and h.id=any(z.habitaciones_ids||array[z.habitacion_id])
    and public.hl_reservation_room_start_date(z.habitaciones_detalle,h.id,z.fecha_entrada)-case when z.early_checkin then 1 else 0 end<=p.day
    and (public.hl_reservation_room_effective_end_date(z.habitaciones_detalle,z.room_checkout_dates,h.id,z.fecha_salida)+case when z.late_checkout or z.tipo_estadia='day_use' then 1 else 0 end)>p.day)
   order by h.capacidad,coalesce(h.online_bookable,true),h.id limit 1;
  if candidate is null then raise exception using errcode='23P01',message=format('Falta cupo de %s para una reserva sin asignar el %s.',p.category,p.day);end if;
  taken:=array_append(taken,candidate);night:=p.day;unit:=candidate;return next;
 end loop;
end $$;
revoke all on function private.hl_planning_pool(uuid,date,date) from public,anon,authenticated;

create function private.hl_validate_planning_pool() returns trigger language plpgsql security definer set search_path='' as $$
declare pid uuid; a date; b date;
begin
 if tg_op='DELETE' then pid:=old.property_id;else pid:=new.property_id;end if;
 if tg_table_name='reservas' then
  a:=new.fecha_entrada-1;b:=new.fecha_salida+1;
 elsif tg_table_name='bloqueos' then
  a:=new.fecha_desde;b:=new.fecha_hasta;
 else
  a:=public.hl_operational_date(pid);b:='infinity'::date;
 end if;
 perform pg_advisory_xact_lock(hashtextextended('planning-pool:'||pid::text,0));
 perform 1 from private.hl_planning_pool(pid,greatest(a,public.hl_operational_date(pid)),b);
 return null;
end $$;
revoke all on function private.hl_validate_planning_pool() from public,anon,authenticated;
create trigger planning_validate_pool after insert or update of habitaciones_ids,habitacion_id,habitaciones_detalle,planning_pending_rooms,estado,no_show,fecha_entrada,fecha_salida,early_checkin,late_checkout,room_checkout_dates on public.reservas for each row execute function private.hl_validate_planning_pool();
create trigger planning_validate_pool after insert or update on public.bloqueos for each row execute function private.hl_validate_planning_pool();
create trigger planning_validate_pool after delete or update of activa,capacidad,tipo,estado on public.habitaciones for each row execute function private.hl_validate_planning_pool();

do $patch$
declare s text; a text;
begin
 s:=pg_get_functiondef('public.hl_public_booking_availability(text,date,date,integer)'::regprocedure);
 a:='and private.hl_rate_restriction_reason(e.property_id,h.id,p_check_in,p_check_out) is null';
 if strpos(s,a)=0 then raise exception 'Unexpected booking filter';end if;
 execute replace(s,a,a||' and h.id not in (select unit from private.hl_planning_pool(e.property_id,p_check_in,p_check_out))');
 s:=pg_get_functiondef('public.hl_channel_inventory_snapshot(uuid,date,date)'::regprocedure);
 a:='left join reserved_by_type r on r.room_type=t.room_type and r.stay_date=d.stay_date';
 if strpos(s,a)=0 or strpos(s,'coalesce(r.reserved,0)')=0 then raise exception 'Unexpected distribution projection';end if;
 s:=replace(s,'coalesce(r.reserved,0)','(coalesce(r.reserved,0)+u.qty)');
 execute replace(s,a,a||$body$
 left join lateral (select count(*)::int qty from public.reservas v cross join lateral jsonb_array_elements(v.planning_pending_rooms) x
  where v.property_id=p_property_id and v.planning_pending_rooms<>'[]'::jsonb and not v.no_show and v.estado in ('confirmada','tentativa','pendiente')
   and x->>'category'=t.room_type and (x->>'start')::date<=d.stay_date and (x->>'end')::date>d.stay_date) u on true
$body$);
end $patch$;

-- During a change of physical allocation the sold nightly schedule must be kept.
-- Do not replace historical amounts with today's room calendar.
do $patch$
declare s text; a text;
begin
 s:=pg_get_functiondef('private.hl_refresh_reservation_nightly_rates_on_update()'::regprocedure);
 a:='if existing_entry is not null then';
 if strpos(s,a)=0 then raise exception 'Unexpected nightly snapshot';end if;
 execute replace(s,a,$body$
      if coalesce(current_setting('app.hl_planning_assignment',true),'')=new.id::text then
        select e into existing_entry from jsonb_array_elements(d->'tarifas_por_noche') e where e->>'fecha'=v_day::text limit 1;
        existing_entry:=coalesce(existing_entry,jsonb_build_object('fecha',v_day,'tarifa_neta',v_new_rate,'fuente','snapshot_average_fallback'));
      end if;
      if existing_entry is not null then
$body$);
 s:=pg_get_functiondef('private.hl_checkin_rooms_confirmed_core(bigint,bigint[],boolean)'::regprocedure);
 a:='and lower(coalesce(e->>''segment_role'','''')) in(''previous_room'',''transient_room'')';
 if strpos(s,a)=0 then raise exception 'Unexpected checkin';end if;
 execute replace(s,a,$body$and (lower(coalesce(e->>'segment_role','')) in('previous_room','transient_room')
        or (e ? 'planning_chain' and e->>'segment_role'='scheduled_room' and (e->>'fecha_entrada')::date>v_stay_date))$body$);
 -- A middle segment has two boundaries. The original routine uses one split date.
 s:=pg_get_functiondef('private.hl_materialize_due_room_moves()'::regprocedure);
 a:='and nullif(x->>''split_effective_date'','''')::date=v_split';
 if strpos(s,a)=0 then raise exception 'Unexpected transfer';end if;
 execute replace(s,a,$body$and coalesce(nullif(x->>'planning_move_out','')::date,nullif(x->>'split_effective_date','')::date)=v_split$body$);
end $patch$;

create function private.hl_planning_ledger(pid uuid,rid bigint) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_array(
  (select jsonb_agg(to_jsonb(p)-'folio_id'-'charge_allocations'-'updated_at' order by id) from public.pagos p where property_id=pid and reserva_id=rid),
  (select jsonb_agg(to_jsonb(c) order by id) from public.hotel_cash_movements c where property_id=pid and reservation_id=rid),
  (select jsonb_agg(to_jsonb(a) order by payment_id,currency) from (select payment_id,currency,sum(amount) amount from public.hotel_folio_payment_allocations where property_id=pid and reservation_id=rid group by 1,2) a),
  (select jsonb_agg(jsonb_build_array(i.id,i.status,i.currency,i.total,i.tax,i.invoice_document_id) order by i.id) from public.hotel_folio_items i
    where property_id=pid and reservation_id=rid and (i.invoice_document_id is not null or (i.source_type<>'lodging' and coalesce(i.metadata->>'auto_synced','false')<>'true'))),
  (select jsonb_object_agg(currency,amount) from (select currency,round(sum(total),2) amount from public.hotel_folio_items where property_id=pid and reservation_id=rid and status='active' group by currency) a)
 )
$$;
revoke all on function private.hl_planning_ledger(uuid,bigint) from public,anon,authenticated;

create function private.hl_change_planning_room(p_property uuid,p_reservation bigint,p_revision bigint,p_action text,p_room bigint,p_parts jsonb,p_token uuid,p_reason text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 r public.reservas; saved public.reservas; h public.habitaciones; src public.habitaciones;
 u jsonb; d jsonb; extras jsonb:='[]'; parts jsonb:='[]'; pending jsonb; ids bigint[]; ledger jsonb; prev bigint; dest bigint; source bigint;
 a date; b date; start_at date; end_at date; expected date; part jsonb; i int:=0; n int; people int; beds int;
 reason text:=btrim(p_reason); token uuid:=gen_random_uuid(); title text; old_flag text; old_group text; pos int; guests jsonb; roster jsonb;
begin
 if auth.uid() is null or not coalesce(private.hl_operational_property_role(p_property,array['owner','admin','manager','reception']::text[]),false)
 then raise exception using errcode='42501',message='No tenés permisos para operar el Planning de esta propiedad.';end if;
 select * into r from public.reservas where property_id=p_property and id=p_reservation for update;
 if not found or r.planning_revision is distinct from p_revision then raise exception using errcode='40001',message='La reserva cambió. Actualizá el Planning y volvé a abrirla.';end if;
 if p_action is null or p_action not in ('split','unassign','assign') or p_room is null then raise exception 'Acción de Planning inválida.';end if;
 if r.estado is null or r.estado not in ('confirmada','pendiente','tentativa') or r.no_show or r.tipo_estadia<>'overnight' or r.room_checkout_dates<>'{}'::jsonb
 then raise exception 'Solo se pueden editar estadías por noche antes del ingreso.';end if;
 if exists(select from public.hotel_channel_booking_state where property_id=p_property and reservation_id=r.id)
 then raise exception 'Este alojamiento está vinculado a una importación. Usá la gestión del canal.';end if;
 if exists(select from public.hotel_access_grants where property_id=p_property and reservation_id=r.id and status in ('prepared','active'))
 then raise exception 'Revisá las llaves emitidas antes de modificar esta habitación.';end if;
 if exists(select from public.hotel_folio_items where property_id=p_property and reservation_id=r.id and status='active' and source_type='lodging' and invoice_document_id is not null)
 then raise exception 'El alojamiento ya está facturado.';end if;
 if coalesce(length(reason),0) not between 3 and 240 then raise exception 'Escribí el motivo de la operación.';end if;
 pending:=r.planning_pending_rooms;
 if p_action='assign' then
  select x,idx-1 into u,pos from jsonb_array_elements(pending) with ordinality t(x,idx) where x->>'key'=p_token::text;
  if u is null then raise exception 'La unidad ya no está pendiente.';end if;
  source:=(u->>'source')::bigint;d:=u->'detail';pending:=pending-pos;
 else
  source:=p_room;
  if not coalesce(source=any(r.habitaciones_ids),false) then raise exception 'La habitación ya no pertenece a la reserva.';end if;
  select x into d from jsonb_array_elements(r.habitaciones_detalle) x where x->>'habitacion_id'=source::text;
  if d is null and cardinality(r.habitaciones_ids)=1 then
   d:=jsonb_build_object('habitacion_id',source,'huespedes',r.cantidad_huespedes,'tarifa_noche',r.tarifa_noche);
  end if;
 end if;
 if d is null or coalesce((d->>'movement_locked')::boolean,false) or d->>'checked_in_at' is not null or d->>'segment_role' in ('previous_room','cancelled_room','transient_room')
 then raise exception 'Revisá la unidad, su ingreso y el bloqueo de movimiento.';end if;
 if p_action='split' and (pending<>'[]'::jsonb or d ? 'planning_chain') then raise exception 'Asigná las unidades pendientes o elegí un tramo sin dividir.';end if;
 select * into src from public.habitaciones where property_id=p_property and id=source;
 if not found then raise exception 'No se encontró la habitación de origen.';end if;
 start_at:=coalesce((d->>'fecha_entrada')::date,r.fecha_entrada);end_at:=coalesce((d->>'fecha_salida')::date,r.fecha_salida);
 if (p_action<>'assign' and start_at<public.hl_operational_date(p_property)) or start_at>=end_at or end_at<=public.hl_operational_date(p_property) then raise exception 'No se pueden modificar noches pasadas.';end if;
 people:=greatest(1,coalesce((d->>'huespedes')::int,r.cantidad_huespedes));beds:=greatest(1,people-coalesce((d->>'shared_children')::int,0));
 d:=d||jsonb_build_object('fecha_entrada',start_at,'fecha_salida',end_at,'categoria_vendida',coalesce(d->>'categoria_vendida',src.tipo),'tarifa_noche',coalesce((d->>'tarifa_noche')::numeric,r.tarifa_noche,0));
 ledger:=private.hl_planning_ledger(p_property,r.id);
 if p_action='unassign' then
  title:='Habitación desasignada';
  select jsonb_agg(id) into guests from public.hotel_reservation_guests where property_id=p_property and reservation_id=r.id and room_id=source;
  select jsonb_agg(id) into roster from public.hotel_group_rooming where property_id=p_property and reservation_id=r.id and room_id=source;
  pending:=pending||jsonb_build_array(jsonb_build_object('key',token,'source',source,'category',src.tipo,'type_id',src.room_type_id,'detail',d,'start',start_at,'end',end_at,'places',beds,'guests',people,'reason',reason,'links',guests,'roster',roster));
  update public.hotel_reservation_guests set room_id=null where property_id=p_property and reservation_id=r.id and room_id=source;
  update public.hotel_group_rooming set room_id=null where property_id=p_property and reservation_id=r.id and room_id=source;
 elsif p_action='assign' then
  title:='Habitación asignada';dest:=p_room;
  select * into h from public.habitaciones where property_id=p_property and id=dest and activa and estado not in ('mantenimiento','fuera_servicio') and capacidad>=beds for share;
  if not found or h.tipo is distinct from u->>'category' or (u->>'type_id' is not null and h.room_type_id::text is distinct from u->>'type_id') or dest=any(r.habitaciones_ids)
   or exists(select from jsonb_array_elements(pending) x where x->>'source'=dest::text)
  then raise exception 'Elegí una habitación disponible de la misma categoría y capacidad suficiente.';end if;
  perform private.hl_assert_rate_restrictions(p_property,dest,start_at,end_at);
  parts:=jsonb_build_array(d||jsonb_build_object('habitacion_id',dest,'nombre',h.nombre,'categoria_asignada',h.tipo));
 else
  title:='Estadía dividida';expected:=start_at;
  if jsonb_typeof(p_parts) is distinct from 'array' or jsonb_array_length(p_parts) not between 2 and end_at-start_at then raise exception 'Indicá al menos dos tramos.';end if;
  if coalesce(jsonb_array_length(d->'occupancy_nights'),0)>0 then raise exception 'Revisá primero la ocupación variable por noche.';end if;
  n:=jsonb_array_length(p_parts);
  for part in select value from jsonb_array_elements(p_parts) loop
   i:=i+1;a:=(part->>'start')::date;b:=(part->>'end')::date;dest:=(part->>'room')::bigint;
   if a is distinct from expected or b is null or b<=a or b>end_at or (i=1 and dest is distinct from source) or
      (i>1 and dest=any(r.habitaciones_ids)) or exists(select from jsonb_array_elements(parts) x where x->>'habitacion_id'=dest::text)
   then raise exception 'Los tramos deben ser consecutivos, con habitaciones distintas y sin noches repetidas.';end if;
   select * into h from public.habitaciones where id=dest and property_id=p_property and activa and capacidad>=beds and estado not in ('mantenimiento','fuera_servicio') for share;
   if not found then raise exception 'La habitación está inactiva o no admite estas plazas.';end if;
   perform private.hl_assert_rate_restrictions(p_property,dest,a,b);
   extras:=jsonb_build_object('habitacion_id',dest,'nombre',h.nombre,'categoria_asignada',h.tipo,'fecha_entrada',a,'fecha_salida',b,'noches',b-a,
    'planning_chain',token,'segment_role',case when i=1 then 'active_room' else 'scheduled_room' end,'split_effective_date',case when i=1 then b else a end);
   if i>1 then extras:=extras||jsonb_build_object('moved_from_room_id',prev,'scheduled_move',true);end if;
   if i<n then extras:=extras||jsonb_build_object('moved_to_room_id',(p_parts->i->>'room')::bigint,'planning_move_out',b);end if;
   parts:=parts||jsonb_build_array(d||extras);prev:=dest;expected:=b;
  end loop;
  if expected<>end_at then raise exception 'Faltan noches de la reserva original.';end if;
 end if;


 -- Never remove other units. Link a re-assigned split back to its neighbors.
 if exists(select from unnest(r.habitaciones_ids) id where id<>source and not exists(select from jsonb_array_elements(r.habitaciones_detalle) x where x->>'habitacion_id'=id::text))
 then raise exception 'Hay otra habitación sin detalle. Completá la ficha antes de continuar.';end if;
 select coalesce(jsonb_agg(x order by idx),'[]') into extras from jsonb_array_elements(r.habitaciones_detalle) with ordinality t(x,idx)
  where x->>'habitacion_id' is distinct from source::text;
 if p_action='assign' and source<>dest and d ? 'planning_chain' then
  if exists(select from jsonb_array_elements(pending) x where x#>>'{detail,planning_chain}'=d->>'planning_chain') then raise exception 'Asigná primero los demás tramos a su habitación original.';end if;
  select coalesce(jsonb_agg(case when x->>'moved_from_room_id'=source::text then x||jsonb_build_object('moved_from_room_id',dest)
    when x->>'moved_to_room_id'=source::text then x||jsonb_build_object('moved_to_room_id',dest) else x end order by idx),'[]')
    into extras from jsonb_array_elements(extras) with ordinality t(x,idx);
 end if;
 if p_action='assign' and d->>'segment_role'='scheduled_room' then parts:=extras||parts;
 elsif r.habitacion_id=source or (p_action='assign' and (r.habitacion_id is null or d ? 'planning_chain')) then parts:=parts||extras;
 else parts:=extras||parts;end if;
 ids:=array(select (x->>'habitacion_id')::bigint from jsonb_array_elements(parts) with ordinality t(x,idx) where x->>'habitacion_id' is not null order by idx);
 if cardinality(ids)<>cardinality(r.habitaciones_ids)+(case when p_action='split' then n-1 when p_action='assign' then 1 else -1 end) then raise exception 'La lista de habitaciones no coincide con la reserva.';end if;
 old_flag:=current_setting('app.hl_planning_assignment',true);
 old_group:=current_setting('app.hl_group_room_operation',true);
 perform set_config('app.hl_planning_assignment',r.id::text,true);
 perform set_config('app.hl_group_room_operation','on',true);
 update public.reservas set habitacion_id=ids[1],habitaciones_ids=ids,habitaciones_detalle=parts,planning_pending_rooms=pending,
  alojamiento_id=coalesce((select alojamiento_id from public.habitaciones where property_id=p_property and id=ids[1]),r.alojamiento_id)
  where id=r.id and property_id=p_property returning * into saved;
 perform set_config('app.hl_planning_assignment',coalesce(old_flag,''),true);
 perform set_config('app.hl_group_room_operation',coalesce(old_group,''),true);
 if p_action='assign' then
  update public.hotel_reservation_guests set room_id=dest where property_id=p_property and reservation_id=r.id and room_id is null and (u->'links')?id::text;
  update public.hotel_group_rooming set room_id=dest where property_id=p_property and reservation_id=r.id and room_id is null and (u->'roster')?id::text;
  if source<>dest then perform private.hl_rebalance_split_payment_allocations(r.id,source,dest);end if;
 elsif p_action='split' then
  for part in select value from jsonb_array_elements(p_parts) offset 1 loop
   perform private.hl_rebalance_split_payment_allocations(r.id,source,(part->>'room')::bigint);
  end loop;
 end if;
 if (saved.fecha_entrada,saved.fecha_salida,saved.noches,saved.cantidad_huespedes,saved.precio_total,saved.subtotal,saved.iva_importe,saved.descuento_importe,saved.moneda,saved.estado)
  is distinct from (r.fecha_entrada,r.fecha_salida,r.noches,r.cantidad_huespedes,r.precio_total,r.subtotal,r.iva_importe,r.descuento_importe,r.moneda,r.estado)
  or saved.habitaciones_ids is distinct from ids or private.hl_planning_ledger(p_property,r.id) is distinct from ledger then
  raise exception 'La operación alteraría importes, cobros, folios o huéspedes. Se revirtió el cambio.';
 end if;
 insert into public.hotel_reservation_events(property_id,reservation_id,event_type,title,detail,payload,actor_user_id,actor_name)
 values(p_property,r.id,'room',title,reason,jsonb_build_object('action',p_action,'source',source,'destination',case when p_action='assign' then dest end,'segments',case when p_action='split' then p_parts end,'revision',saved.planning_revision),auth.uid(),'Recepción');
 return jsonb_build_object('ok',true,'reservation_id',r.id,'room_id',p_room,'revision',saved.planning_revision,'remaining_pending',jsonb_array_length(pending),'parts',cardinality(ids),'total',saved.precio_total);
end $$;
revoke all on function private.hl_change_planning_room(uuid,bigint,bigint,text,bigint,jsonb,uuid,text) from public,anon,authenticated;
grant execute on function private.hl_change_planning_room(uuid,bigint,bigint,text,bigint,jsonb,uuid,text) to authenticated;
create function public.hl_planning_room_action(p_property uuid,p_reservation bigint,p_revision bigint,p_action text,p_room bigint,p_parts jsonb,p_token uuid,p_reason text)
returns jsonb language sql security invoker set search_path='' as $$
 select private.hl_change_planning_room(p_property,p_reservation,p_revision,p_action,p_room,p_parts,p_token,p_reason)
$$;
revoke all on function public.hl_planning_room_action(uuid,bigint,bigint,text,bigint,jsonb,uuid,text) from public,anon,authenticated;
grant execute on function public.hl_planning_room_action(uuid,bigint,bigint,text,bigint,jsonb,uuid,text) to authenticated;
