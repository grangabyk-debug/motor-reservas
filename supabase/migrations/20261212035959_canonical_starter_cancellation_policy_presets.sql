CREATE OR REPLACE FUNCTION public.hl_seed_cancellation_policies(p_property_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  -- Starter presets are a fixed product template, not a live copy of any hotel's settings.
  -- Never recreate presets for an existing hotel that has customized or archived its policies.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_property_id::text,48301));
  if exists(select 1 from public.hotel_cancellation_policies where property_id=p_property_id) then return; end if;
  insert into public.hotel_cancellation_policies(
    property_id,code,name,description,policy_type,language,currency,
    cancellation_rules,no_show_rule,early_checkout_rule,
    prepayment_required,prepayment_percent,active,is_default,visible_in_booking_engine
  )
  values
    (p_property_id,'FLEX','Flexible','Cancelación sin cargo hasta 3 días antes del check-in. Luego se cobra 1 noche.','flexible','es-AR','ARS',
      '[{"value":0,"charge_type":"none","min_days_before":3},{"value":1,"charge_type":"nights","min_days_before":0}]'::jsonb,
      '{"value":1,"charge_type":"nights"}'::jsonb,'{"value":1,"charge_type":"nights"}'::jsonb,false,0,true,true,true),
    (p_property_id,'FREE-INTERNAL','Cancelación libre','Sin penalidad por cancelación, No Show ni CheckOut anticipado.','custom','es-AR','ARS',
      '[{"value":0,"charge_type":"none","min_days_before":0}]'::jsonb,
      '{"value":0,"charge_type":"none"}'::jsonb,'{"value":0,"charge_type":"none"}'::jsonb,false,0,true,false,false),
    (p_property_id,'NR','No Reembolsable','Tarifa no reembolsable. La cancelación y el No Show implican una penalidad del 100% del total de la reserva.','non_refundable','es-AR','ARS',
      '[{"value":100,"charge_type":"percent","min_days_before":0}]'::jsonb,
      '{"value":100,"charge_type":"percent"}'::jsonb,'{"value":100,"charge_type":"percent"}'::jsonb,true,100,true,false,true)
  on conflict(property_id,code) do nothing;
end;
$function$;
revoke all on function public.hl_seed_cancellation_policies(uuid) from public,anon,authenticated;
grant execute on function public.hl_seed_cancellation_policies(uuid) to service_role;
