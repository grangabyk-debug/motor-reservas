-- Add a stable address to each property without changing its UUID or access policies.
alter table public.properties
  add column hotel_code bigint generated always as identity (start with 10001 minvalue 10001 maxvalue 999999999999 no cycle),
  add constraint properties_hotel_code_unique unique (hotel_code),
  add constraint properties_hotel_code_range check (hotel_code between 10001 and 999999999999);

create function private.hl_keep_hotel_code() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.hotel_code is distinct from old.hotel_code then
    raise exception 'El código del alojamiento es permanente.' using errcode='23514';
  end if;
  return new;
end;
$$;
revoke all on function private.hl_keep_hotel_code() from public,anon,authenticated;
create trigger hl_keep_hotel_code before update on public.properties
for each row execute function private.hl_keep_hotel_code();
