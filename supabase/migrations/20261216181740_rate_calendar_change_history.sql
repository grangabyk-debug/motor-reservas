-- Record effective daily calendar changes, including edits outside the rate workspace.
create table public.hotel_rate_calendar_history (
 id bigint generated always as identity primary key,
 property_id uuid not null references public.properties(id),
 habitacion_id bigint not null,
 stay_date date not null,
 changed_at timestamptz not null default now(),
 actor_id uuid,
 operation text not null check(operation in ('INSERT','UPDATE','DELETE')),
 before_values jsonb,
 after_values jsonb
);
create index hl_rate_history_property_idx on public.hotel_rate_calendar_history(property_id,id desc);
alter table public.hotel_rate_calendar_history enable row level security;
revoke all on public.hotel_rate_calendar_history from public,anon,authenticated;
grant select on public.hotel_rate_calendar_history to authenticated;
create policy hl_rate_history_read on public.hotel_rate_calendar_history for select to authenticated using(private.hl_operational_property_access(property_id) and private.user_has_property_role(property_id,array['owner','manager','revenue']));
create function private.hl_capture_rate_calendar_history() returns trigger language plpgsql security definer set search_path to '' as $$
declare b jsonb; a jsonb; p uuid; h bigint; d date;
begin
 if tg_op<>'INSERT' then b:=jsonb_build_object('price',old.price,'min_stay',old.min_stay,'stop_sell',old.stop_sell,'closed_to_arrival',old.closed_to_arrival,'closed_to_departure',old.closed_to_departure);end if;
 if tg_op<>'DELETE' then a:=jsonb_build_object('price',new.price,'min_stay',new.min_stay,'stop_sell',new.stop_sell,'closed_to_arrival',new.closed_to_arrival,'closed_to_departure',new.closed_to_departure);end if;
 if tg_op='UPDATE' and b is not distinct from a and (new.property_id,new.habitacion_id,new.stay_date) is not distinct from (old.property_id,old.habitacion_id,old.stay_date) then return new;end if;
 if tg_op='DELETE' then p:=old.property_id;h:=old.habitacion_id;d:=old.stay_date;else p:=new.property_id;h:=new.habitacion_id;d:=new.stay_date;end if;
 insert into public.hotel_rate_calendar_history(property_id,habitacion_id,stay_date,actor_id,operation,before_values,after_values) values(p,h,d,auth.uid(),tg_op,b,a);
 if tg_op='DELETE' then return old;end if;return new;
end $$;
revoke all on function private.hl_capture_rate_calendar_history() from public,anon,authenticated;
create trigger hl_capture_rate_calendar_history after insert or update or delete on public.hotel_rate_calendar for each row execute function private.hl_capture_rate_calendar_history();