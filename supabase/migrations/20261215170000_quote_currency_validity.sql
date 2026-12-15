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
  v_default_days integer;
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
    select case when settings->>(case when p_currency='USD' then 'quote_validity_days_usd' else 'quote_validity_days' end) in ('15','30','60','90') then (settings->>(case when p_currency='USD' then 'quote_validity_days_usd' else 'quote_validity_days' end))::integer else case when p_currency='USD' then 30 else 15 end end into v_default_days from public.property_settings where property_id=p_property_id;
    v_max_valid := least(v_arrival,v_today+90);
    p_valid_until := least(coalesce(p_valid_until,v_today+coalesce(v_default_days,case when p_currency='USD' then 30 else 15 end)),v_max_valid);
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


create or replace function public.hl_set_quote_currency_default_days(p_property_id uuid,p_currency text,p_days integer)
returns integer language plpgsql security invoker set search_path=public,private,pg_temp as $$
declare k text;
begin
 if auth.uid() is null or not private.user_has_property_role(p_property_id,array['owner','manager']) then raise exception 'No tenés permisos para cambiar la vigencia predeterminada.' using errcode='42501';end if;
 if p_currency is null or p_currency not in ('ARS','USD') or p_days is null or p_days not in (15,30,60,90) then raise exception 'Moneda o vigencia no válida.' using errcode='22023';end if;
 k:=case when p_currency='USD' then 'quote_validity_days_usd' else 'quote_validity_days' end;
 insert into public.property_settings(property_id,settings,updated_at,updated_by) values(p_property_id,jsonb_build_object(k,p_days),now(),auth.uid())
 on conflict(property_id) do update set settings=jsonb_set(coalesce(public.property_settings.settings,'{}'::jsonb),array[k],to_jsonb(p_days),true),updated_at=now(),updated_by=auth.uid();
 return p_days;
end $$;
revoke all on function public.hl_set_quote_currency_default_days(uuid,text,integer) from public,anon;
grant execute on function public.hl_set_quote_currency_default_days(uuid,text,integer) to authenticated;
