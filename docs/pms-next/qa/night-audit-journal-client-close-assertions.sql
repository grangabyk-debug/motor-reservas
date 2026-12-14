do $qa$
declare p uuid:='70000000-0000-0000-0000-000000000001';u uuid:='71000000-0000-0000-0000-000000000001';u2 uuid:='71000000-0000-0000-0000-000000000002';d date;v jsonb;result jsonb;
begin
 if exists(select 1 from public.properties) or exists(select 1 from auth.users) then raise exception 'QA requires empty staging';end if;
 begin
 insert into auth.users(id,email,aud,role) values(u,'audit-qa-one@example.invalid','authenticated','authenticated'),(u2,'audit-qa-two@example.invalid','authenticated','authenticated');
 insert into public.hotel_module_catalog(module_code,label,category,base_required,active) values('core_pms','PMS QA','base',true,true),('finance','Finance QA','base',true,true),('housekeeping','Housekeeping QA','base',true,true);
 insert into public.properties(id,name,owner_id) values(p,'QA contable 1',u);
 insert into public.property_members(property_id,user_id,role) values(p,u,'owner') on conflict do nothing;
 perform set_config('request.jwt.claim.sub',u::text,true);
 d:=private.hl_night_audit_local_date(p)-1;
 insert into private.hl_night_audit_journal_start(property_id,first_date,authorized_by) values(p,d,u);
 insert into public.hotel_accounting_expenses(property_id,occurred_on,concept,amount,currency,payment_method,created_by) values(p,d,'Gasto QA',1000,'ARS','Transferencia',u);
 set local role authenticated;
 v:=public.hl_night_audit_journal_state(p,d);
 if v->>'status' is distinct from 'ready' then raise exception 'state: %',v;end if;
 begin perform public.hl_night_audit_confirm_journal(p,d,false);raise exception 'confirmation bypass';exception when invalid_parameter_value then null;end;
 v:=public.hl_night_audit_confirm_journal(p,d,true);
 if v->>'journal_closed' is distinct from 'true' then raise exception 'close: %',v;end if;
 v:=public.hl_night_audit_journal_state(p,d);
 if v->>'status' is distinct from 'journal_closed' or (v->'report'->'totals'->0->>'debit')::numeric is distinct from 1000::numeric then raise exception 'report: %',v;end if;
 if public.hl_night_audit_confirm_journal(p,d,true)->>'already_closed' is distinct from 'true' then raise exception 'duplicate';end if;
 perform set_config('request.jwt.claim.sub',u2::text,true);
 begin perform public.hl_night_audit_confirm_journal(p,d,true);raise exception 'cross tenant close';exception when insufficient_privilege then null;end;
 reset role;
 result:=jsonb_build_object('ready',true,'confirmed_close',true,'report',1000,'requires_confirmation',true,'duplicate_prevented',true,'cross_tenant_denied',true,'rolled_back',true);
 raise exception using errcode='ZX001',message='rollback successful QA';
 exception when sqlstate 'ZX001' then perform set_config('hl.qa_result',result::text,true);end;
end $qa$;
select current_setting('hl.qa_result',true)::jsonb as qa_result;