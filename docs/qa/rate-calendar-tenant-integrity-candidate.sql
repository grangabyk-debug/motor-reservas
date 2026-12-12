-- Candidate only. Apply via a tracked migration after QA and explicit release authorization.
-- Existing rows must be consistent; fail rather than repair silently.
set local lock_timeout='3s';
alter table public.habitaciones add constraint habitaciones_property_id_id_key unique(property_id,id);
alter table public.hotel_rate_calendar add constraint hotel_rate_calendar_room_property_fk foreign key(property_id,habitacion_id) references public.habitaciones(property_id,id) on delete cascade;
