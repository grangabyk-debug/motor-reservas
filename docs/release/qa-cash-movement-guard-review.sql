-- Candidate: protect closed cash sessions and reject invalid amounts. No historical rewrite.
create or replace function private.hl_guard_cash_movement_session()
returns trigger language plpgsql set search_path to 'pg_catalog','public','pg_temp' as $guard$
declare v_property uuid;v_session uuid;v_status text;
begin
 if tg_op='UPDATE' then
  if new.property_id is distinct from old.property_id or new.session_id is distinct from old.session_id then
   raise exception using errcode='23514',message='No se puede trasladar un movimiento entre cajas.';
  end if;
 end if;
 if tg_op<>'DELETE' then
  if new.amount is null or new.amount::text in ('NaN','Infinity','-Infinity') or new.amount=0 or (new.movement_type<>'adjustment' and new.amount<0) then
   raise exception using errcode='23514',message='Importe de movimiento inválido.';
  end if;
 end if;
 if tg_op='INSERT' then v_property:=new.property_id;v_session:=new.session_id;
 else v_property:=old.property_id;v_session:=old.session_id;end if;
 if v_session is null then raise exception using errcode='23514',message='El movimiento requiere una caja abierta.';end if;
 select status into v_status from public.hotel_cash_sessions where id=v_session and property_id=v_property for update;
 if v_status is distinct from 'open' then raise exception using errcode='23514',message='La caja está cerrada o no está disponible.';end if;
 if tg_op='DELETE' then return old;end if;
 return new;
end $guard$;
revoke all on function private.hl_guard_cash_movement_session() from public,anon,authenticated;
create trigger trg_hl_guard_cash_movement_session before insert or update or delete on public.hotel_cash_movements for each row execute function private.hl_guard_cash_movement_session();
