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
