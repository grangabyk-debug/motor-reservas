do $qa$
declare p uuid:='70000000-0000-0000-0000-000000000001';p2 uuid:='70000000-0000-0000-0000-000000000002';u uuid:='71000000-0000-0000-0000-000000000001';u2 uuid:='71000000-0000-0000-0000-000000000002';d date;v jsonb;result jsonb;
begin
 if exists(select 1 from public.properties) or exists(select 1 from auth.users) then raise exception 'QA requires empty staging';end if;
 begin
 insert into auth.users(id,email,aud,role) values(u,'audit-qa-one@example.invalid','authenticated','authenticated'),(u2,'audit-qa-two@example.invalid','authenticated','authenticated');
 insert into public.hotel_module_catalog(module_code,label,category,base_required,active) values('core_pms','PMS QA','base',true,true),('finance','Finance QA','base',true,true),('housekeeping','Housekeeping QA','base',true,true);
 insert into public.properties(id,name,owner_id) values(p,'QA contable 1',u),(p2,'QA contable 2',u2);
 insert into public.property_members(property_id,user_id,role) values(p,u,'owner'),(p2,u2,'owner') on conflict do nothing;
 perform set_config('request.jwt.claim.sub',u::text,true);
 d:=private.hl_night_audit_local_date(p);
 insert into public.hotel_accounting_expenses(property_id,occurred_on,concept,amount,currency,payment_method,created_by) values(p2,d-1,'Histórico QA',10,'ARS','Transferencia',u2);
 set local role authenticated;
 v:=public.hl_night_audit_journal_state(p,d);
 if v->>'status' is distinct from 'not_configured' or v->>'can_start' is distinct from 'true' then raise exception 'initial state %',v;end if;
 begin perform public.hl_night_audit_start_empty_journal(p,false);raise exception 'started without confirmation';exception when invalid_parameter_value then null;end;
 v:=public.hl_night_audit_start_empty_journal(p,true);
 if v->>'started' is distinct from 'true' or v->>'first_date' is distinct from d::text then raise exception 'opening failed %',v;end if;
 if public.hl_night_audit_start_empty_journal(p,true)->>'already_started' is distinct from 'true' then raise exception 'duplicate start';end if;
 if public.hl_night_audit_journal_state(p,d)->>'status' is distinct from 'current_day' then raise exception 'today status';end if;
 if public.hl_night_audit_journal_state(p,d-1)->>'status' is distinct from 'before_start' then raise exception 'retroactive date allowed';end if;
 begin perform public.hl_night_audit_confirm_journal(p,d,true);raise exception 'today close allowed';exception when invalid_parameter_value then null;end;
 begin perform public.hl_night_audit_journal_state(p2,d);raise exception 'cross tenant state access';exception when insufficient_privilege then null;end;
 perform set_config('request.jwt.claim.sub',u2::text,true);
 v:=public.hl_night_audit_start_empty_journal(p2,true);
 if v->>'started' is distinct from 'false' or v->>'status' is distinct from 'opening_reconciliation_required' then raise exception 'historical opening allowed %',v;end if;
 reset role;
 if (select count(*) from public.hotel_chart_accounts where property_id=p and system_key in ('unbilled_receivable','deferred_revenue','fx_clearing'))<>3 then raise exception 'accounts missing';end if;
 result:=jsonb_build_object('zero_opening',true,'accounts',3,'requires_confirmation',true,'no_backdating',true,'no_close_today',true,'idempotent',true,'existing_history_blocked',true,'cross_tenant_denied',true,'rolled_back',true);
 raise exception using errcode='ZX001',message='rollback successful QA';
 exception when sqlstate 'ZX001' then perform set_config('hl.qa_result',result::text,true);end;
end $qa$;
select current_setting('hl.qa_result',true)::jsonb as qa_result;