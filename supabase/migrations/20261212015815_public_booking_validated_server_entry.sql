create or replace function public.hl_public_booking_create_validated(p_slug text,p_payload jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $guard$
declare
  e public.hotel_booking_engines%rowtype;
  cp public.hotel_cancellation_policies%rowtype;
  result jsonb;
  nm text:=btrim(coalesce(p_payload->>'name',''));
  em text:=btrim(coalesce(p_payload->>'email',''));
  ph text:=btrim(coalesce(p_payload->>'phone',''));
begin
  if char_length(nm)<3 or char_length(nm)>160 or nm !~ '[[:alpha:]][^[:space:]]*[[:space:]]+[^[:space:]]*[[:alpha:]]' then
    raise exception 'Completá los datos obligatorios del titular.';
  end if;
  if char_length(em)>180 or em !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then
    raise exception 'Completá los datos obligatorios del titular.';
  end if;
  if char_length(ph)>80 or ph !~ '^[+]?[0-9().[:space:]-]+$' then
    raise exception 'Completá los datos obligatorios del titular.';
  end if;
  if char_length(regexp_replace(ph,'[^0-9]','','g'))<7 or char_length(regexp_replace(ph,'[^0-9]','','g'))>15 then
    raise exception 'Completá los datos obligatorios del titular.';
  end if;
  if coalesce(p_payload->'accepted_terms','false'::jsonb)<>'true'::jsonb then
    raise exception 'Debés aceptar las condiciones de la reserva.';
  end if;
  if coalesce(p_payload->>'guests','') !~ '^([1-9]|1[0-9]|20)$' then
    raise exception 'La cantidad de huéspedes no es válida.';
  end if;
  select * into e from public.hotel_booking_engines where slug=lower(trim(p_slug)) and enabled=true for share;
  if not found then raise exception 'Motor no disponible'; end if;
  select * into cp from public.hotel_cancellation_policies where property_id=e.property_id and active=true order by is_default desc,created_at asc limit 1 for share;
  if coalesce(e.payment_mode,'')<>'at_property' or coalesce(cp.prepayment_required,false) then
    raise exception 'El pago anticipado todavía no está disponible.';
  end if;
  result:=public.hl_public_booking_create(p_slug,p_payload);
  if not coalesce((result->>'idempotent_replay')::boolean,false) then
    update public.reservas set cancellation_policy_snapshot=coalesce(cancellation_policy_snapshot,'{}'::jsonb)||jsonb_build_object('accepted_terms',true,'accepted_at',now()) where id=(result->>'id')::bigint and property_id=e.property_id;
    result:=jsonb_set(result,'{cancellation_policy}',coalesce(result->'cancellation_policy','{}'::jsonb)||jsonb_build_object('accepted_terms',true,'accepted_at',now()),true);
  end if;
  return result;
end;
$guard$;
revoke all on function public.hl_public_booking_create_validated(text,jsonb) from public,anon,authenticated;
grant execute on function public.hl_public_booking_create_validated(text,jsonb) to service_role;
notify pgrst,'reload schema';
