-- An explicit manual VAT exception is a request for fiscal review, never automatic authority to issue.
create or replace function private.hl_guard_tax_exception_draft()
returns trigger language plpgsql set search_path=public,private,pg_temp as $$
declare
  v_exception jsonb := new.billing_to->'tax_exception';
begin
  if tg_op='UPDATE' then
    if old.billing_to ? 'tax_exception' and not coalesce(new.billing_to ? 'tax_exception',false) then
      raise exception using errcode='42501',message='No se puede eliminar el motivo de excepción fiscal de un documento existente.';
    end if;
  end if;
  if v_exception is null then return new; end if;
  if not private.user_has_property_role(new.property_id,array['owner','manager','admin']::text[]) then
    raise exception using errcode='42501',message='Sólo Propietario, Gerencia o Administración pueden registrar o modificar una excepción fiscal.';
  end if;
  if jsonb_typeof(v_exception)<>'object' or length(trim(coalesce(v_exception->>'reason','')))<8 then
    raise exception using errcode='22023',message='Registrá un motivo de excepción fiscal verificable.';
  end if;
  if coalesce(new.status,'') not in ('draft','cancelled','canceled','void') or new.issued_at is not null then
    raise exception using errcode='22023',message='La excepción requiere revisión fiscal antes de emitir. No se autorizó su emisión.';
  end if;
  if tg_op='INSERT' then
    new.billing_to:=jsonb_set(new.billing_to,'{tax_exception}',v_exception||jsonb_build_object('review_required',true,'requested_by',auth.uid(),'requested_at',now()));
  else
    if new.billing_to->'tax_exception' is distinct from old.billing_to->'tax_exception' then
      raise exception using errcode='42501',message='El motivo registrado no se puede modificar; prepará una nueva solicitud.';
    end if;
  end if;
  return new;
end $$;
revoke execute on function private.hl_guard_tax_exception_draft() from public,anon,authenticated;
drop trigger if exists hl_guard_tax_exception_draft on public.hotel_finance_documents;
create trigger hl_guard_tax_exception_draft before insert or update of billing_to,status,issued_at on public.hotel_finance_documents for each row execute function private.hl_guard_tax_exception_draft();
