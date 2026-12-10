-- AGO-75: fotografía privada de cuenta. Solo la persona titular puede leerla o cambiarla.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatares', 'avatares', false, 2097152, array['image/jpeg']);

create policy avatar_leer_propio on storage.objects for select to authenticated
using (bucket_id = 'avatares' and name = auth.uid()::text || '/avatar.jpg');

create policy avatar_crear_propio on storage.objects for insert to authenticated
with check (bucket_id = 'avatares' and name = auth.uid()::text || '/avatar.jpg');

create policy avatar_editar_propio on storage.objects for update to authenticated
using (bucket_id = 'avatares' and name = auth.uid()::text || '/avatar.jpg')
with check (bucket_id = 'avatares' and name = auth.uid()::text || '/avatar.jpg');

create policy avatar_borrar_propio on storage.objects for delete to authenticated
using (bucket_id = 'avatares' and name = auth.uid()::text || '/avatar.jpg');
