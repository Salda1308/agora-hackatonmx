begin;
create extension if not exists pgtap with schema extensions;

select plan(22);

-- Fixtures (como postgres, sin RLS) ------------------------------------------

insert into auth.users (id, aud, role, email, email_confirmed_at) values
  ('c2100000-0000-0000-0000-0000000000f1', 'authenticated', 'authenticated', 'fundacion-t21@ejemplo.test', now()),
  ('c2100000-0000-0000-0000-0000000000a1', 'authenticated', 'authenticated', 'tienda-t21@ejemplo.test', now()),
  ('c2100000-0000-0000-0000-0000000000a2', 'authenticated', 'authenticated', 'otra-tienda-t21@ejemplo.test', now()),
  ('c2100000-0000-0000-0000-0000000000b1', 'authenticated', 'authenticated', 'repartidor-1-t21@ejemplo.test', now()),
  ('c2100000-0000-0000-0000-0000000000b2', 'authenticated', 'authenticated', 'repartidor-2-t21@ejemplo.test', now());

insert into public.organizaciones (id, tipo, categoria, nombre, slug, verificada) values
  ('c2110000-0000-0000-0000-000000000001', 'fundacion', 'asilo', 'Asilo T21', 'asilo-t21', true),
  ('c2110000-0000-0000-0000-000000000002', 'tienda', null, 'Tienda T21', 'tienda-t21', true),
  ('c2110000-0000-0000-0000-000000000003', 'tienda', null, 'Otra tienda T21', 'otra-tienda-t21', true);

insert into public.perfiles (id, rol, organizacion_id) values
  ('c2100000-0000-0000-0000-0000000000f1', 'fundacion', 'c2110000-0000-0000-0000-000000000001'),
  ('c2100000-0000-0000-0000-0000000000a1', 'tienda', 'c2110000-0000-0000-0000-000000000002'),
  ('c2100000-0000-0000-0000-0000000000a2', 'tienda', 'c2110000-0000-0000-0000-000000000003'),
  ('c2100000-0000-0000-0000-0000000000b1', 'donante', null),
  ('c2100000-0000-0000-0000-0000000000b2', 'donante', null) on conflict(id) do update set rol=excluded.rol, organizacion_id=excluded.organizacion_id;

insert into public.catalogo_articulos (id, tienda_id, nombre, precio_centavos) values
  ('c2120000-0000-0000-0000-000000000001', 'c2110000-0000-0000-0000-000000000002', 'Frijol T21', 2000);

insert into public.solicitudes (id, organizacion_id, tienda_id, titulo, estado) values
  ('c2130000-0000-0000-0000-000000000001', 'c2110000-0000-0000-0000-000000000001',
   'c2110000-0000-0000-0000-000000000002', 'Solicitud T21', 'publicada');

insert into public.solicitud_articulos (id, solicitud_id, articulo_id, cantidad, unidades_pagadas) values
  ('c2140000-0000-0000-0000-000000000001', 'c2130000-0000-0000-0000-000000000001',
   'c2120000-0000-0000-0000-000000000001', 10, 3);

insert into public.pedidos (id, solicitud_id, tienda_id) values
  ('c2150000-0000-0000-0000-000000000001', 'c2130000-0000-0000-0000-000000000001', 'c2110000-0000-0000-0000-000000000002'),
  ('c2150000-0000-0000-0000-000000000002', 'c2130000-0000-0000-0000-000000000001', 'c2110000-0000-0000-0000-000000000002');
insert into public.pedido_articulos (pedido_id, solicitud_articulo_id, unidades) values
  ('c2150000-0000-0000-0000-000000000001', 'c2140000-0000-0000-0000-000000000001', 2),
  ('c2150000-0000-0000-0000-000000000002', 'c2140000-0000-0000-0000-000000000001', 1);

-- AGO-76 (bloque A): la tienda solo marca listo con la solicitud cerrada.
update public.solicitudes set estado = 'cerrada', cerrada_en = now(), cerrada_motivo = 'vencimiento'
where id = 'c2130000-0000-0000-0000-000000000001';
update public.pedidos set estado = 'listo'
where id in ('c2150000-0000-0000-0000-000000000001', 'c2150000-0000-0000-0000-000000000002');

create temp table t21 as select id, codigo_recogida from public.pedidos where id::text like 'c215%';
grant select on t21 to authenticated, anon;
select hasnt_table('public','tareas','Sin tareas');
select hasnt_table('public','entregas','Sin entregas');
select hasnt_table('public','eventos_tarea','Sin eventos del rol retirado');
select hasnt_function('public','tomar_tarea',array['uuid'],'Sin RPC de tareas');
select is((select count(*) from storage.buckets where id='entregas'),0::bigint,'Sin bucket de entrega');

update auth.users set email_confirmed_at=now() where email_confirmed_at is null;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"c2100000-0000-0000-0000-0000000000f1","role":"authenticated"}',true);
select is((select codigo_recogida from public.recogidas_de_mi_fundacion() where id::text like '%001'),
 (select codigo_recogida from t21 where id::text like '%001'),'Fundación ve su código');
select throws_ok($$select codigo_recogida from public.pedidos$$,'42501',null,'No hay lectura directa de código');
select throws_ok($$select public.confirmar_recogida((select id from t21 limit 1),'X')$$,
 '42501','Solo la tienda del pedido confirma la recogida','Fundación no confirma');
select set_config('request.jwt.claims','{"sub":"c2100000-0000-0000-0000-0000000000a2","role":"authenticated"}',true);
select is((select count(*) from public.recogidas_de_mi_fundacion()),0::bigint,'Otra tienda no obtiene código');
select throws_ok($$select public.confirmar_recogida((select id from t21 limit 1),'X')$$,
 'P0002','No hay una recogida por confirmar','Otra tienda no confirma');
select set_config('request.jwt.claims','{"sub":"c2100000-0000-0000-0000-0000000000a1","role":"authenticated"}',true);
select is((select resultado from public.confirmar_recogida(
 (select id from t21 where id::text like '%001'),(select codigo_recogida from t21 where id::text like '%001'))),
 'confirmada','La tienda confirma sin intermediario');
select throws_ok($$select public.confirmar_recogida((select id from t21 where id::text like '%001'),
 (select codigo_recogida from t21 where id::text like '%001'))$$,'P0002','No hay una recogida por confirmar','No duplica entrega');
select is((select estado::text from public.pedidos where id::text like 'c215%001'),'entregado','Pedido cerrado');
select is((select unidades_entregadas from public.solicitud_articulos where id::text like 'c214%'),2,'Contador actualizado una vez');
select is((select resultado from public.confirmar_recogida((select id from t21 where id::text like '%002'),'X')),'incorrecto','Error uno');
select is((select intentos_restantes from public.confirmar_recogida((select id from t21 where id::text like '%002'),'X')),3,'Error dos');
select is((select intentos_restantes from public.confirmar_recogida((select id from t21 where id::text like '%002'),'X')),2,'Error tres');
select is((select intentos_restantes from public.confirmar_recogida((select id from t21 where id::text like '%002'),'X')),1,'Error cuatro');
select is((select resultado from public.confirmar_recogida((select id from t21 where id::text like '%002'),'X')),'bloqueada','Quinto bloquea');
select is((select resultado from public.confirmar_recogida((select id from t21 where id::text like '%002'),
 (select codigo_recogida from t21 where id::text like '%002'))),'bloqueada','Código correcto no evita bloqueo');
reset role;
select is((select unidades_entregadas from public.solicitud_articulos where id::text like 'c214%'),2,'Bloqueo conserva contador');
set local role anon;
select throws_ok($$select public.recogidas_de_mi_fundacion()$$,'42501',null,'Anónimo no ve recogidas');
reset role;
select * from finish();
rollback;
