-- 06D phase 3: reconcile new drawer shifts using exact physical entries, retain the legacy formula for legacy sessions.
CREATE OR REPLACE FUNCTION public.hl_cash_guard_session()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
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
 if old.drawer_id is not null then
   -- Every receipt and actual payout belongs to its physical shift; never subtract an accounting refund twice.
   if exists(select 1 from public.pagos p where p.property_id=old.property_id and p.cash_session_id=old.id and not exists(
     select 1 from public.hotel_cash_movements m where m.property_id=p.property_id and m.session_id=old.id and m.reference='pago:'||p.id::text
     and m.movement_type='income' and m.reservation_id=p.reserva_id and m.currency=upper(coalesce(p.payment_currency,p.moneda,'ARS'))
     and m.amount=coalesce(p.payment_amount,p.monto) and (lower(trim(m.method)) like '%efect%' or lower(trim(m.method))='cash')
   )) then raise exception 'Hay cobros sin movimiento físico conciliado. Revisá la caja antes de cerrar.'; end if;
   select round(old.opening_amount+coalesce(sum(case when lower(trim(m.movement_type)) in ('expense','refund') then -m.amount else m.amount end) filter(where upper(m.currency)='ARS'),0),2),
          round(old.opening_amount_usd+coalesce(sum(case when lower(trim(m.movement_type)) in ('expense','refund') then -m.amount else m.amount end) filter(where upper(m.currency)='USD'),0),2)
   into a,u from public.hotel_cash_movements m where m.property_id=old.property_id and m.session_id=old.id
     and (lower(trim(coalesce(m.method,''))) like '%efect%' or lower(trim(coalesce(m.method,'')))='cash');
 else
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

 end if;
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
end $function$
;
create or replace function private.hl_cash_drawer_movement_integrity() returns trigger language plpgsql set search_path to '' as $$
declare v_drawer uuid; v_ref text;
begin
 if tg_op<>'INSERT' then
   if auth.uid() is not null and exists(select 1 from public.hotel_cash_sessions s where s.id=old.session_id and s.property_id=old.property_id and s.drawer_id is not null) then
     raise exception 'Los movimientos de una caja física se conservan. Registrá una compensación en un turno abierto.';
   end if;
   if tg_op='DELETE' then return old;end if;
   if auth.uid() is not null and exists(select 1 from public.hotel_cash_sessions s where s.id=new.session_id and s.property_id=new.property_id and s.drawer_id is not null) then
     raise exception 'No se puede trasladar un movimiento a otra caja física.';
   end if;
   return new;
 end if;
 select s.drawer_id into v_drawer from public.hotel_cash_sessions s where s.id=new.session_id and s.property_id=new.property_id;
 if v_drawer is null then return new;end if;
 v_ref:=lower(trim(coalesce(new.reference,'')));
 if auth.uid() is not null and current_user in ('authenticated','anon') and pg_trigger_depth()=1 and (v_ref like 'pago:%' or v_ref like 'pago-reversion:%' or v_ref like 'deposit-hold:%' or v_ref like 'deposit-refund:%' or v_ref like 'fx-refund:%') then
   raise exception 'La referencia pertenece a una operación financiera interna.';
 end if;
 if new.amount is null or new.amount<=0 or new.currency not in ('ARS','USD') then raise exception 'Importe o moneda de caja inválidos.';end if;
 return new;
end $$;
revoke all on function private.hl_cash_drawer_movement_integrity() from public,anon,authenticated;
create trigger hl_cash_drawer_movement_integrity before insert or update or delete on public.hotel_cash_movements for each row execute function private.hl_cash_drawer_movement_integrity();
-- Match the cash predicate in the payment router and receipt mirror.
create or replace function public.hl_cash_from_cash_payment()
returns trigger language plpgsql set search_path to 'public','pg_temp' as $$
declare v_currency text; v_amount numeric;
begin
 if not (lower(trim(coalesce(new.metodo,''))) like '%efect%' or lower(trim(coalesce(new.metodo,'')))='cash') or new.cash_session_id is null then return new;end if;
 v_currency:=upper(coalesce(new.payment_currency,new.moneda,'ARS'));v_amount:=coalesce(new.payment_amount,new.monto,0);
 if v_currency not in ('ARS','USD') or v_amount<=0 then raise exception 'Importe o moneda inválidos para el cobro en caja.';end if;
 insert into public.hotel_cash_movements(property_id,session_id,reservation_id,movement_type,method,amount,currency,concept,reference,created_by)
 values(new.property_id,new.cash_session_id,new.reserva_id,'income','Efectivo',v_amount,v_currency,'Cobro en efectivo · reserva '||new.reserva_id,'pago:'||new.id::text,coalesce(new.created_by,new.user_id,auth.uid()));
 return new;
end $$;
