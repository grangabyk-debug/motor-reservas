set role service_role;
do $t$
declare p uuid:='22222222-2222-4222-8222-222222222222';o uuid;per uuid;l uuid;due timestamptz:=now()-interval '8 days';a text;
begin
 select id into o from public.hl_platform_billing_orders where provider_subscription_id='subscription2';
 update public.hotel_subscriptions set trial_ends_at=now()-interval '9 days' where property_id=p;
 insert into public.hl_platform_billing_periods(order_id,property_id,starts_at,ends_at,due_at,amount_cents,currency) values(o,p,due,now()+interval '20 days',due,3990000,'ARS') returning id into per;
 if public.hl_platform_billing_apply_access(o,p)<>'review' then raise exception 'missing evidence activated';end if;
 perform public.hl_platform_billing_record_charge('90',per,o,p,due,'91',3990000,0,'rejected',now()-interval '1 hour');
 if public.hl_platform_billing_apply_access(o,p)<>'past_due' then raise exception 'verified overdue failed';end if;
 perform public.hl_platform_billing_record_charge('90',per,o,p,due,'92',3990000,0,'approved',now());
 if public.hl_platform_billing_apply_access(o,p)<>'active' then raise exception 'paid activation failed';end if;
 if (select status from public.hotel_subscriptions where property_id=p)<>'active' then raise exception 'contract not updated';end if;
 insert into public.hl_platform_payment_links(actor_id,client_name,concept,amount_cents,proposal,seller_id,application_id,state,provider_preference_id,checkout_url,expires_at) values('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Fixture','Implementation',10000,'{}','1','2','ready','pref','https://www.mercadopago.com.ar/checkout/start?pref_id=pref',now()+interval '7 days') returning id into l;
 if not public.hl_platform_record_link_payment(l,'100',10000,0,'approved',now()) then raise exception 'link payment failed';end if;
 if not public.hl_platform_record_link_payment(l,'100',10000,0,'approved',now()) then raise exception 'link repeat failed';end if;
 if (select count(*) from public.hl_platform_link_payments where link_id=l)<>1 then raise exception 'duplicate';end if;
end;
$t$;
reset role;
do $t$ begin
 if has_table_privilege('authenticated','public.hl_platform_payment_links','SELECT') or has_function_privilege('authenticated','public.hl_platform_billing_apply_access(uuid,uuid)','EXECUTE') then raise exception 'browser access';end if;
end; $t$;
