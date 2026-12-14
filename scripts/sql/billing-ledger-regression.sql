-- Run only after fixture and candidate in disposable CI database.
set role service_role;
do $test$
declare
 p uuid:='11111111-1111-4111-8111-111111111111'; actor uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
 order_id uuid; period_id uuid; observed text; due timestamptz:='2027-01-10T03:00:00Z';
begin
 begin
  perform public.hl_platform_billing_claim(p,'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','owner@example.com',5990000,due,'1','2','starter-monthly-v1');
  raise exception 'wrong owner accepted';
 exception when others then if sqlerrm<>'forbidden' then raise; end if; end;
 begin
  perform public.hl_platform_billing_claim(p,actor,'owner@example.com',1,due,'1','2','starter-monthly-v1');
  raise exception 'wrong amount accepted';
 exception when others then if sqlerrm<>'contract_changed_or_linked' then raise; end if; end;
 order_id:=public.hl_platform_billing_claim(p,actor,'owner@example.com',5990000,due,'1','2','starter-monthly-v1');
 if order_id is null then raise exception 'claim failed';end if;
 begin
  perform public.hl_platform_billing_claim(p,actor,'owner@example.com',5990000,due,'1','2','starter-monthly-v1');
  raise exception 'duplicate accepted';
 exception when others then if sqlerrm<>'existing_order_review' then raise; end if; end;
 update public.hl_platform_billing_orders set state='authorized',provider_subscription_id='subscription',payer_id='3' where id=order_id;
 insert into public.hl_platform_billing_periods(order_id,property_id,starts_at,ends_at,due_at,amount_cents,currency)
 values(order_id,p,due,due+interval '1 month',due,5990000,'ARS') returning id into period_id;
 insert into public.hl_platform_billing_charges(provider_charge_id,period_id,order_id,property_id,provider_due_at) values('10',period_id,order_id,p,due);
 observed:=public.hl_platform_billing_record_payment('11','10',period_id,order_id,p,5990000,0,'approved',due);
 if observed<>'recorded' then raise exception 'first observation failed';end if;
 observed:=public.hl_platform_billing_record_payment('11','10',period_id,order_id,p,5990000,0,'approved',due);
 if observed<>'duplicate' then raise exception 'duplicate failed';end if;
 observed:=public.hl_platform_billing_record_payment('11','10',period_id,order_id,p,5990000,5990000,'refunded',due+interval '1 hour');
 if observed<>'recorded' then raise exception 'refund failed';end if;
 observed:=public.hl_platform_billing_record_payment('11','10',period_id,order_id,p,5990000,0,'approved',due);
 if observed<>'stale' then raise exception 'stale event failed';end if;
 begin
  perform public.hl_platform_billing_record_payment('11','10',period_id,order_id,'22222222-2222-4222-8222-222222222222',5990000,0,'approved',due);
  raise exception 'cross-property payment accepted';
 exception when others then if sqlerrm<>'period_mismatch' then raise; end if;end;
 if (select state from public.hl_platform_billing_payments where provider_payment_id='11')<>'refunded' then raise exception 'stale overwritten';end if;
end;
$test$;
reset role;
do $test$
begin
 if has_table_privilege('anon','public.hl_platform_billing_orders','SELECT')
 or has_table_privilege('authenticated','public.hl_platform_billing_payments','SELECT')
 or has_function_privilege('authenticated','public.hl_platform_billing_claim(uuid,uuid,text,bigint,timestamptz,text,text,text)','EXECUTE')
 then raise exception 'browser role access';end if;
end;
$test$;

set role service_role;
do $test$
declare e public.hl_platform_billing_events%rowtype; p uuid; o uuid; period uuid; due timestamptz:='2027-01-10T03:00:00Z';
begin
 insert into public.hl_platform_billing_events(event_key,topic,resource_id) values(repeat('a',64),'payment','11');
 select * into e from public.hl_platform_billing_claim_events(1);
 if e.lease_id is null or e.attempts<>1 then raise exception 'lease claim failed';end if;
 if exists(select 1 from public.hl_platform_billing_claim_events(1)) then raise exception 'concurrent claim';end if;
 if public.hl_platform_billing_finish_event(e.event_key,gen_random_uuid(),'processed') then raise exception 'foreign lease';end if;
 if not public.hl_platform_billing_finish_event(e.event_key,e.lease_id,'processed') then raise exception 'finish failed';end if;
 if exists(select 1 from public.hl_platform_billing_claim_events(1)) then raise exception 'processed replay';end if;
 select id,property_id into o,p from public.hl_platform_billing_orders where provider_subscription_id='subscription';
 select id into period from public.hl_platform_billing_periods where order_id=o;
 if not public.hl_platform_billing_record_charge('10',period,o,p,due,'11',5990000,5990000,'refunded',due+interval '1 hour') then raise exception 'atomic recording failed';end if;
 if (select count(*) from public.hl_platform_billing_payments where provider_charge_id='10')<>1 then raise exception 'duplicate payment';end if;
 if not public.hl_platform_billing_record_subscription(o,p,'subscription','cancelled',due+interval '2 hours') then raise exception 'cancel failed';end if;
 if not public.hl_platform_billing_record_subscription(o,p,'subscription','authorized',due) then raise exception 'stale handling failed';end if;
 if (select state from public.hl_platform_billing_orders where id=o)<>'cancelled' then raise exception 'stale reactivation';end if;
end;
$test$;
reset role;

set role service_role;
do $test$
declare p uuid:='22222222-2222-4222-8222-222222222222'; actor uuid:='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'; o uuid; due timestamptz:='2027-01-31T03:00:00Z';
begin
 update public.hotel_subscriptions set trial_ends_at=due where property_id=p;
 o:=public.hl_platform_billing_claim(p,actor,'second@example.com',3990000,due,'1','2','starter-monthly-v1');
 update public.hl_platform_billing_orders set state='authorized',provider_subscription_id='subscription2',payer_id='4',consent_at=due-interval '14 days' where id=o;
 if public.hl_platform_billing_schedule_period(o,p,due-interval '1 day')<>'review' then raise exception 'early debit accepted';end if;
 if public.hl_platform_billing_schedule_period(o,p,due)<>'scheduled' then raise exception 'schedule failed';end if;
 if public.hl_platform_billing_schedule_period(o,p,due)<>'existing' then raise exception 'duplicate period';end if;
 if (select ends_at from public.hl_platform_billing_periods where order_id=o and starts_at=due)<>'2027-02-28T03:00:00Z'::timestamptz then raise exception 'short month';end if;
 if public.hl_platform_billing_schedule_period(o,p,'2027-02-28T03:00:00Z')<>'scheduled' then raise exception 'renewal failed';end if;
 if (select ends_at from public.hl_platform_billing_periods where order_id=o and starts_at='2027-02-28T03:00:00Z')<>'2027-03-31T03:00:00Z'::timestamptz then raise exception 'anchor drift';end if;
 if public.hl_platform_billing_schedule_period(o,p,'2027-04-02T03:00:00Z')<>'review' then raise exception 'shift accepted';end if;
end;
$test$;
reset role;
