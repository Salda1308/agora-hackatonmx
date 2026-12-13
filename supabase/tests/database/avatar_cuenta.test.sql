begin;
create extension if not exists pgtap with schema extensions;
select plan(9);
-- Storage solo deja borrar filas si la sesión lo permite, como hace su API.
-- Las reglas de acceso de avatares se siguen aplicando a cada borrado.
select set_config('storage.allow_delete_query','true',true);

insert into auth.users (id,email,email_confirmed_at) values
 ('a7500000-0000-0000-0000-000000000001','foto-uno@ejemplo.test',now()),
 ('a7500000-0000-0000-0000-000000000002','foto-dos@ejemplo.test',now());

select is((select public from storage.buckets where id='avatares'),false,'fotos en bucket privado');
select is((select file_size_limit from storage.buckets where id='avatares'),2097152::bigint,'fotos limitadas a 2 MB');

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"a7500000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select lives_ok($$insert into storage.objects(bucket_id,name) values ('avatares','a7500000-0000-0000-0000-000000000001/avatar.jpg')$$,'titular sube su foto');
select throws_ok($$insert into storage.objects(bucket_id,name) values ('avatares','a7500000-0000-0000-0000-000000000002/avatar.jpg')$$,'42501',null,'titular no sube foto ajena');
select is((select count(*) from storage.objects where bucket_id='avatares'),1::bigint,'titular ve su foto');
reset role;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"a7500000-0000-0000-0000-000000000002","role":"authenticated"}',true);
select is((select count(*) from storage.objects where bucket_id='avatares'),0::bigint,'otra cuenta no ve la foto');
with borradas as (delete from storage.objects where bucket_id='avatares' returning id)
select is((select count(*) from borradas),0::bigint,'otra cuenta no borra la foto');
reset role;

set local role authenticated;
select set_config('request.jwt.claims','{"sub":"a7500000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select lives_ok($$update storage.objects set metadata='{}'::jsonb where bucket_id='avatares'$$,'titular actualiza su foto');
select lives_ok($$delete from storage.objects where bucket_id='avatares'$$,'titular quita su foto');

select * from finish();
rollback;
