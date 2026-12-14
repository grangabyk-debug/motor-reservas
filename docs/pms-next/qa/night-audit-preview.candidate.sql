-- Candidate: read-only night audit preview. No posting or date advancement.
create or replace function public.hl_night_audit_preview(p_property_id uuid,p_date date)
returns jsonb language plpgsql stable security definer set search_path='' as $fn$
declare v_now date; v_result jsonb;
begin
 if auth.uid() is null or not private.hl_operational_property_role(p_property_id,array['owner','admin','manager','night_audit']::text[]) or not private.property_has_module(p_property_id,'finance') then
  raise exception using errcode='42501',message='No tenés permisos para consultar la auditoría nocturna.';
 end if;
 v_now:=private.hl_night_audit_local_date(p_property_id);
 if p_date is null or p_date>v_now then raise exception using errcode='22023',message='Seleccioná una fecha operativa válida.';end if;
 with active_res as (
 select r.* from public.reservas r where r.property_id=p_property_id and r.estado in ('alojado','confirmada','pendiente') and not coalesce(r.no_show,false)
 ), room_segments as (
 select r.id,r.numero_reserva,r.estado,u.room_id,coalesce(d.start_date,r.fecha_entrada) as arrival,coalesce(d.end_date,r.fecha_salida) as departure,
   r.estado='alojado' and private.hl_room_is_checked_in(r.habitaciones_detalle,u.room_id) as in_house,
   coalesce(r.room_checkout_dates,'{}'::jsonb) ? u.room_id::text as released
 from active_res r
 cross join lateral (select distinct x as room_id from unnest(case when cardinality(r.habitaciones_ids)>0 then r.habitaciones_ids else array[r.habitacion_id] end) x where x is not null) u
 left join lateral (
 select min((e->>'fecha_entrada')::date) filter(where e->>'fecha_entrada' ~ '^\d{4}-\d{2}-\d{2}$') as start_date,
 max((e->>'fecha_salida')::date) filter(where e->>'fecha_salida' ~ '^\d{4}-\d{2}-\d{2}$') as end_date,
 count(*) as active_count
 from jsonb_array_elements(coalesce(r.habitaciones_detalle,'[]'::jsonb)) e
 where e->>'habitacion_id'=u.room_id::text and lower(coalesce(e->>'segment_role','active_room')) not in ('previous_room','transient_room')
 ) d on true
 where d.active_count>0 or not exists(select 1 from jsonb_array_elements(coalesce(r.habitaciones_detalle,'[]'::jsonb)) e where e->>'habitacion_id'=u.room_id::text)
 ), issues as (
 select 'arrival_pending' as kind,id,numero_reserva,room_id,arrival as due from room_segments where not released and not in_house and arrival<=p_date
 union all
 select 'departure_pending',id,numero_reserva,room_id,departure from room_segments where not released and in_house and departure<=p_date
 ), issue_counts as (select kind,count(*) as count from issues group by kind),
 issue_rows as (select * from issues order by due,id,room_id limit 250),
 cash_sessions as (
 select id,status,opened_at,closed_at,closing_amount,expected_amount,closing_amount_usd,expected_amount_usd from public.hotel_cash_sessions
 where property_id=p_property_id and (status='open' or public.hl_operational_date(p_property_id,closed_at)=p_date)
 ), charges as (
 select currency, count(*) as items, sum(total) as gross, sum(tax) as tax, sum(subtotal) as subtotal from public.hotel_folio_items
 where property_id=p_property_id and status='active' and service_date=p_date group by currency
 ), ledger as (
 select currency,sum(debit) as debit,sum(credit) as credit from public.hotel_accounting_ledger where property_id=p_property_id and entry_date=p_date group by currency
 )
 select jsonb_build_object('date',p_date,'local_calendar_date',v_now,'operational_date',public.hl_operational_date(p_property_id),'generated_at',now(),'review_only',true,
 'issues',coalesce((select jsonb_agg(to_jsonb(i) order by due,id,room_id) from issue_rows i),'[]'::jsonb),
 'issue_counts',coalesce((select jsonb_object_agg(kind,count) from issue_counts),'{}'::jsonb),
 'unassigned_reservations',(select count(*) from active_res where habitacion_id is null and coalesce(cardinality(habitaciones_ids),0)=0 and fecha_entrada<=p_date),
 'open_cash_sessions',(select count(*) from cash_sessions where status='open'),
 'cash_sessions',coalesce((select jsonb_agg(to_jsonb(c) order by opened_at) from cash_sessions c),'[]'::jsonb),
 'dated_charges',coalesce((select jsonb_agg(to_jsonb(c) order by currency) from charges c),'[]'::jsonb),
 'ledger',coalesce((select jsonb_agg(to_jsonb(l) order by currency) from ledger l),'[]'::jsonb))
 into v_result;
 return v_result;
end $fn$;
revoke all on function public.hl_night_audit_preview(uuid,date) from public,anon;
grant execute on function public.hl_night_audit_preview(uuid,date) to authenticated;
