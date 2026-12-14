-- Disposable PostgreSQL regression; synthetic properties only.
do $t$ begin
 if (select count(*) from public.hl_addon_sale_catalog)<>13 or exists(select 1 from public.hl_addon_sale_catalog where sale_enabled or operational) then raise exception 'unsafe_catalog';end if;
 if has_table_privilege('authenticated','public.hl_addon_orders','SELECT') or has_function_privilege('authenticated','public.hl_addon_claim(uuid,text,uuid,text,bigint,text,text,text)','EXECUTE') or has_function_privilege('anon','public.hl_addon_paid_access(uuid,text)','EXECUTE') then raise exception 'browser_access';end if;
end;$t$;
update public.hl_addon_sale_catalog set sale_enabled=true,operational=true where module_code in ('channel_manager','maintenance');
update public.hotel_subscriptions set status='active' where property_id in ('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222');
set role service_role;
do $t$
declare p uuid:='11111111-1111-4111-8111-111111111111'; other uuid:='22222222-2222-4222-8222-222222222222'; actor uuid:='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'; o uuid; per uuid; due timestamptz:=now()-interval '1 day'; ts timestamptz:=now(); before_price numeric;
begin
 select price_amount into before_price from public.hotel_subscriptions where property_id=p;
 begin perform public.hl_addon_claim(other,'channel_manager',actor,'owner@example.org',8990000,'1','2','addon-monthly-v1');raise exception 'unexpected_success';exception when others then if sqlerrm<>'forbidden' then raise;end if;end;
 begin perform public.hl_addon_claim(p,'channel_manager',actor,'owner@example.org',1,'1','2','addon-monthly-v1');raise exception 'unexpected_success';exception when others then if sqlerrm<>'module_unavailable' then raise;end if;end;
 begin perform public.hl_addon_claim(p,'arca',actor,'owner@example.org',8990000,'1','2','addon-monthly-v1');raise exception 'unexpected_success';exception when others then if sqlerrm<>'module_unavailable' then raise;end if;end;
 o:=public.hl_addon_claim(p,'channel_manager',actor,'owner@example.org',8990000,'1','2','addon-monthly-v1');
 begin perform public.hl_addon_claim(p,'channel_manager',actor,'owner@example.org',8990000,'1','2','addon-monthly-v1');raise exception 'unexpected_success';exception when unique_violation then null;end;
 update public.hl_addon_orders set state='authorized',provider_subscription_id='addon_fixture',payer_id='9' where id=o;
 insert into public.hl_addon_periods(order_id,property_id,module_code,starts_at,ends_at,due_at,amount_cents) values(o,p,'channel_manager',due,now()+interval '29 days',due,8990000) returning id into per;
 if public.hl_addon_paid_access(p,'channel_manager') then raise exception 'authorization_is_not_payment';end if;
 perform public.hl_addon_record_payment(o,p,'channel_manager',per,'201','202',8990000,0,'pending',ts);
 if public.hl_addon_paid_access(p,'channel_manager') then raise exception 'pending_grant';end if;
 perform public.hl_addon_record_payment(o,p,'channel_manager',per,'201','202',8990000,0,'approved',ts+interval '1 second');
 if not public.hl_addon_paid_access(p,'channel_manager') or public.hl_addon_paid_access(other,'channel_manager') or public.hl_addon_paid_access(p,'maintenance') then raise exception 'wrong_grant';end if;
 perform public.hl_addon_record_payment(o,p,'channel_manager',per,'201','202',8990000,0,'approved',ts+interval '1 second');
 perform public.hl_addon_record_payment(o,p,'channel_manager',per,'201','202',8990000,0,'pending',ts);
 if (select count(*) from public.hl_addon_payments where order_id=o)<>1 or not public.hl_addon_paid_access(p,'channel_manager') then raise exception 'non_idempotent';end if;
 update public.hl_addon_orders set state='cancelled',cancelled_at=now() where id=o;
 if not public.hl_addon_paid_access(p,'channel_manager') then raise exception 'cancel_lost_paid_period';end if;
 perform public.hl_addon_record_payment(o,p,'channel_manager',per,'201','202',8990000,8990000,'refunded',ts+interval '2 seconds');
 if public.hl_addon_paid_access(p,'channel_manager') then raise exception 'refunded_access';end if;
 if (select price_amount from public.hotel_subscriptions where property_id=p) is distinct from before_price then raise exception 'starter_changed';end if;
end;$t$;
reset role;
