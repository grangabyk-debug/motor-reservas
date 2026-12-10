create or replace function public.hl_cash_guard_session()
returns trigger language plpgsql set search_path to public, pg_temp as $$
declare a numeric; u numeric; close_time timestamptz; meta jsonb; justification text;
begin
 if tg_op='DELETE' then
   if auth.uid() is not null then raise exception 'Los turnos de caja no se eliminan. Conservá el historial.'; end if;
   return old;
 end if;
 if tg_op='INSERT' then
   if auth.uid() is not null then
     if new.status <> 'open' or new.opened_by is distinct from auth.uid() then raise exception 'La apertura debe pertenecer al usuario autenticado.'; end if;
     new.opened_at := clock_timestamp();
     new.closed_at := null; new.closed_by := null; new.closing_amount := null; new.closing_amount_usd := null; new.expected_amount := null; new.expected_amount_usd := null;
   end if;
   if new.opening_amount < 0 or new.opening_amount_usd < 0 then raise exception 'El fondo inicial no puede ser negativo.'; end if;
   return new;
 end if;
 if auth.uid() is null then return new; end if;
 if old.status <> 'open' then raise exception 'Un turno cerrado no se puede modificar.'; end if;
 if new.property_id is distinct from old.property_id or new.id is distinct from old.id or new.opened_by is distinct from old.opened_by or new.opened_at is distinct from old.opened_at or new.opening_amount is distinct from old.opening_amount or new.opening_amount_usd is distinct from old.opening_amount_usd then raise exception 'Los datos de apertura no se pueden modificar.'; end if;
 if new.status='open' then
   if new.closed_at is not null or new.closed_by is not null or new.closing_amount is not null or new.closing_amount_usd is not null or new.expected_amount is not null or new.expected_amount_usd is not null then raise exception 'Datos de cierre inválidos.'; end if;
   return new;
 end if;
 if new.status <> 'closed' or new.closed_by is distinct from auth.uid() or new.closing_amount is null or new.closing_amount_usd is null or new.closing_amount < 0 or new.closing_amount_usd < 0 then raise exception 'Ingresá el arqueo de ambas monedas para cerrar el turno.'; end if;
 close_time := clock_timestamp();
 with entries as (
   select case when upper(coalesce(p.payment_currency,p.moneda,'ARS'))='USD' then 'USD' else 'ARS' end as currency,
   round(greatest(0,coalesce(p.payment_amount,p.monto,0))*case when coalesce(p.monto,0)>0 then least(1,greatest(0,p.monto-coalesce(p.refunded_amount,0))/p.monto) else 0 end,2) as amount
   from public.pagos p where p.property_id=old.property_id and p.created_at>=old.opened_at and p.created_at<=close_time
   and (lower(trim(coalesce(p.metodo,''))) like '%efect%' or lower(trim(coalesce(p.metodo,'')))='cash')
   and lower(trim(coalesce(p.estado,''))) not in ('anulado','cancelado','void','rechazado','cancelled')
   union all
   select case when upper(coalesce(m.currency,'ARS'))='USD' then 'USD' else 'ARS' end,
   coalesce(m.amount,0)*case when lower(trim(m.movement_type)) in ('expense','refund') then -1 else 1 end
   from public.hotel_cash_movements m where m.property_id=old.property_id and m.session_id=old.id
   and lower(trim(coalesce(m.reference,''))) not like 'pago:%'
   and (lower(trim(coalesce(m.method,''))) like '%efect%' or lower(trim(coalesce(m.method,'')))='cash')
 )
 select round(old.opening_amount+coalesce(sum(amount) filter(where currency='ARS'),0),2), round(old.opening_amount_usd+coalesce(sum(amount) filter(where currency='USD'),0),2) into a,u from entries;
 if new.expected_amount is distinct from a or new.expected_amount_usd is distinct from u then raise exception 'El efectivo esperado cambió. Actualizá la caja y revisá el arqueo antes de cerrar.'; end if;
 if abs(new.closing_amount-a)>=0.01 or abs(new.closing_amount_usd-u)>=0.01 then
   if left(coalesce(new.notes,''),16)='HL_CASH_META_V1:' then
     begin meta:=substring(new.notes from 17)::jsonb; exception when others then meta:='{}'::jsonb; end;
     justification:=trim(coalesce(meta->>'closeNote',''));
   else justification:=trim(coalesce(new.notes,'')); end if;
   if justification='' then raise exception 'Explicá el faltante o sobrante en la nota de caja.'; end if;
 end if;
 new.closed_at:=close_time; new.expected_amount:=a; new.expected_amount_usd:=u;
 return new;
end $$;
drop trigger if exists hl_cash_guard_session_trg on public.hotel_cash_sessions;
create trigger hl_cash_guard_session_trg before insert or update or delete on public.hotel_cash_sessions for each row execute function public.hl_cash_guard_session();

create or replace function public.hl_cash_guard_movement()
returns trigger language plpgsql set search_path to public, pg_temp as $$
declare s uuid;
begin
 if auth.uid() is null then return new; end if;
 if new.session_id is null then raise exception 'Abrí una caja antes de registrar movimientos.'; end if;
 select id into s from public.hotel_cash_sessions where id=new.session_id and property_id=new.property_id and status='open' for update;
 if s is null then raise exception 'El turno ya está cerrado. Actualizá la caja.'; end if;
 if new.amount<=0 then raise exception 'Ingresá un importe positivo.'; end if;
 return new;
end $$;
drop trigger if exists hl_cash_guard_movement_trg on public.hotel_cash_movements;
create trigger hl_cash_guard_movement_trg before insert on public.hotel_cash_movements for each row execute function public.hl_cash_guard_movement();

create or replace function public.hl_cash_guard_manual_payment()
returns trigger language plpgsql set search_path to public, pg_temp as $$
declare s uuid;
begin
 if auth.uid() is null or lower(trim(coalesce(new.source,'manual'))) <> 'manual' or not (lower(trim(coalesce(new.metodo,''))) like '%efect%' or lower(trim(coalesce(new.metodo,'')))='cash') then return new; end if;
 select id into s from public.hotel_cash_sessions where property_id=new.property_id and status='open' for update;
 if s is null then raise exception 'Para cobrar en efectivo primero tenés que abrir la caja del turno.'; end if;
 return new;
end $$;
drop trigger if exists hl_cash_guard_manual_payment_trg on public.pagos;
create trigger hl_cash_guard_manual_payment_trg before insert on public.pagos for each row execute function public.hl_cash_guard_manual_payment();
