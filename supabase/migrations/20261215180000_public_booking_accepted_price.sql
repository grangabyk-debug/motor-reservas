-- Price acceptance is checked in the same transaction as booking creation.
-- Legacy clients (including voucher flow) retain the existing validated entry.
create or replace function public.hl_public_booking_create_checked(p_slug text,p_payload jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare result jsonb; expected numeric; expected_currency text;
begin
 if jsonb_typeof(p_payload->'expected_total') is distinct from 'number' or coalesce(p_payload->>'expected_currency','') !~ '^[A-Z]{3}$' then
  raise exception 'HL_BOOKING_QUOTE_REQUIRED';
 end if;
 expected:=(p_payload->>'expected_total')::numeric;
 expected_currency:=p_payload->>'expected_currency';
 if expected<0 or expected>999999999999 or round(expected,2)<>expected then raise exception 'HL_BOOKING_QUOTE_REQUIRED';end if;
 result:=public.hl_public_booking_create_validated(p_slug,p_payload);
 if coalesce((result->>'idempotent_replay')::boolean,false) then return result;end if;
 if (result->>'total')::numeric is distinct from expected or result->>'currency' is distinct from expected_currency then
  raise exception 'HL_BOOKING_PRICE_CHANGED';
 end if;
 return result;
end;
$$;
revoke all on function public.hl_public_booking_create_checked(text,jsonb) from public,anon,authenticated;
grant execute on function public.hl_public_booking_create_checked(text,jsonb) to service_role;
notify pgrst,'reload schema';

-- Match the booking's cent-rounding order: first net subtotal, then tax.
-- Preserve the installed availability definition (including later restrictions).
do $migration$
declare def text; patched text;
begin
 def:=pg_get_functiondef('public.hl_public_booking_availability(text,date,date,integer)'::regprocedure);
 if strpos(def,'round(net_total*v_factor,2)')=0 or strpos(def,'round(net_total*(v_factor-1),2)')=0 then
  raise exception 'Unexpected availability price expression; review migration before applying';
 end if;
 patched:=replace(replace(def,'round(net_total*v_factor,2)','round(net_total,2)+round(round(net_total,2)*(v_factor-1),2)'),'round(net_total*(v_factor-1),2)','round(round(net_total,2)*(v_factor-1),2)');
 execute patched;
end
$migration$;
notify pgrst,'reload schema';
