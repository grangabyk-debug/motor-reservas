\set ON_ERROR_STOP on
select public.qa_assert(current_database()='night_audit_qa','disposable nightly allocation QA');
\ir night-audit-nightly-allocation.candidate.sql
do $qa$
declare r jsonb;
begin
 r:=private.hl_night_audit_nightly_allocation('[{"fecha":"2026-12-12","tarifa_neta":100,"fuente":"calendar_room"},{"fecha":"2026-12-13","tarifa_neta":200,"fuente":"calendar_room"},{"fecha":"2026-12-14","tarifa_neta":300,"fuente":"calendar_room"}]','2026-12-12','2026-12-15',600,126,726);
 perform public.qa_assert(jsonb_array_length(r)=3,'night count');
 perform public.qa_assert((r->0->>'gross')::numeric=121 and (r->2->>'gross')::numeric=363,'variable calendar rates');
 perform public.qa_assert((select sum((x->>'gross')::numeric)=726 from jsonb_array_elements(r)x),'gross conserved');
 perform public.qa_assert((select sum((x->>'tax')::numeric)=126 from jsonb_array_elements(r)x),'tax conserved');
 r:=private.hl_night_audit_nightly_allocation('[{"fecha":"2026-12-12","tarifa_neta":0.333333,"fuente":"manual"},{"fecha":"2026-12-13","tarifa_neta":0.333333,"fuente":"manual"},{"fecha":"2026-12-14","tarifa_neta":0.333334,"fuente":"manual"}]','2026-12-12','2026-12-15',1,0.21,1.21);
 perform public.qa_assert((select sum((x->>'gross')::numeric)=1.21 and bool_and((x->>'gross')::numeric=round((x->>'gross')::numeric,2)) from jsonb_array_elements(r)x),'cent rounding conserved');
 begin perform private.hl_night_audit_nightly_allocation('[{"fecha":"2026-12-12","tarifa_neta":100,"fuente":"snapshot_average_fallback"}]','2026-12-12','2026-12-13',100,0,100);raise exception 'estimated rate accepted';exception when invalid_parameter_value then null;end;
 begin perform private.hl_night_audit_nightly_allocation('[{"fecha":"2026-12-12","tarifa_neta":100,"fuente":"manual"},{"fecha":"2026-12-12","tarifa_neta":100,"fuente":"manual"}]','2026-12-12','2026-12-14',200,0,200);raise exception 'duplicate accepted';exception when invalid_parameter_value then null;end;
 begin perform private.hl_night_audit_nightly_allocation('[{"fecha":"2026-12-12","tarifa_neta":100,"fuente":"manual"}]','2026-12-12','2026-12-13',101,0,101);raise exception 'mismatch accepted';exception when invalid_parameter_value then null;end;
end $qa$;
select public.qa_assert(not has_function_privilege('authenticated','private.hl_night_audit_nightly_allocation(jsonb,date,date,numeric,numeric,numeric)','execute'),'nightly allocator private');
