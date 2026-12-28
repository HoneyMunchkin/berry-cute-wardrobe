-- Private bucket: 2 MB per file, JPEG, PNG and WebP only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('wardrobe', 'wardrobe', false, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = excluded.public,
  file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- View and add only. With no UPDATE or DELETE policy, photos cannot be replaced or erased from the app.
create policy wardrobe_photos_select on storage.objects for select to authenticated
  using (bucket_id = 'wardrobe'
    and (storage.foldername(name))[1] in (select h::text from private.my_households() h));
create policy wardrobe_photos_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'wardrobe'
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}\.(jpg|png|webp)$'
    and (storage.foldername(name))[1] in (select h::text from private.my_households() h));
