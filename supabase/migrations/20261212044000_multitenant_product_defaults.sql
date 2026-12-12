-- Single property initialization contract, irrespective of signup or assisted onboarding.
-- Never copy another tenant's settings or update an existing hotel's personal choices.
CREATE OR REPLACE FUNCTION private.hl_seed_property_product_defaults()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $function$
BEGIN
 INSERT INTO public.property_settings(property_id,settings,updated_at,updated_by)
 VALUES (NEW.id,'{"preferences":{"currency":"ARS","timezone":"America/Argentina/Buenos_Aires","checkin_time":"15:00","checkout_time":"11:00","language":"es-AR","early_checkin_percent":35,"late_checkout_percent":35,"early_checkin_time":"08:00","late_checkout_time":"18:00"},"taxes":{"enabled":true,"country":"AR","vat_rate":21,"show_breakdown":true,"default_recipient_condition":"consumidor_final","additional_taxes_enabled":true,"price_tax_mode":"tax_included"},"pricing":{"rate_currency":"ARS","fx_mode":"automatic"}}'::jsonb,now(),NEW.owner_id)
 ON CONFLICT(property_id) DO NOTHING;
 RETURN NEW;
END;
$function$;
REVOKE ALL ON FUNCTION private.hl_seed_property_product_defaults() FROM PUBLIC,anon,authenticated;
DROP TRIGGER IF EXISTS trg_hl_seed_property_product_defaults ON public.properties;
CREATE TRIGGER trg_hl_seed_property_product_defaults AFTER INSERT ON public.properties FOR EACH ROW EXECUTE FUNCTION private.hl_seed_property_product_defaults();
-- Align the DB defaults with the common booking editor, only for new records.
ALTER TABLE public.hotel_booking_engines ALTER COLUMN max_advance_days SET DEFAULT 365, ALTER COLUMN booking_message SET DEFAULT 'Consultá disponibilidad y reservá directamente con nosotros.';
-- Finance and housekeeping are included in the base plan, as already enforced by the base resolver.
UPDATE public.hotel_module_catalog SET base_required=true WHERE module_code IN ('core_pms','finance','housekeeping') AND base_required IS DISTINCT FROM true;
