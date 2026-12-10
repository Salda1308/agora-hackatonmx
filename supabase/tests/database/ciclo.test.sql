-- AGO-76 (bloque A): ciclo de vida de una solicitud, tabla 3.1 de modelo-datos.md.
-- Cubre los cinco momentos (cancelación y marcar listo) y la regla de la fecha límite
-- (futura y de máximo 20 días). Fixtures propias (prefijo c76); todo se revierte.
begin;
create extension if not exists pgtap with schema extensions;

select no_plan();

-- Fixtures (como postgres, sin RLS) ------------------------------------------

insert into auth.users (id, aud, role, email, email_confirmed_at) values
  ('c7600000-0000-0000-0000-0000000000f1', 'authenticated', 'authenticated', 'fundacion-c76@ejemplo.test', now()),
  ('c7600000-0000-0000-0000-0000000000a1', 'authenticated', 'authenticated', 'tienda-c76@ejemplo.test', now());

insert into public.organizaciones (id, tipo, categoria, nombre, slug, verificada) values
  ('c7610000-0000-0000-0000-000000000001', 'fundacion', 'asilo', 'Fundación C76', 'fundacion-c76', true),
  ('c7610000-0000-0000-0000-000000000002', 'tienda', null, 'Tienda C76', 'tienda-c76', true);

insert into public.perfiles (id, rol, organizacion_id) values
  ('c7600000-0000-0000-0000-0000000000f1', 'fundacion', 'c7610000-0000-0000-0000-000000000001'),
  ('c7600000-0000-0000-0000-0000000000a1', 'tienda', 'c7610000-0000-0000-0000-000000000002') on conflict(id) do update set rol=excluded.rol, organizacion_id=excluded.organizacion_id;

insert into public.catalogo_articulos (id, tienda_id, nombre, precio_centavos) values
  ('c7620000-0000-0000-0000-000000000001', 'c7610000-0000-0000-0000-000000000002', 'Despensa C76', 10000);

insert into auth.users(id,aud,role,email,email_confirmed_at)
values('c7600000-0000-0000-0000-0000000000e1','authenticated','authenticated','moderador-c76@ejemplo.test',now());
insert into privado.moderadores(usuario_id) values('c7600000-0000-0000-0000-0000000000e1');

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

-- DT-06: comprobar también la ruta directa de UPDATE, no solo la RPC.
select throws_ok($$update public.solicitudes set estado='cancelada' where id='c7630000-0000-0000-0000-000000000002'$$,
 '42501','Usa la función de cancelación para conservar la auditoría','fundación no cancela con pagos por UPDATE directo');
select throws_ok($$update public.solicitudes set estado='publicada' where id=current_setting('c76.sol')::uuid$$,
 '23514','Una solicitud cerrada o cancelada no se reabre','fundación no reabre una cancelada');

-- Solo moderación (service_role) cancela, con motivo y registro.
reset role;
select set_config('request.jwt.claims', '{}', true);
set local role service_role;
select throws_ok($$select public.cancelar_solicitud_moderacion('c7630000-0000-0000-0000-000000000002', 'c7600000-0000-0000-0000-0000000000e1', '')$$,
  '23514', 'Moderación cancela con un motivo', 'moderación necesita un motivo');
select lives_ok($$select public.cancelar_solicitud_moderacion(
    'c7630000-0000-0000-0000-000000000002', 'c7600000-0000-0000-0000-0000000000e1', 'Reporte verificado')$$,
  'moderación cancela una solicitud con pagos');
reset role;
select is((select cancelada_por from public.solicitudes where id = 'c7630000-0000-0000-0000-000000000002'),
  'moderacion', 'queda registrado que la canceló moderación');
select is((select count(*)::int from public.acciones_moderacion
    where objetivo_id = 'c7630000-0000-0000-0000-000000000002' and accion = 'cancelar_solicitud'), 1,
  'la cancelación de moderación queda en acciones_moderacion');

-- P1 y la excepción autorizada: backend con actor, y solo unidades pagadas.
select ok(has_function_privilege('service_role', 'public.cancelar_solicitud_moderacion(uuid,text,text)', 'execute'), 'backend puede cancelar');
select ok(not has_function_privilege('authenticated', 'public.cancelar_solicitud_moderacion(uuid,text,text)', 'execute'), 'cuenta ordinaria no modera cancelaciones');
select ok(not has_function_privilege('anon', 'public.cancelar_solicitud_moderacion(uuid,text,text)', 'execute'), 'visitante no modera cancelaciones');
select is((select actor_id from public.acciones_moderacion where objetivo_id='c7630000-0000-0000-0000-000000000002'),
 'c7600000-0000-0000-0000-0000000000e1'::uuid, 'P1 conserva la identidad del actor');
insert into public.pedidos(id,solicitud_id,tienda_id)
values('c7650000-0000-0000-0000-000000000002','c7630000-0000-0000-0000-000000000002','c7610000-0000-0000-0000-000000000002');
insert into public.pedido_articulos(pedido_id,solicitud_articulo_id,unidades)
values('c7650000-0000-0000-0000-000000000002','c7640000-0000-0000-0000-000000000002',3);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"c7600000-0000-0000-0000-0000000000a1","role":"authenticated"}',true);
select lives_ok($$select public.marcar_pedido_listo('c7650000-0000-0000-0000-000000000002')$$, 'tienda prepara lo pagado tras cancelación moderada');
reset role;
select is((select unidades_listas from public.solicitud_articulos where id='c7640000-0000-0000-0000-000000000002'),3,'solo quedan listas las tres unidades pagadas');
create temp table codigo_c76 as select codigo_recogida from public.pedidos where id='c7650000-0000-0000-0000-000000000002';
grant select on codigo_c76 to authenticated;
set local role authenticated;
select is((select resultado from public.confirmar_recogida('c7650000-0000-0000-0000-000000000002',(select codigo_recogida from codigo_c76))),
 'confirmada','tienda confirma la recogida por la fundación con código');
reset role;
select is((select unidades_entregadas from public.solicitud_articulos where id='c7640000-0000-0000-0000-000000000002'),3,'se entregan tres unidades sin reembolso');
select set_config('request.jwt.claims','{}',true);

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

select set_config('request.jwt.claims','{"sub":"c7600000-0000-0000-0000-0000000000f1","role":"authenticated"}',true);
select throws_ok($$update public.solicitudes set estado='publicada' where id='c7630000-0000-0000-0000-000000000002'$$,
 '23514','Una solicitud cerrada o cancelada no se reabre','DT-06: no se reabre la cancelada con pagos');

-- Una solicitud publicada y con pago parcial todavía no puede pasar a listo.
reset role;
select set_config('request.jwt.claims','{}',true);
insert into public.solicitudes(id,organizacion_id,tienda_id,titulo,estado,fecha_limite)
values('c7630000-0000-0000-0000-000000000005','c7610000-0000-0000-0000-000000000001','c7610000-0000-0000-0000-000000000002','Todavía abierta','publicada',current_date+10);
insert into public.solicitud_articulos(id,solicitud_id,articulo_id,cantidad,unidades_pagadas)
values('c7640000-0000-0000-0000-000000000005','c7630000-0000-0000-0000-000000000005','c7620000-0000-0000-0000-000000000001',10,1);
insert into public.pedidos(id,solicitud_id,tienda_id)
values('c7650000-0000-0000-0000-000000000005','c7630000-0000-0000-0000-000000000005','c7610000-0000-0000-0000-000000000002');
insert into public.pedido_articulos(pedido_id,solicitud_articulo_id,unidades)
values('c7650000-0000-0000-0000-000000000005','c7640000-0000-0000-0000-000000000005',1);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"c7600000-0000-0000-0000-0000000000a1","role":"authenticated"}',true);
select throws_ok($$select public.marcar_pedido_listo('c7650000-0000-0000-0000-000000000005')$$,
 '23514','La solicitud aún no cumple su meta ni venció su fecha','no se prepara antes de meta o vencimiento');

-- Un dato histórico sin autor de cancelación no activa la excepción moderada.
reset role;
select set_config('request.jwt.claims','{}',true);
update public.solicitudes set estado='cancelada',cancelada_por='moderacion',cerrada_en=now(),cerrada_motivo='cancelada'
where id='c7630000-0000-0000-0000-000000000005';
update public.solicitudes set cancelada_por=null where id='c7630000-0000-0000-0000-000000000005';
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"c7600000-0000-0000-0000-0000000000a1","role":"authenticated"}',true);
select throws_ok($$select public.marcar_pedido_listo('c7650000-0000-0000-0000-000000000005')$$,
 '23514','La solicitud aún no cumple su meta ni venció su fecha','cancelación sin autor no habilita listo');

reset role;
select * from finish();
rollback;
