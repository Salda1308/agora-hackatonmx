-- AGO-76 (bloque A): ciclo de vida de una solicitud, tabla 3.1 de modelo-datos.md.
-- Cubre los cinco momentos (cancelación y marcar listo) y la regla de la fecha límite
-- (futura y de máximo 20 días). Fixtures propias (prefijo c76); todo se revierte.
begin;
create extension if not exists pgtap with schema extensions;

select plan(18);

-- Fixtures (como postgres, sin RLS) ------------------------------------------

insert into auth.users (id, aud, role, email) values
  ('c7600000-0000-0000-0000-0000000000f1', 'authenticated', 'authenticated', 'fundacion-c76@ejemplo.test'),
  ('c7600000-0000-0000-0000-0000000000a1', 'authenticated', 'authenticated', 'tienda-c76@ejemplo.test');

insert into public.organizaciones (id, tipo, categoria, nombre, slug, verificada) values
  ('c7610000-0000-0000-0000-000000000001', 'fundacion', 'asilo', 'Fundación C76', 'fundacion-c76', true),
  ('c7610000-0000-0000-0000-000000000002', 'tienda', null, 'Tienda C76', 'tienda-c76', true);

insert into public.perfiles (id, rol, organizacion_id) values
  ('c7600000-0000-0000-0000-0000000000f1', 'fundacion', 'c7610000-0000-0000-0000-000000000001'),
  ('c7600000-0000-0000-0000-0000000000a1', 'tienda', 'c7610000-0000-0000-0000-000000000002');

insert into public.catalogo_articulos (id, tienda_id, nombre, precio_centavos) values
  ('c7620000-0000-0000-0000-000000000001', 'c7610000-0000-0000-0000-000000000002', 'Despensa C76', 10000);

-- Momento 1: fecha límite al publicar -----------------------------------------
-- La publica la fundación con su RPC; una fecha de más de 20 días no se acepta.

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"c7600000-0000-0000-0000-0000000000f1","role":"authenticated"}', true);

select throws_ok(
  format($$select public.publicar_solicitud('c7610000-0000-0000-0000-000000000002', 'Tardía',
    '[{"articulo_id":"c7620000-0000-0000-0000-000000000001","cantidad":5}]', null, null, %L)$$,
    (current_date + 21)),
  '23514', 'La fecha límite no puede pasar de 20 días', 'una fecha límite de más de 20 días no se acepta');

select throws_ok(
  format($$select public.publicar_solicitud('c7610000-0000-0000-0000-000000000002', 'Pasada',
    '[{"articulo_id":"c7620000-0000-0000-0000-000000000001","cantidad":5}]', null, null, %L)$$,
    (current_date)),
  '23514', 'La fecha límite debe ser futura', 'una fecha límite de hoy no se acepta');

select throws_ok(
  $$select public.publicar_solicitud('c7610000-0000-0000-0000-000000000002', 'Sin fecha',
    '[{"articulo_id":"c7620000-0000-0000-0000-000000000001","cantidad":5}]')$$,
  '23514', 'La solicitud necesita una fecha límite', 'no se publica sin fecha límite');

-- Publicación válida (justo en el tope de 20 días).
select lives_ok(
  format($$select set_config('c76.sol', public.publicar_solicitud(
    'c7610000-0000-0000-0000-000000000002', 'Despensa C76',
    '[{"articulo_id":"c7620000-0000-0000-0000-000000000001","cantidad":5}]', null, null, %L)::text, true)$$,
    (current_date + 20)),
  'una fundación publica con fecha límite válida (20 días)');

select is((select estado::text from public.solicitudes where id = current_setting('c76.sol')::uuid),
  'publicada', 'la solicitud queda publicada');

-- Momento 2: publicada sin pagos → la fundación cancela ------------------------

select lives_ok($$select public.cancelar_solicitud(current_setting('c76.sol')::uuid, 'Ya no hace falta')$$,
  'la fundación cancela una solicitud sin pagos');
select is((select estado::text from public.solicitudes where id = current_setting('c76.sol')::uuid),
  'cancelada', 'la solicitud queda cancelada');
select is((select cancelada_por from public.solicitudes where id = current_setting('c76.sol')::uuid),
  'fundacion', 'queda registrado que la canceló la fundación');

-- Momento 3: publicada con un pago → la fundación NO cancela -------------------

reset role;
insert into public.solicitudes (id, organizacion_id, tienda_id, titulo, estado, fecha_limite) values
  ('c7630000-0000-0000-0000-000000000002', 'c7610000-0000-0000-0000-000000000001',
   'c7610000-0000-0000-0000-000000000002', 'Con pago', 'publicada', current_date + 10);
insert into public.solicitud_articulos (id, solicitud_id, articulo_id, cantidad, unidades_pagadas) values
  ('c7640000-0000-0000-0000-000000000002', 'c7630000-0000-0000-0000-000000000002',
   'c7620000-0000-0000-0000-000000000001', 10, 3);

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"c7600000-0000-0000-0000-0000000000f1","role":"authenticated"}', true);
select throws_ok($$select public.cancelar_solicitud('c7630000-0000-0000-0000-000000000002', 'Intento')$$,
  '42501', 'La solicitud ya recibió pagos: solo moderación puede cancelarla',
  'con pagos la fundación no cancela');

-- Solo moderación (service_role) cancela, con motivo y registro.
reset role;
select throws_ok($$select public.cancelar_solicitud_moderacion('c7630000-0000-0000-0000-000000000002', 'equipo', '')$$,
  '23514', 'Moderación cancela con un motivo', 'moderación necesita un motivo');
select lives_ok($$select public.cancelar_solicitud_moderacion(
    'c7630000-0000-0000-0000-000000000002', 'equipo', 'Reporte verificado')$$,
  'moderación cancela una solicitud con pagos');
select is((select cancelada_por from public.solicitudes where id = 'c7630000-0000-0000-0000-000000000002'),
  'moderacion', 'queda registrado que la canceló moderación');
select is((select count(*)::int from public.acciones_moderacion
    where objetivo_id = 'c7630000-0000-0000-0000-000000000002' and accion = 'cancelar_solicitud'), 1,
  'la cancelación de moderación queda en acciones_moderacion');

-- Momento 4: meta cumplida → la solicitud se cierra sola -----------------------
-- unidades_pagadas lo escribe el backend; al quedar pagada la última unidad, cierra.

insert into public.solicitudes (id, organizacion_id, tienda_id, titulo, estado, fecha_limite) values
  ('c7630000-0000-0000-0000-000000000003', 'c7610000-0000-0000-0000-000000000001',
   'c7610000-0000-0000-0000-000000000002', 'Meta', 'publicada', current_date + 10);
insert into public.solicitud_articulos (id, solicitud_id, articulo_id, cantidad, unidades_pagadas) values
  ('c7640000-0000-0000-0000-000000000003', 'c7630000-0000-0000-0000-000000000003',
   'c7620000-0000-0000-0000-000000000001', 4, 0);
update public.solicitud_articulos set unidades_pagadas = 4
  where id = 'c7640000-0000-0000-0000-000000000003';
select is((select estado::text from public.solicitudes where id = 'c7630000-0000-0000-0000-000000000003'),
  'cerrada', 'al cumplir la meta la solicitud se cierra sola');
select is((select cerrada_motivo from public.solicitudes where id = 'c7630000-0000-0000-0000-000000000003'),
  'meta', 'el cierre queda con motivo meta');

-- Momento 5: fecha vencida sin meta → se cierra sola y la tienda prepara lo pagado --

insert into public.solicitudes (id, organizacion_id, tienda_id, titulo, estado, fecha_limite) values
  ('c7630000-0000-0000-0000-000000000004', 'c7610000-0000-0000-0000-000000000001',
   'c7610000-0000-0000-0000-000000000002', 'Vencida', 'publicada', current_date - 1);
insert into public.solicitud_articulos (id, solicitud_id, articulo_id, cantidad, unidades_pagadas) values
  ('c7640000-0000-0000-0000-000000000004', 'c7630000-0000-0000-0000-000000000004',
   'c7620000-0000-0000-0000-000000000001', 10, 2);
select is((select public.cerrar_solicitudes_vencidas()), 1,
  'cerrar_solicitudes_vencidas cierra una publicada ya vencida');
select is((select cerrada_motivo from public.solicitudes where id = 'c7630000-0000-0000-0000-000000000004'),
  'vencimiento', 'el cierre por vencimiento queda con su motivo');

-- Marcar "listo": solo con la solicitud cerrada --------------------------------
-- El pedido de la solicitud vencida se puede marcar listo; el de una publicada no.

insert into public.pedidos (id, solicitud_id, tienda_id) values
  ('c7650000-0000-0000-0000-000000000004', 'c7630000-0000-0000-0000-000000000004', 'c7610000-0000-0000-0000-000000000002');
insert into public.pedido_articulos (pedido_id, solicitud_articulo_id, unidades) values
  ('c7650000-0000-0000-0000-000000000004', 'c7640000-0000-0000-0000-000000000004', 2);

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"c7600000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);
select lives_ok($$select public.marcar_pedido_listo('c7650000-0000-0000-0000-000000000004')$$,
  'la tienda marca listo el pedido de una solicitud cerrada');

reset role;
select * from finish();
rollback;
