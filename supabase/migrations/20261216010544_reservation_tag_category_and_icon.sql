alter table public.hotel_reservation_tag_catalog
 add column category text not null default '' check(length(btrim(category))<=48),
 add column icon text not null default '' check(icon in ('','star','clock','heart','flag','briefcase','gift','accessibility','alert','check','calendar','users','key'));
grant insert(category,icon),update(category,icon) on public.hotel_reservation_tag_catalog to authenticated;
