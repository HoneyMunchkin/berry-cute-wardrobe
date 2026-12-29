-- A second copy of a photo with its background removed. The original is always kept.
alter table public.item_photos add column cutout text unique,
  add constraint item_photos_cutout check (
    cutout ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'
    and split_part(cutout, '/', 1) = household_id::text);
grant insert (cutout), update (cutout) on public.item_photos to authenticated;
