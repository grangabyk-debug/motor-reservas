create unique index hl_cash_one_open_per_property on public.hotel_cash_sessions(property_id) where status='open';
alter table public.hotel_cash_sessions add constraint hl_cash_session_id_property_unique unique(id,property_id);
alter table public.hotel_cash_movements add constraint hl_cash_movement_session_property_fk foreign key(session_id,property_id) references public.hotel_cash_sessions(id,property_id) on delete cascade;
