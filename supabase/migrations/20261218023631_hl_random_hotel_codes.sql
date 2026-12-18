-- Reserve numbers atomically, including retired addresses. No property data in this ledger.
lock table public.properties in access exclusive mode;
create table private.hl_reserved_hotel_codes (code bigint primary key);
alter table private.hl_reserved_hotel_codes enable row level security;
revoke all on private.hl_reserved_hotel_codes from public, anon, authenticated, service_role;
insert into private.hl_reserved_hotel_codes(code) select hotel_code from public.properties;

create function private.hl_allocate_hotel_code() returns bigint
language plpgsql security definer set search_path = '' as $$
declare candidate bigint;
begin
  for attempt in 1..64 loop
    candidate := 10000000 + (('x'||left(replace(gen_random_uuid()::text,'-',''),12))::bit(48)::bigint % 90000000);
    insert into private.hl_reserved_hotel_codes(code) values(candidate) on conflict do nothing;
    if found then return candidate; end if;
  end loop;
  raise exception 'No se pudo asignar un código de alojamiento único.';
end;
$$;
revoke all on function private.hl_allocate_hotel_code() from public, anon, authenticated, service_role;

alter table public.properties alter column hotel_code drop identity,
  add column previous_hotel_code bigint unique;
alter table public.properties disable trigger hl_keep_hotel_code;
update public.properties set previous_hotel_code=hotel_code, hotel_code=private.hl_allocate_hotel_code();
alter table public.properties enable trigger hl_keep_hotel_code;
alter table public.properties add constraint hl_eight_digit_hotel_code
  check (hotel_code between 10000000 and 99999999);

create or replace function private.hl_keep_hotel_code() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  if new.hotel_code is distinct from old.hotel_code or
     new.previous_hotel_code is distinct from old.previous_hotel_code then
    raise exception 'El código del alojamiento es permanente.' using errcode='23514';
  end if;
  return new;
end;
$$;

create function private.hl_assign_hotel_code() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.hotel_code is not null or new.previous_hotel_code is not null then
    raise exception 'El código de hotel se asigna automáticamente.' using errcode='23514';
  end if;
  new.hotel_code := private.hl_allocate_hotel_code();
  return new;
end;
$$;
revoke all on function private.hl_assign_hotel_code() from public, anon, authenticated, service_role;
create trigger hl_assign_hotel_code before insert on public.properties
for each row execute function private.hl_assign_hotel_code();
