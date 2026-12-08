-- Candidate from existing isolated fixture; not a production migration.
CREATE OR REPLACE FUNCTION private.enforce_reservation_room_integrity()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
declare
  v_room_id bigint;
  v_room_ids bigint[];
  v_room_label text;
  v_old_count integer;
  v_new_count integer;
  v_ops jsonb:='{}'::jsonb;
  v_checkin time:='14:00';
  v_checkout time:='10:00';
  v_cutoff time:='05:00';
  v_arrival time;
  v_departure time;
  v_start timestamp;
  v_end timestamp;
  v_room_start date;
  v_room_end date;
  v_room_start_ts timestamp;
  v_room_end_ts timestamp;
  v_merge_secondary bigint;
begin
  if tg_op='UPDATE' then
    v_old_count:=coalesce(array_length(old.habitaciones_ids,1),case when old.habitacion_id is null then 0 else 1 end);
    v_new_count:=coalesce(array_length(new.habitaciones_ids,1),case when new.habitacion_id is null then 0 else 1 end);
    if v_old_count>1 and v_new_count<v_old_count and old.habitaciones_ids is distinct from new.habitaciones_ids and coalesce(current_setting('app.hl_group_room_operation',true),'')<>'on' then
      -- The merge RPC already sets this transaction-local secondary ID.
      -- Only permit archival after the same-property primary owns every old room.
      if not (
        coalesce(current_setting('app.hl_merge_secondary_id',true),'')=old.id::text
        and new.estado='fusionada'
        and new.property_id=old.property_id
        and new.merged_into_id is not null and new.merged_into_id<>old.id
        and new.habitacion_id is null and v_new_count=0
        and exists (
          select 1 from public.reservas target
          where target.id=new.merged_into_id and target.property_id=old.property_id
            and target.estado not in ('cancelada','finalizada','fusionada')
            and coalesce(target.no_show,false)=false
            and coalesce(old.habitaciones_ids,'{}'::bigint[]) <@ coalesce(target.habitaciones_ids,'{}'::bigint[])
        )
      ) then
      raise exception using errcode='23P01',message='La reserva ocupa varias habitaciones. Usá una operación grupal para modificar su asignación.';
      end if;
    end if;
    if new.room_checkout_dates is distinct from old.room_checkout_dates
      and new.habitacion_id is not distinct from old.habitacion_id
      and new.habitaciones_ids is not distinct from old.habitaciones_ids
      and new.fecha_entrada is not distinct from old.fecha_entrada
      and new.fecha_salida is not distinct from old.fecha_salida
      and new.tipo_estadia is not distinct from old.tipo_estadia
      and new.hora_llegada_estimada is not distinct from old.hora_llegada_estimada
      and new.hora_salida_estimada is not distinct from old.hora_salida_estimada then
      return new;
    end if;
  end if;

  new.tipo_estadia:=coalesce(nullif(new.tipo_estadia,''),'overnight');
  if new.tipo_estadia not in('overnight','day_use') then raise exception using errcode='22023',message='Tipo de estadía inválido.'; end if;
  select coalesce(operational_settings,'{}'::jsonb) into v_ops from public.hotel_os_settings where property_id=new.property_id;
  v_ops:=coalesce(v_ops,'{}'::jsonb);
  v_checkin:=private.hl_safe_time(v_ops->>'checkin_time','14:00'::time);
  v_checkout:=private.hl_safe_time(v_ops->>'checkout_time','10:00'::time);
  v_cutoff:=private.hl_safe_time(v_ops->>'business_day_cutoff','05:00'::time);
  v_arrival:=private.hl_safe_time(new.hora_llegada_estimada,v_checkin);
  v_departure:=private.hl_safe_time(new.hora_salida_estimada,v_checkout);
  new.hora_llegada_estimada:=to_char(v_arrival,'HH24:MI');
  new.hora_salida_estimada:=to_char(v_departure,'HH24:MI');

  if new.fecha_entrada is null or new.fecha_salida is null then raise exception using errcode='22007',message='La reserva necesita fecha de entrada y salida.'; end if;
  if new.fecha_salida<new.fecha_entrada then raise exception using errcode='22007',message='La fecha de salida no puede ser anterior a la entrada.'; end if;
  if new.tipo_estadia='day_use' and new.fecha_salida<>new.fecha_entrada then raise exception using errcode='22007',message='Day Use debe comenzar y terminar el mismo día.'; end if;
  v_start:=new.fecha_entrada::timestamp+v_arrival;
  v_end:=new.fecha_salida::timestamp+v_departure;
  if v_end<=v_start then raise exception using errcode='22007',message='La hora de salida debe ser posterior a la hora de entrada.'; end if;
  new.ocupacion_desde_local:=v_start;
  new.ocupacion_hasta_local:=v_end;
  new.fecha_operativa:=case when new.tipo_estadia='overnight' and v_arrival<v_cutoff then new.fecha_entrada-1 else new.fecha_entrada end;
  new.noches:=case when new.tipo_estadia='day_use' then 0 else greatest(1,new.fecha_salida-new.fecha_operativa) end;

  if new.estado in('cancelada','finalizada','fusionada') or coalesce(new.no_show,false) then return new; end if;
  select coalesce(array_agg(distinct x order by x),array[]::bigint[]) into v_room_ids from unnest(coalesce(new.habitaciones_ids,array[]::bigint[])||array[new.habitacion_id]) x where x is not null;
  if coalesce(array_length(v_room_ids,1),0)=0 then
    if coalesce(current_setting('app.hl_import_mode',true),'')='on' and coalesce(new.codigo_canal,'') like 'BDC:%' then return new; end if;
    raise exception using errcode='23502',message='La reserva necesita al menos una habitación.';
  end if;

  begin
    v_merge_secondary:=nullif(current_setting('app.hl_merge_secondary_id',true),'')::bigint;
  exception when others then
    v_merge_secondary:=null;
  end;

  foreach v_room_id in array v_room_ids loop
    v_room_start:=public.hl_reservation_room_start_date(new.habitaciones_detalle,v_room_id,new.fecha_entrada);
    v_room_end:=public.hl_reservation_room_effective_end_date(new.habitaciones_detalle,new.room_checkout_dates,v_room_id,new.fecha_salida);
    if coalesce(new.room_checkout_dates,'{}'::jsonb) ? v_room_id::text then continue; end if;
    if v_room_end<v_room_start or (v_room_end=v_room_start and new.tipo_estadia<>'day_use') then
      if coalesce(new.room_checkout_dates,'{}'::jsonb)?v_room_id::text then continue; end if;
      raise exception using errcode='22007',message='Cada habitación necesita una salida posterior a su entrada.';
    end if;
    v_room_start_ts:=v_room_start::timestamp+v_arrival;
    v_room_end_ts:=v_room_end::timestamp+v_departure;
    if v_room_end_ts<=v_room_start_ts then
      raise exception using errcode='22007',message='La hora de salida de la habitación debe ser posterior a la entrada.';
    end if;
    select coalesce(nullif(trim(h.nombre),''),h.id::text) into v_room_label from public.habitaciones h where h.id=v_room_id and h.property_id=new.property_id;
    v_room_label:=coalesce(v_room_label,v_room_id::text);
    perform pg_advisory_xact_lock(hashtextextended(new.property_id::text||':'||v_room_id::text,0));

    if exists(
      select 1
      from public.reservas r
      where r.property_id=new.property_id
        and r.id<>coalesce(new.id,-1)
        and (v_merge_secondary is null or r.id<>v_merge_secondary)
        and r.estado not in('cancelada','fusionada')
        and coalesce(r.no_show,false)=false
        and v_room_id=any(coalesce(r.habitaciones_ids,array[]::bigint[])||array[r.habitacion_id])
        and tsrange(
          public.hl_reservation_room_start_date(r.habitaciones_detalle,v_room_id,r.fecha_entrada)::timestamp+private.hl_safe_time(r.hora_llegada_estimada,v_checkin),
          greatest(
            public.hl_reservation_room_effective_end_date(r.habitaciones_detalle,r.room_checkout_dates,v_room_id,r.fecha_salida)::timestamp+private.hl_safe_time(r.hora_salida_estimada,v_checkout),
            public.hl_reservation_room_start_date(r.habitaciones_detalle,v_room_id,r.fecha_entrada)::timestamp+private.hl_safe_time(r.hora_llegada_estimada,v_checkin)
          ),
          '[)'
        ) && tsrange(v_room_start_ts,v_room_end_ts,'[)')
    ) then
      raise exception using errcode='23P01',message=format('La habitación %s ya está ocupada durante parte de ese horario.',v_room_label);
    end if;

    if exists(
      select 1
      from public.bloqueos b
      where b.property_id=new.property_id
        and b.habitacion_id=v_room_id
        and tsrange(b.fecha_desde::timestamp,b.fecha_hasta::timestamp,'[)')&&tsrange(v_room_start_ts,v_room_end_ts,'[)')
        and not (
          lower(trim(coalesce(b.motivo,'')))='mantenimiento'
          and b.fecha_desde=v_room_end
          and coalesce(new.late_checkout,false)=false
          and exists (
            select 1
            from jsonb_array_elements(
              case when jsonb_typeof(new.habitaciones_detalle)='array' then new.habitaciones_detalle else '[]'::jsonb end
            ) d
            where coalesce(d->>'habitacion_id','') ~ '^\d+$'
              and (d->>'habitacion_id')::bigint=v_room_id
              and coalesce(nullif(d->>'maintenance_checkout_ack','')::boolean,false)=true
              and coalesce(d->>'maintenance_checkout_block_id','') ~ '^\d+$'
              and (d->>'maintenance_checkout_block_id')::bigint=b.id
              and coalesce(d->>'maintenance_checkout_date','')=v_room_end::text
          )
        )
    ) then
      raise exception using errcode='23P01',message=format('La habitación %s tiene un bloqueo operativo durante ese horario.',v_room_label);
    end if;
  end loop;
  return new;
end
$function$;
