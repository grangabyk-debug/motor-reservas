-- Shared quote validity: 15 calendar days ARS / 30 USD, never after arrival.
-- No historical rows rewritten. Existing active quotes cannot be sent/converted after arrival.
CREATE OR REPLACE FUNCTION public.hl_group_create_quote_atomic(p_property_id uuid, p_group_id uuid, p_version integer, p_quote_number text, p_status text, p_currency text, p_valid_until date, p_deposit_percent numeric, p_deposit_due_date date, p_terms text, p_internal_notes text, p_lines jsonb)
 RETURNS hotel_group_quotes
 LANGUAGE plpgsql
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_quote public.hotel_group_quotes%rowtype;
  v_arrival date;
  v_today date;
  v_max_valid date;
  v_line jsonb;
  v_category text;
  v_description text;
  v_quantity numeric;
  v_unit_price numeric;
  v_line_total numeric;
  v_metadata jsonb;
  v_accommodation numeric := 0;
  v_food numeric := 0;
  v_extras numeric := 0;
  v_taxes numeric := 0;
  v_discount numeric := 0;
  v_total numeric := 0;
begin
  if auth.uid() is null or not private.user_has_property_role(
    p_property_id,
    array['owner','manager','reception','admin','revenue','night_audit']
  ) then
    raise exception 'No tenés permisos para crear presupuestos de grupos.' using errcode = '42501';
  end if;

  if p_version is null or p_version < 1 then
    raise exception 'La versión del presupuesto no es válida.' using errcode = '22023';
  end if;
  if coalesce(trim(p_quote_number),'') = '' then
    raise exception 'El presupuesto necesita un número.' using errcode = '22023';
  end if;
  if p_status not in ('draft','sent','accepted','rejected','expired') then
    raise exception 'Estado de presupuesto no válido.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.hotel_groups
    where id = p_group_id and property_id = p_property_id
  ) then
    raise exception 'El grupo no pertenece a este hotel.' using errcode = '42501';
  end if;
  select arrival_date into v_arrival from public.hotel_groups where id=p_group_id and property_id=p_property_id;
  if v_arrival is not null and p_status in ('draft','sent') then
    v_today := (now() at time zone coalesce((select z.name from public.property_settings ps join pg_catalog.pg_timezone_names z on z.name=ps.settings->'preferences'->>'timezone' where ps.property_id=p_property_id),'America/Argentina/Buenos_Aires'))::date;
    v_max_valid := least(v_arrival,v_today+case when upper(coalesce(p_currency,'ARS'))='USD' then 30 else 15 end);
    p_valid_until := least(coalesce(p_valid_until,v_max_valid),v_max_valid);
    if p_valid_until<v_today then raise exception 'El vencimiento del presupuesto no puede ser anterior a hoy.' using errcode='22023'; end if;
  end if;
  if jsonb_typeof(coalesce(p_lines,'[]'::jsonb)) <> 'array' then
    raise exception 'Las líneas del presupuesto no son válidas.' using errcode = '22023';
  end if;

  for v_line in select value from jsonb_array_elements(coalesce(p_lines,'[]'::jsonb))
  loop
    v_category := coalesce(nullif(v_line->>'category',''),'extra');
    v_description := trim(coalesce(v_line->>'description',''));
    v_quantity := greatest(0,coalesce(nullif(v_line->>'quantity','')::numeric,0));
    v_unit_price := greatest(0,coalesce(nullif(v_line->>'unit_price','')::numeric,0));
    v_line_total := v_quantity * v_unit_price;
    v_metadata := coalesce(v_line->'metadata','{}'::jsonb);

    if v_category not in ('room','food','extra','tax','discount','other') then
      raise exception 'Categoría de línea no válida.' using errcode = '22023';
    end if;
    if v_description = '' then
      continue;
    end if;

    case v_category
      when 'room' then v_accommodation := v_accommodation + v_line_total;
      when 'food' then v_food := v_food + v_line_total;
      when 'tax' then v_taxes := v_taxes + v_line_total;
      when 'discount' then v_discount := v_discount + v_line_total;
      else v_extras := v_extras + v_line_total;
    end case;
  end loop;

  v_total := greatest(0,v_accommodation+v_food+v_extras+v_taxes-v_discount);

  insert into public.hotel_group_quotes(
    property_id,group_id,version,quote_number,status,valid_until,currency,
    accommodation_total,food_total,extras_total,taxes_total,discount_total,total,
    deposit_percent,deposit_due_date,terms,internal_notes,created_by,updated_at
  ) values (
    p_property_id,p_group_id,p_version,p_quote_number,p_status,p_valid_until,coalesce(nullif(p_currency,''),'ARS'),
    v_accommodation,v_food,v_extras,v_taxes,v_discount,v_total,
    greatest(0,least(100,coalesce(p_deposit_percent,0))),p_deposit_due_date,p_terms,p_internal_notes,auth.uid(),now()
  ) returning * into v_quote;

  for v_line in select value from jsonb_array_elements(coalesce(p_lines,'[]'::jsonb))
  loop
    v_category := coalesce(nullif(v_line->>'category',''),'extra');
    v_description := trim(coalesce(v_line->>'description',''));
    if v_description = '' then continue; end if;
    v_quantity := greatest(0,coalesce(nullif(v_line->>'quantity','')::numeric,0));
    v_unit_price := greatest(0,coalesce(nullif(v_line->>'unit_price','')::numeric,0));
    v_line_total := v_quantity * v_unit_price;
    v_metadata := coalesce(v_line->'metadata','{}'::jsonb);

    insert into public.hotel_group_quote_lines(
      property_id,quote_id,category,description,quantity,unit_price,total,sort_order,metadata
    ) values (
      p_property_id,v_quote.id,v_category,v_description,v_quantity,v_unit_price,v_line_total,
      coalesce(nullif(v_line->>'sort_order','')::integer,0),v_metadata
    );
  end loop;

  update public.hotel_groups
  set sales_stage='quoted',status='tentative',budget_total=v_total,
      budget_currency=coalesce(nullif(p_currency,''),'ARS'),updated_at=now()
  where id=p_group_id and property_id=p_property_id;

  return v_quote;
end;
$function$;

CREATE OR REPLACE FUNCTION public.hl_group_mark_quote_atomic(p_property_id uuid, p_quote_id uuid, p_status text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare
  v_quote public.hotel_group_quotes%rowtype;
  v_group public.hotel_groups%rowtype;
  v_blocks integer := 0;
begin
  if auth.uid() is null or not private.user_has_property_role(
    p_property_id,
    array['owner','manager','reception','admin','revenue','night_audit']
  ) then
    raise exception 'No tenés permisos para actualizar presupuestos de grupos.' using errcode = '42501';
  end if;
  if p_status not in ('sent','accepted','rejected') then
    raise exception 'Transición de presupuesto no válida.' using errcode = '22023';
  end if;

  select * into v_quote
  from public.hotel_group_quotes
  where id=p_quote_id and property_id=p_property_id
  for update;
  if not found then
    raise exception 'El presupuesto no pertenece a este hotel.' using errcode = '42501';
  end if;

  select * into v_group
  from public.hotel_groups
  where id=v_quote.group_id and property_id=p_property_id
  for update;
  if not found then
    raise exception 'El grupo no pertenece a este hotel.' using errcode = '42501';
  end if;

  if p_status='sent' then
    if v_quote.status not in ('draft','sent') or least(v_quote.valid_until,v_group.arrival_date)<(now() at time zone coalesce((select z.name from public.property_settings ps join pg_catalog.pg_timezone_names z on z.name=ps.settings->'preferences'->>'timezone' where ps.property_id=p_property_id),'America/Argentina/Buenos_Aires'))::date then
      raise exception 'El presupuesto ya no está vigente o fue procesado.' using errcode='22023';
    end if;
    if v_quote.status='sent' then return jsonb_build_object('quote_id',v_quote.id,'group_id',v_group.id,'status','sent','blocks_created',0); end if;
  end if;
  update public.hotel_group_quotes
  set status=p_status,
      sent_at=case when p_status='sent' then now() else sent_at end,
      accepted_at=case when p_status='accepted' then now() else accepted_at end,
      updated_at=now()
  where id=p_quote_id and property_id=p_property_id;

  if p_status='accepted' then
    update public.hotel_groups
    set sales_stage='confirmed',status='confirmed',budget_total=v_quote.total,
        budget_currency=v_quote.currency,updated_at=now()
    where id=v_group.id and property_id=p_property_id;

    update public.hotel_group_inventory_blocks
    set status='released',updated_at=now()
    where group_id=v_group.id and property_id=p_property_id and status<>'released';

    if v_group.arrival_date is not null
      and v_group.departure_date is not null
      and v_group.departure_date>v_group.arrival_date then
      insert into public.hotel_group_inventory_blocks(
        property_id,group_id,room_type,quantity,arrival_date,departure_date,status,release_date,notes
      )
      select
        p_property_id,v_group.id,
        coalesce(nullif(l.metadata->>'room_type',''),l.description),
        greatest(1,round(l.quantity)::integer),
        v_group.arrival_date,v_group.departure_date,'firm',v_group.release_date,
        'Creado desde '||coalesce(v_quote.quote_number,'presupuesto aceptado')
      from public.hotel_group_quote_lines l
      where l.property_id=p_property_id and l.quote_id=v_quote.id
        and l.category='room' and l.quantity>0;
      get diagnostics v_blocks = row_count;
    end if;
  end if;

  return jsonb_build_object(
    'quote_id',v_quote.id,
    'group_id',v_group.id,
    'status',p_status,
    'blocks_created',v_blocks
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.hl_convert_starter_quote_atomic(p_quote_id uuid, p_reservation jsonb)
 RETURNS reservas
 LANGUAGE plpgsql
 SET search_path TO 'public', 'private', 'pg_temp'
AS $function$
declare q public.hotel_group_quotes%rowtype; g public.hotel_groups%rowtype; r public.reservas%rowtype;
 pid uuid; d jsonb; lines jsonb:='[]'::jsonb; total_rate numeric:=0; nightly numeric; n integer; net numeric; expected_count integer; actual_count integer;
begin
 pid:=nullif(p_reservation->>'property_id','')::uuid;
 if auth.uid() is null or not private.user_has_property_role(pid,array['owner','manager','reception','admin','revenue','night_audit']) then raise exception 'No tenés permisos para convertir este presupuesto.' using errcode='42501'; end if;
 select * into q from public.hotel_group_quotes where id=p_quote_id and property_id=pid for update;
 if not found then raise exception 'Presupuesto no encontrado.'; end if;
 select * into g from public.hotel_groups where id=q.group_id and property_id=pid for update;
 if not found then raise exception 'Grupo no encontrado.'; end if;
 if q.status not in ('draft','sent') or (least(q.valid_until,g.arrival_date)<(now() at time zone coalesce((select z.name from public.property_settings ps join pg_catalog.pg_timezone_names z on z.name=ps.settings->'preferences'->>'timezone' where ps.property_id=pid),'America/Argentina/Buenos_Aires'))::date) then raise exception 'El presupuesto ya no está vigente o fue procesado.'; end if;
 if exists(select 1 from public.reservas where property_id=pid and group_id=q.group_id and estado<>'cancelada') then raise exception 'El presupuesto ya fue convertido en reserva.'; end if;
 if (p_reservation->>'fecha_entrada')::date is distinct from g.arrival_date or (p_reservation->>'fecha_salida')::date is distinct from g.departure_date or p_reservation->>'moneda' is distinct from q.currency or (p_reservation->>'cantidad_huespedes')::int is distinct from g.estimated_pax then raise exception 'Las fechas, moneda y huéspedes deben coincidir con el presupuesto. Si cambiaron, generá uno nuevo.'; end if;
 n:=g.departure_date-g.arrival_date;if n<1 then raise exception 'Estadía inválida.'; end if;
 if exists(select 1 from public.hotel_group_quote_lines where quote_id=q.id and property_id=pid and category<>'room') then raise exception 'Este presupuesto contiene conceptos adicionales. Generá una cotización de alojamiento para convertirlo.'; end if;
 if coalesce((p_reservation->>'descuento_importe')::numeric,0)>0 then raise exception 'Para cambiar el precio del presupuesto, generá uno nuevo.'; end if;
 select coalesce(sum(quantity),0)::int into expected_count from public.hotel_group_quote_lines where quote_id=q.id and property_id=pid and category='room';
 actual_count:=jsonb_array_length(coalesce(p_reservation->'habitaciones_detalle','[]'::jsonb));
 if expected_count<1 or expected_count<>actual_count then raise exception 'La cantidad de habitaciones no coincide con el presupuesto.'; end if;
 if exists(select 1 from (select coalesce(nullif(metadata->>'room_type',''),description) as typ,sum(quantity) as qty from public.hotel_group_quote_lines where quote_id=q.id and property_id=pid and category='room' group by 1) a full join (select x->>'categoria_vendida' as typ,count(*) as qty from jsonb_array_elements(p_reservation->'habitaciones_detalle') x group by 1) b using(typ) where a.qty is distinct from b.qty) then raise exception 'Las categorías de habitación no coinciden con el presupuesto.'; end if;
 for d in select value from jsonb_array_elements(p_reservation->'habitaciones_detalle') loop
  select sum((metadata->>'nightly_rate')::numeric*quantity)/nullif(sum(quantity),0) into nightly from public.hotel_group_quote_lines where quote_id=q.id and property_id=pid and category='room' and coalesce(nullif(metadata->>'room_type',''),description)=d->>'categoria_vendida';
  if nightly is null or nightly<0 then raise exception 'El precio original no puede verificarse. Generá un presupuesto nuevo.'; end if;
  total_rate:=total_rate+nightly;
  lines:=lines||jsonb_build_array(d||jsonb_build_object('tarifa_noche',nightly,'tarifa_fuente','manual','tarifa_manual',true));
 end loop;
 net:=total_rate*n;
 select * into r from public.hl_create_reservation_atomic(p_reservation||jsonb_build_object('group_id',q.group_id,'habitaciones_detalle',lines,'tarifa_noche',total_rate,'subtotal',net,'precio_sin_impuestos_nacionales',net,'precio_total',q.total,'codigo_canal',q.quote_number,'canal_reserva','Directa · Presupuesto'),'[]'::jsonb);
 if abs(r.precio_total-q.total)>.01 or r.moneda is distinct from q.currency then raise exception 'El precio final ya no coincide con el presupuesto. No se creó la reserva; revisá los impuestos o generá un presupuesto nuevo.'; end if;
 update public.hotel_group_quotes set status='accepted',accepted_at=now(),updated_at=now() where id=q.id and property_id=pid;
 update public.hotel_groups set status='confirmed',sales_stage='confirmed',updated_at=now() where id=q.group_id and property_id=pid;
 update public.hotel_group_inventory_blocks set status='released',updated_at=now() where group_id=q.group_id and property_id=pid and status<>'released';
 return r;
end;$function$;
