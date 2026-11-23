-- AGO-35: panel de moderación. Permisos (anon, authenticated sin ser moderador,
-- moderador), altas, comentarios reportados y bloqueos, y registro en
-- acciones_moderacion. Fixtures propias (prefijo a35); todo se revierte.
begin;
create extension if not exists pgtap with schema extensions;

select plan(62);

-- Fixtures (como postgres, sin RLS) ------------------------------------------

insert into auth.users (id, aud, role, email, email_confirmed_at) values
  ('a3500000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'moderadora-a35@ejemplo.test', now()),
  ('a3500000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'vecina-a35@ejemplo.test', now()),
  ('a3500000-0000-0000-0000-000000000003', 'authenticated', 'authenticated', 'repartidor-a35@ejemplo.test', now()),
  ('a3500000-0000-0000-0000-000000000004', 'authenticated', 'authenticated', 'fundacion-a35@ejemplo.test', now()),
  ('a3500000-0000-0000-0000-000000000005', 'authenticated', 'authenticated', 'tienda-a35@ejemplo.test', now()),
  ('a3500000-0000-0000-0000-000000000006', 'authenticated', 'authenticated', 'autor-a35@ejemplo.test', now());

insert into privado.moderadores (usuario_id) values ('a3500000-0000-0000-0000-000000000001');

-- Tres solicitudes pendientes, de la más antigua a la más nueva. La tienda ya tiene
-- un rechazo previo.
insert into public.solicitudes_alta (id, usuario_id, rol, nombre_contacto, telefono, ciudad, org_nombre,
  org_categoria, org_descripcion, rfc, enlace, estado, motivo, creada_en, resuelta_en, resuelta_por) values
  ('a3510000-0000-0000-0000-000000000001', 'a3500000-0000-0000-0000-000000000004', 'fundacion', 'Fer A35',
   '5535000001', 'Puebla', 'Albergue Prueba A35', 'albergue',
   'Damos techo y comida a personas en tránsito todas las noches.', null, 'https://ejemplo.org/a35',
   'pendiente', null, now() - interval '3 hours', null, null),
  ('a3510000-0000-0000-0000-000000000002', 'a3500000-0000-0000-0000-000000000003', 'repartidor', 'Rex A35',
   '5535000002', 'CDMX', null, null, null, null, null, 'pendiente', null, now() - interval '2 hours', null, null),
  ('a3510000-0000-0000-0000-000000000009', 'a3500000-0000-0000-0000-000000000005', 'tienda', 'Toño A35',
   '5535000009', 'CDMX', 'Tienda Vieja A35', null, null, 'AAA350101AB1', null, 'rechazada', 'Sin datos',
   now() - interval '2 days', now() - interval '2 days', 'equipo'),
  ('a3510000-0000-0000-0000-000000000003', 'a3500000-0000-0000-0000-000000000005', 'tienda', 'Toño A35',
   '5535000003', 'CDMX', 'Tienda Prueba A35', null, null, 'AAA350101AB2', null, 'pendiente', null,
   now() - interval '1 hours', null, null);

-- Comentarios: 1 con un reporte abierto; 2 ocultado solo por tres reportes; 3 con su
-- reporte ya atendido; 4 borrado con reporte abierto; 5 con reporte abierto para borrar.
insert into public.comentarios (id, tipo, objetivo_id, usuario_id, texto, creado_en, oculto, oculto_en, borrado_en)
values
  ('a3520000-0000-0000-0000-000000000001', 'publicacion', gen_random_uuid(), 'a3500000-0000-0000-0000-000000000006',
   'Uno', now() - interval '50 minutes', false, null, null),
  ('a3520000-0000-0000-0000-000000000002', 'publicacion', gen_random_uuid(), 'a3500000-0000-0000-0000-000000000006',
   'Dos', now() - interval '40 minutes', true, now(), null),
  ('a3520000-0000-0000-0000-000000000003', 'publicacion', gen_random_uuid(), 'a3500000-0000-0000-0000-000000000006',
   'Tres', now() - interval '30 minutes', false, null, null),
  ('a3520000-0000-0000-0000-000000000004', 'publicacion', gen_random_uuid(), 'a3500000-0000-0000-0000-000000000006',
   'Cuatro', now() - interval '20 minutes', false, null, now()),
  ('a3520000-0000-0000-0000-000000000005', 'publicacion', gen_random_uuid(), 'a3500000-0000-0000-0000-000000000006',
   'Cinco', now() - interval '10 minutes', false, null, null);
insert into public.reportes_comentario (comentario_id, usuario_id, motivo, estado) values
  ('a3520000-0000-0000-0000-000000000001', 'a3500000-0000-0000-0000-000000000002', 'spam', 'abierto'),
  ('a3520000-0000-0000-0000-000000000002', 'a3500000-0000-0000-0000-000000000002', 'insulto', 'abierto'),
  ('a3520000-0000-0000-0000-000000000002', 'a3500000-0000-0000-0000-000000000003', 'insulto', 'abierto'),
  ('a3520000-0000-0000-0000-000000000002', 'a3500000-0000-0000-0000-000000000004', 'acoso', 'abierto'),
  ('a3520000-0000-0000-0000-000000000003', 'a3500000-0000-0000-0000-000000000002', 'spam', 'atendido'),
  ('a3520000-0000-0000-0000-000000000004', 'a3500000-0000-0000-0000-000000000002', 'spam', 'abierto'),
  ('a3520000-0000-0000-0000-000000000005', 'a3500000-0000-0000-0000-000000000002', 'spam', 'abierto');

-- Privilegios -----------------------------------------------------------------

select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'moderacion\_%'), 8, 'existen las ocho funciones del panel');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'moderacion\_%'
             and p.prosecdef and p.proconfig @> array['search_path=""']), 8,
  'las ocho son security definer con search_path fijo');
select ok(not has_function_privilege('anon', 'public.moderacion_aprobar(uuid)', 'execute'),
  'anon no ejecuta moderacion_aprobar');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'moderacion\_%'
             and has_function_privilege('anon', p.oid, 'execute')), 0, 'anon no ejecuta ninguna función del panel');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname like 'moderacion\_%'
             and has_function_privilege('authenticated', p.oid, 'execute')), 8,
  'authenticated ejecuta las funciones del panel (cada una revisa si es moderador)');
select ok(not has_function_privilege('authenticated', 'public.aprobar_alta(uuid, text)', 'execute')
  and not has_function_privilege('anon', 'public.aprobar_alta(uuid, text)', 'execute')
  and has_function_privilege('service_role', 'public.aprobar_alta(uuid, text)', 'execute'),
  'aprobar_alta sigue solo para service_role');
select ok(not has_function_privilege('authenticated', 'public.rechazar_alta(uuid, text, text)', 'execute')
  and not has_function_privilege('anon', 'public.rechazar_alta(uuid, text, text)', 'execute')
  and has_function_privilege('service_role', 'public.rechazar_alta(uuid, text, text)', 'execute'),
  'rechazar_alta sigue solo para service_role');
select ok(not has_function_privilege('authenticated', 'privado.moderador_actual()', 'execute'),
  'authenticated no llama a privado.moderador_actual directo');

-- anon ------------------------------------------------------------------------

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$select * from public.moderacion_pendientes()$$, '42501', null, 'anon no ve pendientes');
select throws_ok($$select public.moderacion_aprobar('a3510000-0000-0000-0000-000000000002')$$, '42501', null,
  'anon no aprueba');
select throws_ok($$select public.moderacion_rechazar('a3510000-0000-0000-0000-000000000002', 'No pasa la revisión')$$,
  '42501', null, 'anon no rechaza');
select throws_ok($$select * from public.moderacion_comentarios()$$, '42501', null, 'anon no ve comentarios reportados');
select throws_ok($$select public.moderacion_bloquear('a3500000-0000-0000-0000-000000000006', 'Insultos repetidos')$$,
  '42501', null, 'anon no bloquea');

-- authenticated sin ser moderador ---------------------------------------------

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a3500000-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok($$select * from public.moderacion_pendientes()$$, '42501',
  'Solo el equipo de moderación tiene acceso', 'quien no modera no ve pendientes');
select throws_ok($$select public.moderacion_aprobar('a3510000-0000-0000-0000-000000000002')$$, '42501',
  'Solo el equipo de moderación tiene acceso', 'quien no modera no aprueba');
select throws_ok($$select public.moderacion_rechazar('a3510000-0000-0000-0000-000000000002', 'No pasa la revisión')$$,
  '42501', 'Solo el equipo de moderación tiene acceso', 'quien no modera no rechaza');
select throws_ok($$select * from public.moderacion_comentarios()$$, '42501',
  'Solo el equipo de moderación tiene acceso', 'quien no modera no ve comentarios reportados');
select throws_ok($$select public.moderacion_comentario('a3520000-0000-0000-0000-000000000001', 'ocultar', 'Insulta a alguien')$$,
  '42501', 'Solo el equipo de moderación tiene acceso', 'quien no modera no oculta');
select throws_ok($$select * from public.moderacion_bloqueados()$$, '42501',
  'Solo el equipo de moderación tiene acceso', 'quien no modera no ve bloqueos');
select throws_ok($$select public.moderacion_bloquear('a3500000-0000-0000-0000-000000000006', 'Insultos repetidos')$$,
  '42501', 'Solo el equipo de moderación tiene acceso', 'quien no modera no bloquea');
select throws_ok($$select public.moderacion_desbloquear('a3500000-0000-0000-0000-000000000006')$$,
  '42501', 'Solo el equipo de moderación tiene acceso', 'quien no modera no desbloquea');
select throws_ok($$select * from privado.moderadores$$, '42501', null, 'authenticated no lee la tabla de moderadores');
select throws_ok($$insert into privado.moderadores (usuario_id) values ('a3500000-0000-0000-0000-000000000002')$$,
  '42501', null, 'authenticated no se agrega como moderador');

-- Moderador: altas ------------------------------------------------------------

select set_config('request.jwt.claims', '{"sub":"a3500000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is((select array_agg(rol || ':' || correo || ':' || rechazos_previos) from public.moderacion_pendientes()),
  array['fundacion:fundacion-a35@ejemplo.test:0', 'repartidor:repartidor-a35@ejemplo.test:0',
        'tienda:tienda-a35@ejemplo.test:1'],
  'el moderador ve las pendientes, la más antigua primero, con correo y rechazos previos');
select is((select enlace || '|' || org_categoria || '|' || telefono from public.moderacion_pendientes() where rol = 'fundacion'),
  'https://ejemplo.org/a35|albergue|5535000001', 'la pendiente trae enlace, categoría y teléfono');

select lives_ok($$select public.moderacion_aprobar('a3510000-0000-0000-0000-000000000001')$$,
  'el moderador aprueba la fundación');
select lives_ok($$select public.moderacion_aprobar('a3510000-0000-0000-0000-000000000002')$$,
  'el moderador aprueba al repartidor');
select throws_ok($$select public.moderacion_aprobar('a3510000-0000-0000-0000-000000000002')$$, 'P0001',
  'La solicitud no está pendiente', 'aprobar dos veces falla');
select throws_ok($$select public.moderacion_rechazar('a3510000-0000-0000-0000-000000000003', 'mal')$$, '23514',
  'Escribe un motivo de 5 a 500 caracteres', 'rechazar con motivo de menos de 5 caracteres falla');
select lives_ok($$select public.moderacion_rechazar('a3510000-0000-0000-0000-000000000003', '  No pudimos verificar el RFC  ')$$,
  'el moderador rechaza la tienda con motivo');
select is((select count(*)::int from public.moderacion_pendientes()), 0, 'ya no quedan pendientes');

reset role;
select is((select o.verificada || ':' || o.tipo from public.organizaciones o where o.nombre = 'Albergue Prueba A35'),
  'true:fundacion', 'queda una organización verificada');
select is((select p.rol || ':' || (p.organizacion_id is not null) from public.perfiles p
           where p.id = 'a3500000-0000-0000-0000-000000000004'), 'fundacion:true', 'queda el perfil de la fundación');
select is((select p.rol::text from public.perfiles p where p.id = 'a3500000-0000-0000-0000-000000000003'), 'repartidor',
  'queda el perfil del repartidor');
select is((select count(*)::int from public.acciones_moderacion
           where accion = 'aprobar_alta' and moderador = 'moderadora-a35@ejemplo.test'
             and objetivo_id in ('a3510000-0000-0000-0000-000000000001', 'a3510000-0000-0000-0000-000000000002')), 2,
  'dos filas aprobar_alta a nombre del correo del moderador');
select is((select count(*)::int from public.acciones_moderacion a join public.organizaciones o on o.id = a.objetivo_id
           where a.accion = 'verificar_organizacion' and a.moderador = 'moderadora-a35@ejemplo.test'
             and o.nombre = 'Albergue Prueba A35'), 1, 'una fila verificar_organizacion');
select is((select estado || '|' || motivo || '|' || resuelta_por from public.solicitudes_alta
           where id = 'a3510000-0000-0000-0000-000000000003'),
  'rechazada|No pudimos verificar el RFC|moderadora-a35@ejemplo.test', 'la tienda queda rechazada con motivo recortado');
select is((select count(*)::int from public.acciones_moderacion
           where accion = 'rechazar_alta' and objetivo_id = 'a3510000-0000-0000-0000-000000000003'
             and motivo = 'No pudimos verificar el RFC'), 1, 'una fila rechazar_alta con motivo');

-- Moderador: comentarios ------------------------------------------------------

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a3500000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select is((select array_agg(texto || ':' || oculto || ':' || reportes) from public.moderacion_comentarios()),
  array['Dos:true:3', 'Uno:false:1', 'Cinco:false:1'],
  'lista los no borrados con reportes abiertos, ocultos y más reportados primero');
select is((select autor_correo || ':' || autor_bloqueado || ':' || array_to_string(motivos, ',')
           from public.moderacion_comentarios() where texto = 'Dos'),
  'autor-a35@ejemplo.test:false:insulto,insulto,acoso', 'trae autor, si está bloqueado y los motivos');
select throws_ok($$select public.moderacion_comentario('a3520000-0000-0000-0000-000000000001', 'editar', 'Insulta a alguien')$$,
  '22023', 'Elige ocultar, restaurar o borrar', 'acción desconocida');
select throws_ok($$select public.moderacion_comentario('a3520000-0000-0000-0000-000000000001', 'ocultar', 'no')$$,
  '23514', 'Escribe un motivo de 5 a 500 caracteres', 'ocultar pide motivo');
select throws_ok($$select public.moderacion_comentario(gen_random_uuid(), 'ocultar', 'Insulta a alguien')$$,
  'P0002', 'El comentario no existe', 'comentario inexistente');
select throws_ok($$select public.moderacion_comentario('a3520000-0000-0000-0000-000000000004', 'ocultar', 'Insulta a alguien')$$,
  'P0001', 'El comentario ya fue borrado', 'comentario ya borrado');
select lives_ok($$select public.moderacion_comentario('a3520000-0000-0000-0000-000000000001', 'ocultar', 'Insulta a alguien')$$,
  'el moderador oculta');
select lives_ok($$select public.moderacion_comentario('a3520000-0000-0000-0000-000000000002', 'restaurar', 'No era un insulto')$$,
  'el moderador restaura');
select lives_ok($$select public.moderacion_comentario('a3520000-0000-0000-0000-000000000005', 'borrar', 'Publicidad engañosa')$$,
  'el moderador borra');
select is((select count(*)::int from public.moderacion_comentarios()), 0, 'resueltos, salen de la lista');

reset role;
select is((select oculto || ':' || (oculto_en is not null) from public.comentarios
           where id = 'a3520000-0000-0000-0000-000000000001'), 'true:true', 'ocultar marca el comentario');
select is((select oculto || ':' || (oculto_en is null) from public.comentarios
           where id = 'a3520000-0000-0000-0000-000000000002'), 'false:true', 'restaurar lo vuelve a mostrar');
select is((select array_agg(distinct estado::text) from public.reportes_comentario
           where comentario_id = 'a3520000-0000-0000-0000-000000000002'), array['descartado'],
  'restaurar descarta sus reportes');
select is((select (borrado_en is not null) || ':' || borrado_por from public.comentarios
           where id = 'a3520000-0000-0000-0000-000000000005'), 'true:a3500000-0000-0000-0000-000000000001',
  'borrar es lógico y guarda quién');
select is((select array_agg(accion order by accion) from public.acciones_moderacion
           where objetivo_tabla = 'comentarios' and moderador = 'moderadora-a35@ejemplo.test'),
  array['borrar_comentario', 'ocultar_comentario', 'restaurar_comentario'], 'cada acción sobre comentarios queda registrada');

-- Moderador: bloqueos ---------------------------------------------------------

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"a3500000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok($$select public.moderacion_bloquear('a3500000-0000-0000-0000-000000000006', 'ya')$$, '23514',
  'Escribe un motivo de 5 a 500 caracteres', 'bloquear pide motivo');
select throws_ok($$select public.moderacion_bloquear(gen_random_uuid(), 'Insultos repetidos')$$, 'P0002',
  'La cuenta no existe', 'no bloquea cuentas inexistentes');
select throws_ok($$select public.moderacion_bloquear('a3500000-0000-0000-0000-000000000001', 'Insultos repetidos')$$,
  '22023', 'No puedes bloquear a alguien del equipo', 'no bloquea a un moderador');
select lives_ok($$select public.moderacion_bloquear('a3500000-0000-0000-0000-000000000006', 'Insultos repetidos')$$,
  'el moderador bloquea al autor');
select throws_ok($$select public.moderacion_bloquear('a3500000-0000-0000-0000-000000000006', 'Insultos repetidos')$$,
  'P0001', 'La cuenta ya está bloqueada', 'no bloquea dos veces');
select is((select array_agg(correo || ':' || motivo || ':' || bloqueado_por) from public.moderacion_bloqueados()),
  array['autor-a35@ejemplo.test:Insultos repetidos:moderadora-a35@ejemplo.test'], 'la lista de bloqueos lo muestra');
select lives_ok($$select public.moderacion_desbloquear('a3500000-0000-0000-0000-000000000006')$$,
  'el moderador desbloquea');
select throws_ok($$select public.moderacion_desbloquear('a3500000-0000-0000-0000-000000000006')$$, 'P0001',
  'La cuenta no está bloqueada', 'no desbloquea dos veces');

reset role;
select is((select array_agg(accion order by creada_en, accion) from public.acciones_moderacion
           where objetivo_tabla = 'usuarios_bloqueados' and objetivo_id = 'a3500000-0000-0000-0000-000000000006'),
  array['bloquear_usuario', 'desbloquear_usuario'], 'bloquear y desbloquear quedan registrados');

select * from finish();
rollback;
