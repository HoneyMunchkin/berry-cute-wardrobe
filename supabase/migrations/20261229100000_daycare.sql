-- Daycare joins the places an outfit can be for. Car stays allowed, so older outfits keep their history.
alter table public.outfits drop constraint outfits_place_check,
  add constraint outfits_place_check check (place in ('indoors','outdoors','car','sleep','daycare'));
