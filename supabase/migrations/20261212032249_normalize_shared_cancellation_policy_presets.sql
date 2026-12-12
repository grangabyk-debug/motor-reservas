CREATE OR REPLACE FUNCTION public.hl_seed_cancellation_policies(p_property_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  insert into public.hotel_cancellation_policies(
    property_id,code,name,description,policy_type,language,currency,
    cancellation_rules,no_show_rule,early_checkout_rule,
    prepayment_required,prepayment_percent,active,is_default,visible_in_booking_engine
  )
  values
    (p_property_id,'FLEX','Flexible','Cancelación sin cargo hasta 3 días antes del check-in. Luego se cobra 1 noche.','flexible','es-AR','ARS',
      '[{"min_days_before":3,"charge_type":"none","value":0},{"min_days_before":0,"charge_type":"nights","value":1}]'::jsonb,
      '{"charge_type":"nights","value":1}'::jsonb,'{"charge_type":"nights","value":1}'::jsonb,false,0,true,true,true),
    (p_property_id,'NR','No Reembolsable','Tarifa anticipada no reembolsable. Requiere el pago del 100% y la cancelación o el No Show implican una penalidad del 100% del total. El descuento comercial se configura en la tarifa o promoción, no en esta política.','non_refundable','es-AR','ARS',
      '[{"min_days_before":0,"charge_type":"percent","value":100}]'::jsonb,
      '{"charge_type":"percent","value":100}'::jsonb,'{"charge_type":"percent","value":100}'::jsonb,true,100,true,false,true),
    (p_property_id,'FREE-INTERNAL','Cancelación libre','Sin penalidad por cancelación, No Show ni checkout anticipado.','custom','es-AR','ARS',
      '[{"min_days_before":0,"charge_type":"none","value":0}]'::jsonb,
      '{"charge_type":"none","value":0}'::jsonb,'{"charge_type":"none","value":0}'::jsonb,false,0,true,false,false)
  on conflict(property_id,code) do nothing;
end;
$function$
;

-- Normalize only known legacy preset names. Preserve customized policies, payment terms, and historical reservations.
do $migration$
declare before_hash text; after_hash text;
begin
 select md5(coalesce(jsonb_agg(to_jsonb(c)-'name'-'description'-'updated_at' order by id)::text,'')) into before_hash from public.hotel_cancellation_policies c;
 update public.hotel_cancellation_policies
 set name='Cancelación libre',
 description=case when description='Sin penalidad por cancelación, No Show ni checkout anticipado. Uso interno para propietarios, socios, gerencia, cortesías e invitados.' then 'Sin penalidad por cancelación, No Show ni checkout anticipado.' else description end
 where code='FREE-INTERNAL' and policy_type='custom' and name='Cancelación libre / Excepción interna';
 update public.hotel_cancellation_policies
 set name='No Reembolsable'
 where code='NR' and policy_type='non_refundable' and name='No Reembolsable / Anticipada';
 select md5(coalesce(jsonb_agg(to_jsonb(c)-'name'-'description'-'updated_at' order by id)::text,'')) into after_hash from public.hotel_cancellation_policies c;
 if before_hash is distinct from after_hash then raise exception 'Policy terms changed during label normalization';end if;
end $migration$;
