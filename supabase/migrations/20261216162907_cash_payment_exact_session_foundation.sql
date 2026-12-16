-- Phase 06D. Assign new cash payments to an exact shift before allowing concurrent drawers.
-- Do not rewrite historic payments or remove the one-open-session-per-property index.
alter table public.pagos add column cash_session_id uuid;
alter table public.pagos add constraint hl_payment_cash_session_property_fk
  foreign key (cash_session_id, property_id)
  references public.hotel_cash_sessions(id, property_id);
create index hl_payment_cash_session_idx on public.pagos(property_id,cash_session_id) where cash_session_id is not null;

create or replace function public.hl_cash_guard_manual_payment()
returns trigger language plpgsql set search_path to 'public','pg_temp' as $function$
declare
  v_method text := lower(trim(coalesce(new.metodo,'')));
  v_ids uuid[];
  v_session uuid;
  v_requires_open boolean := auth.uid() is not null and lower(trim(coalesce(new.source,'manual')))='manual';
begin
  if not (v_method like '%efect%' or v_method='cash') then
    if new.cash_session_id is not null then
      raise exception 'Sólo un cobro en efectivo puede asignarse a un turno de caja.';
    end if;
    return new;
  end if;
  if new.cash_session_id is not null then
    select s.id into v_session from public.hotel_cash_sessions s
      where s.id=new.cash_session_id and s.property_id=new.property_id and s.status='open' for update;
    if v_session is null then
      raise exception 'La caja seleccionada no está abierta o no pertenece a esta propiedad.';
    end if;
  else
    select array_agg(q.id) into v_ids from (
      select s.id from public.hotel_cash_sessions s
        where s.property_id=new.property_id and s.status='open'
        order by s.id limit 2 for update
    ) q;
    if coalesce(cardinality(v_ids),0)>1 then
      raise exception 'Hay varias cajas abiertas. Seleccioná la caja que recibe el efectivo.';
    end if;
    v_session:=v_ids[1];
    if v_session is null and v_requires_open then
      raise exception 'Para cobrar en efectivo primero tenés que abrir la caja del turno.';
    end if;
  end if;
  new.cash_session_id:=v_session;
  return new;
end $function$;

create or replace function public.hl_cash_from_cash_payment()
returns trigger language plpgsql set search_path to 'public','pg_temp' as $function$
declare v_session uuid; v_currency text; v_amount numeric;
begin
  if lower(trim(coalesce(new.metodo,''))) not in ('efectivo','cash') then return new; end if;
  v_session:=new.cash_session_id;
  if v_session is null then return new; end if;
  v_currency:=upper(coalesce(new.payment_currency,new.moneda,'ARS'));
  v_amount:=coalesce(new.payment_amount,new.monto,0);
  if v_currency not in ('ARS','USD') or v_amount<=0 then return new; end if;
  insert into public.hotel_cash_movements(property_id,session_id,reservation_id,movement_type,method,amount,currency,concept,reference,created_by)
  values(new.property_id,v_session,new.reserva_id,'income','Efectivo',v_amount,v_currency,'Cobro en efectivo · reserva '||new.reserva_id,'pago:'||new.id::text,coalesce(new.created_by,new.user_id,auth.uid()))
  on conflict do nothing;
  return new;
end $function$;

create or replace function private.hl_cash_payment_session_immutable()
returns trigger language plpgsql set search_path to '' as $function$
begin
  if new.cash_session_id is distinct from old.cash_session_id then
    raise exception 'La asignación original de caja de un cobro no puede modificarse.';
  end if;
  return new;
end $function$;
revoke all on function private.hl_cash_payment_session_immutable() from public, anon, authenticated;
create trigger hl_cash_payment_session_immutable before update of cash_session_id on public.pagos
for each row execute function private.hl_cash_payment_session_immutable();
comment on column public.pagos.cash_session_id is 'Turno exacto de un cobro nuevo en efectivo. Históricos conservan vínculo mediante hotel_cash_movements; NULL no autoriza inferir caja para múltiples turnos.';
