-- AGO-76 (bloque B): nada se borra, se inhabilita. Comprueba que una cuenta autenticada
-- no puede borrar lo que debe conservarse para auditar (pagos, pedidos, publicaciones,
-- jornadas y, por cascada, reportes e inscripciones), y que en su lugar una publicación
-- se inhabilita con `retirada`. Fixtures propias (prefijo c78); todo se revierte.
begin;
create extension if not exists pgtap with schema extensions;

select plan(8);

-- Fixtures (como postgres, sin RLS) ------------------------------------------

insert into auth.users (id, aud, role, email, email_confirmed_at) values
  ('c7800000-0000-0000-0000-0000000000f1', 'authenticated', 'authenticated', 'fundacion-c78@ejemplo.test', now()),
  ('c7800000-0000-0000-0000-0000000000a1', 'authenticated', 'authenticated', 'tienda-c78@ejemplo.test', now());

insert into public.organizaciones (id, tipo, categoria, nombre, slug, verificada) values
  ('c7810000-0000-0000-0000-000000000001', 'fundacion', 'asilo', 'Fundación C78', 'fundacion-c78', true),
  ('c7810000-0000-0000-0000-000000000002', 'tienda', null, 'Tienda C78', 'tienda-c78', true);

insert into public.perfiles (id, rol, organizacion_id) values
  ('c7800000-0000-0000-0000-0000000000f1', 'fundacion', 'c7810000-0000-0000-0000-000000000001'),
  ('c7800000-0000-0000-0000-0000000000a1', 'tienda', 'c7810000-0000-0000-0000-000000000002') on conflict(id) do update set rol=excluded.rol, organizacion_id=excluded.organizacion_id;

insert into auth.users(id,aud,role,email,email_confirmed_at)
values('c7800000-0000-0000-0000-0000000000d1','authenticated','authenticated','donante-c78@ejemplo.test',now());
insert into public.perfiles(id, rol, nombre_visible)
values('c7800000-0000-0000-0000-0000000000d1', 'donante', 'Donante')
on conflict (id) do update set rol = excluded.rol;

-- Solicitud con pago y pedido (lo que debe conservarse).
insert into public.catalogo_articulos (id, tienda_id, nombre, precio_centavos) values
  ('c7820000-0000-0000-0000-000000000001', 'c7810000-0000-0000-0000-000000000002', 'Despensa C78', 10000);
insert into public.solicitudes (id, organizacion_id, tienda_id, titulo, estado, fecha_limite) values
  ('c7830000-0000-0000-0000-000000000001', 'c7810000-0000-0000-0000-000000000001',
   'c7810000-0000-0000-0000-000000000002', 'Solicitud C78', 'publicada', current_date + 10);
insert into public.solicitud_articulos (id, solicitud_id, articulo_id, cantidad, unidades_pagadas) values
  ('c7840000-0000-0000-0000-000000000001', 'c7830000-0000-0000-0000-000000000001',
   'c7820000-0000-0000-0000-000000000001', 10, 2);
insert into public.pagos (id, solicitud_id, tienda_id, monto_centavos, metodo, estado, pagado_en, donante_id) values
  ('c7850000-0000-0000-0000-000000000001', 'c7830000-0000-0000-0000-000000000001',
   'c7810000-0000-0000-0000-000000000002', 20000, 'qr', 'pagado', now(), 'c7800000-0000-0000-0000-0000000000d1');
insert into public.pedidos (id, solicitud_id, tienda_id) values
  ('c7860000-0000-0000-0000-000000000001', 'c7830000-0000-0000-0000-000000000001', 'c7810000-0000-0000-0000-000000000002');

-- Publicación propia (para probar inhabilitar en vez de borrar).
insert into public.publicaciones (id, organizacion_id, texto, consentimiento) values
  ('c7870000-0000-0000-0000-000000000001', 'c7810000-0000-0000-0000-000000000001', 'Publicación C78', true);

-- Jornada con una inscripción (dato de un tercero que debe conservarse).
insert into public.jornadas (id, organizacion_id, titulo, inicia_en, termina_en, cupos) values
  ('c7880000-0000-0000-0000-000000000001', 'c7810000-0000-0000-0000-000000000001',
   'Jornada C78', now() + interval '1 day', now() + interval '1 day 3 hours', 5);
insert into public.inscripciones_jornada (id, jornada_id, usuario_id, nombre_contacto, contacto, asistentes) values
  ('c7890000-0000-0000-0000-000000000001', 'c7880000-0000-0000-0000-000000000001', 'c7800000-0000-0000-0000-0000000000f1', 'Voluntaria', 'v@ejemplo.test', 1);

-- Como la fundación -----------------------------------------------------------

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"c7800000-0000-0000-0000-0000000000f1","role":"authenticated"}', true);

-- Lo que debe conservarse: el borrado está prohibido (42501, falta el GRANT de DELETE).
select throws_ok($$delete from public.pagos where id = 'c7850000-0000-0000-0000-000000000001'$$,
  '42501', null, 'la fundación no borra un pago');
select throws_ok($$delete from public.pedidos where id = 'c7860000-0000-0000-0000-000000000001'$$,
  '42501', null, 'la fundación no borra un pedido');

-- Publicaciones: ya no se borran; cualquier intento falla. Retirarlas es de moderación
-- (T17), así que el cliente tampoco escribe `retirada`.
select throws_ok($$delete from public.publicaciones where id = 'c7870000-0000-0000-0000-000000000001'$$,
  '42501', null, 'la fundación no borra una publicación');
select is((select count(*)::int from public.publicaciones where id = 'c7870000-0000-0000-0000-000000000001'), 1,
  'la publicación se conserva');

-- Jornadas: ya no se borran; la inscripción del voluntario se conserva.
select throws_ok($$delete from public.jornadas where id = 'c7880000-0000-0000-0000-000000000001'$$,
  '42501', null, 'la fundación no borra una jornada');
select is((select count(*)::int from public.inscripciones_jornada
    where id = 'c7890000-0000-0000-0000-000000000001'), 1,
  'la inscripción del voluntario se conserva');

-- Las políticas de borrado de estas tablas ya no existen.
select is((select count(*)::int from pg_policies
    where tablename in ('publicaciones', 'publicacion_medios', 'jornadas') and cmd = 'DELETE'), 0,
  'publicaciones, publicacion_medios y jornadas ya no tienen política de borrado');
select ok(not has_table_privilege('authenticated', 'public.jornadas', 'DELETE'),
  'authenticated ya no tiene el permiso de borrar jornadas');

reset role;
select * from finish();
rollback;
