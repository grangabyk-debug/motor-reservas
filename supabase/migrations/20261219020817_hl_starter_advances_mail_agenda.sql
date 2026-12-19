-- No provider, cron, sales, reservations or financial writes. Apply on the isolated preview only.
create table private.hl_starter_advances (
 property_id uuid not null references public.properties(id) on delete cascade,
 reservation_id bigint not null references public.reservas(id) on delete cascade,
 version bigint not null check(version>0),
 amount numeric(14,2) not null check(amount>0),
 currency text not null check(currency in ('ARS','USD')),
 due date not null,
 active boolean not null,
 changed_by uuid not null,
 changed_at timestamptz not null default now(),
 primary key(property_id,reservation_id,version)
);
create index hl_starter_advance_reservation on private.hl_starter_advances(reservation_id);
alter table private.hl_starter_advances enable row level security;
revoke all on private.hl_starter_advances from public,anon,authenticated;

create or replace function private.hl_starter_advance(pid uuid,rid bigint,op text,arg jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
 actor uuid:=auth.uid(); who text; cfg jsonb; allowed jsonb; r public.reservas%rowtype;
 a private.hl_starter_advances%rowtype; today date; zone text; due_on date;
 target numeric; covered numeric; paid numeric; lodging numeric; available numeric; eligible boolean;
begin
 if actor is null or not coalesce(private.hl_operational_property_access(pid) and private.property_has_module(pid,'finance')
   and public.hl_can_property_action(pid,'payments.create_request'),false)
 then raise exception 'Sin permiso para solicitar anticipos.' using errcode='42501';end if;
 select case when h.owner_id=actor then 'owner' else m.role end,coalesce(s.settings,'{}'::jsonb) into who,cfg
 from public.properties h left join public.property_members m on m.property_id=h.id and m.user_id=actor
 left join public.property_settings s on s.property_id=h.id where h.id=pid;
 allowed:=cfg->'role_permissions'->who;
 if who is null or (who not in ('owner','manager','admin') and not
   (case when jsonb_typeof(allowed)='array' then allowed ? 'dailycash' and allowed ? 'reservations' else who in ('reception','night_audit') end))
 then raise exception 'Sin acceso a reservas y caja.' using errcode='42501'; end if;
 if op is null or op not in ('read','save','cancel') then raise exception 'Acción inválida.'; end if;
 zone:=coalesce(nullif(cfg#>>'{preferences,timezone}',''),'America/Argentina/Buenos_Aires');
 today:=(now() at time zone zone)::date;
 if op<>'read' then perform pg_advisory_xact_lock(hashtextextended('hl-advance:'||pid::text||':'||rid::text,0)); end if;
 select * into r from public.reservas where property_id=pid and id=rid;
 if not found then raise exception 'Reserva no disponible.'; end if;
 select * into a from private.hl_starter_advances where property_id=pid and reservation_id=rid order by version desc limit 1;
 select coalesce(sum(greatest(p.monto-coalesce(p.refunded_amount,0),0)),0) into paid
 from public.pagos p where p.property_id=pid and p.reserva_id=rid and p.moneda=r.moneda
 and lower(coalesce(p.estado,'')) not in ('anulado','anulada','cancelado','cancelada','void','rechazado','rechazada','rejected','cancelled');
 -- Count the net amount allocated to the active lodging lines only, never another charge or a guarantee.
 select coalesce(sum(i.total) filter(where i.source_type='lodging'),0)+coalesce(sum(i.total) filter(where i.total<0 and i.source_type<>'lodging'),0) into lodging
 from public.hotel_folio_items i where i.property_id=pid and i.reservation_id=rid and i.status='active' and i.currency=r.moneda;
 select coalesce(sum(q.net),0) into covered from (
   select greatest(least(sum(x.amount),p.monto)-coalesce(p.refunded_amount,0),0) net
   from public.hotel_folio_item_payment_allocations x
   join public.hotel_folio_items i on i.id=x.folio_item_id and i.property_id=pid and i.reservation_id=rid and i.currency=r.moneda
   join public.pagos p on p.id=x.payment_id and p.property_id=pid and p.reserva_id=rid and p.moneda=r.moneda
   where x.property_id=pid and x.reservation_id=rid and x.currency=r.moneda and i.status='active' and i.source_type='lodging'
   and lower(coalesce(p.estado,'')) in ('confirmado','confirmada','approved','paid','completed')
   group by p.id,p.monto,p.refunded_amount
 ) q;
 available:=greatest(0,least(lodging-covered,r.precio_total-paid));
 eligible:=coalesce(r.estado in ('confirmada','pendiente','tentativa') and r.moneda in ('ARS','USD')
   and not coalesce(r.no_show,false) and r.merged_into_id is null and r.fecha_entrada>=today and r.precio_total>0,false);
 if op<>'read' then
  if not eligible or (arg->>'available')::numeric is distinct from available or (arg->>'arrival')::date is distinct from r.fecha_entrada or (arg->>'version')::bigint is distinct from coalesce(a.version,0)
    or (arg->>'total')::numeric is distinct from r.precio_total or (arg->>'covered')::numeric is distinct from covered
    or arg->>'currency' is distinct from r.moneda then raise exception 'Cambió la reserva o el cobro. Actualizá para continuar.';end if;
  if op='save' then
   target:=(arg->>'amount')::numeric;due_on:=(arg->>'due')::date;
   if target is null or target<>round(target,2) or target<=covered or target>covered+available
    or due_on is null or due_on not between today and r.fecha_entrada then raise exception 'Revisá el monto del alojamiento y el vencimiento.';end if;
  else
   if not coalesce(a.active,false) or (a.amount<=covered and a.currency=r.moneda and a.due<=r.fecha_entrada) then raise exception 'No hay solicitud pendiente.';end if;
   target:=a.amount;due_on:=a.due;
  end if;
  insert into private.hl_starter_advances(property_id,reservation_id,version,amount,currency,due,active,changed_by)
  values(pid,rid,coalesce(a.version,0)+1,target,r.moneda,due_on,op='save',actor) returning * into a;
 end if;
 return jsonb_build_object('version',coalesce(a.version,0),'active',coalesce(a.active,false),'eligible',eligible,
   'amount',a.amount,'currency',r.moneda,'same_currency',a.currency is not distinct from r.moneda,'due',a.due,
   'today',today,'arrival',r.fecha_entrada,'total',r.precio_total,'covered',covered,'available',available,
   'percent',case when r.cancellation_policy_snapshot->>'prepayment_required'='true' then r.cancellation_policy_snapshot->>'prepayment_percent' end);
end $$;
create or replace function public.hl_starter_advance(pid uuid,rid bigint,op text,arg jsonb)
returns jsonb language sql security invoker set search_path='' as $$select private.hl_starter_advance(pid,rid,op,arg)$$;
revoke all on function public.hl_starter_advance(uuid,bigint,text,jsonb),private.hl_starter_advance(uuid,bigint,text,jsonb) from public,anon,authenticated;
grant execute on function public.hl_starter_advance(uuid,bigint,text,jsonb),private.hl_starter_advance(uuid,bigint,text,jsonb) to authenticated;

-- Non-deliverable agenda. Store event references only. Never copy addresses, names or message bodies.
create table private.hl_starter_mail_events (
 property_id uuid not null references public.properties(id) on delete cascade,
 reservation_id bigint not null references public.reservas(id) on delete cascade,
 kind text not null check(kind in ('pending','confirmation','cancelled','modified','payment')),
 event_key text not null,
 occurred_at timestamptz not null default now(),
 primary key(property_id,reservation_id,kind,event_key)
);
create index hl_starter_mail_day on private.hl_starter_mail_events(property_id,occurred_at);
create index hl_starter_mail_reservation_idx on private.hl_starter_mail_events(reservation_id);
alter table private.hl_starter_mail_events enable row level security;
revoke all on private.hl_starter_mail_events from public,anon,authenticated;
create or replace function private.hl_starter_mail_capture()
returns trigger language plpgsql security definer set search_path='' as $$
declare r public.reservas%rowtype; cfg jsonb; k text; event_id text;
begin
 if tg_table_name='pagos' then
   if lower(coalesce(new.estado,'')) not in ('confirmado','confirmada','paid','approved','completed') or coalesce(new.monto,0)<=0 then return new;end if;
   select * into r from public.reservas where property_id=new.property_id and id=new.reserva_id;
   if not found then return new;end if;
   k:='payment';event_id:=new.id::text;
 else
   r:=new;
   if tg_op='INSERT' or old.estado is distinct from new.estado then
     k:=case when r.estado='confirmada' and lower(coalesce(r.canal_reserva,'')) not in ('motor web','motor de reservas','web','motor') then 'confirmation'
         when r.estado='pendiente' then 'pending' when r.estado='cancelada' then 'cancelled' end;
   elsif (old.fecha_entrada,old.fecha_salida,old.precio_total,old.cantidad_huespedes)
      is distinct from (new.fecha_entrada,new.fecha_salida,new.precio_total,new.cantidad_huespedes)
      and r.estado in ('confirmada','pendiente') then k:='modified';
   end if;
   event_id:=txid_current()::text;
 end if;
 if k is null or r.no_show or r.merged_into_id is not null or coalesce(r.email_huesped,'') !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
    or coalesce(current_setting('app.hl_import_mode',true),'') in ('true','on','1') then return new; end if;
 select s.settings->'guest_emails' into cfg from public.property_settings s where s.property_id=r.property_id;
 if cfg#>>'{schedule,enabled}'='true' and cfg#>>array['templates',k,'enabled']='true'
   and private.hl_catalog_access(r.property_id,'core_pms') then
   insert into private.hl_starter_mail_events(property_id,reservation_id,kind,event_key)
    values (r.property_id,r.id,k,event_id) on conflict do nothing;
 end if;
 return new;
exception when others then
 -- A preview failure must never break a reservation or a posting.
 raise warning 'Starter mail agenda capture failed (%)',sqlstate; return new;
end $$;
revoke all on function private.hl_starter_mail_capture() from public,anon,authenticated;
create trigger hl_starter_mail_reservation after insert or update of estado,fecha_entrada,fecha_salida,precio_total,cantidad_huespedes on public.reservas for each row execute function private.hl_starter_mail_capture();
create trigger hl_starter_mail_payment after insert or update of estado on public.pagos for each row execute function private.hl_starter_mail_capture();

-- Date-relative reminders are calculated from current dates. No stale reminder survives a move, merge or cancellation.
create or replace function private.hl_starter_mail_day(pid uuid,day_key date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare cfg jsonb; zone text; first_at timestamptz; last_at timestamptz; events jsonb;
begin
 if auth.uid() is null or day_key is null or not coalesce(private.hl_operational_property_access(pid)
   and private.user_has_property_role(pid,array['owner','manager','admin']),false)
 then raise exception 'Sin permiso para consultar la agenda.' using errcode='42501';end if;
 select s.settings into cfg from public.property_settings s where s.property_id=pid;
 if cfg#>>'{guest_emails,schedule,enabled}' is distinct from 'true' then return '[]'::jsonb;end if;
 zone:=coalesce(nullif(cfg#>>'{preferences,timezone}',''),'America/Argentina/Buenos_Aires');
 first_at:=day_key::timestamp at time zone zone;last_at:=(day_key+1)::timestamp at time zone zone;
 select coalesce(jsonb_agg(jsonb_build_object('id',ev.reservation_id,'kind',ev.kind,'key',ev.event_key,'at',ev.occurred_at) order by ev.occurred_at),'[]'::jsonb) into events
 from (
   select e.reservation_id,e.kind,e.event_key,e.occurred_at
   from private.hl_starter_mail_events e join public.reservas r on r.property_id=e.property_id and r.id=e.reservation_id
   where e.property_id=pid and e.occurred_at>=first_at and e.occurred_at<last_at
   and cfg#>>array['guest_emails','templates',e.kind,'enabled']='true'
   and not coalesce(r.no_show,false) and r.merged_into_id is null
   and (case e.kind when 'cancelled' then r.estado='cancelada' when 'pending' then r.estado='pendiente'
     when 'modified' then r.estado in ('pendiente','confirmada','alojado')
     when 'payment' then r.estado not in ('cancelada','anulada') and exists(select from public.pagos p where p.id=e.event_key::bigint and p.property_id=pid and p.reserva_id=e.reservation_id
      and p.monto>coalesce(p.refunded_amount,0) and lower(p.estado) in ('confirmado','confirmada','paid','approved','completed'))
     else r.estado in ('confirmada','alojado') end)
   order by e.occurred_at desc limit 501
 ) ev;
 return events;
end $$;
create or replace function public.hl_starter_mail_day(pid uuid,day_key date)
returns jsonb language sql stable security invoker set search_path='' as $$select private.hl_starter_mail_day(pid,day_key)$$;
revoke all on function public.hl_starter_mail_day(uuid,date), private.hl_starter_mail_day(uuid,date) from public,anon,authenticated;
grant execute on function public.hl_starter_mail_day(uuid,date), private.hl_starter_mail_day(uuid,date) to authenticated;
