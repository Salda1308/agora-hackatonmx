-- AGO-47 A. Fixtures propias; no cambia datos fuera de esta transacción.
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

insert into auth.users(id, email, email_confirmed_at) values
  ('47000000-0000-0000-0000-000000000001', 'conciliacion@ejemplo.test', now());
insert into public.perfiles(id, rol, nombre_visible) values
  ('47000000-0000-0000-0000-000000000001', 'donante', 'Donante')
on conflict (id) do update set rol = excluded.rol;
insert into public.organizaciones(id, tipo, categoria, nombre, slug, verificada) values
  ('47100000-0000-0000-0000-000000000001', 'fundacion', 'asilo', 'Conciliación', 'conciliacion-fundacion', true),
  ('47100000-0000-0000-0000-000000000002', 'tienda', null, 'Conciliación tienda', 'conciliacion-tienda', true),
  ('47100000-0000-0000-0000-000000000003', 'tienda', null, 'Otra tienda', 'conciliacion-otra', true);
insert into public.catalogo_articulos(id, tienda_id, nombre, precio_centavos) values
  ('47200000-0000-0000-0000-000000000001', '47100000-0000-0000-0000-000000000002', 'Unidad', 100);
insert into public.solicitudes(id, organizacion_id, tienda_id, titulo, estado) values
  ('47300000-0000-0000-0000-000000000001', '47100000-0000-0000-0000-000000000001', '47100000-0000-0000-0000-000000000002', 'Conciliación', 'publicada'),
  ('47300000-0000-0000-0000-000000000002', '47100000-0000-0000-0000-000000000001', '47100000-0000-0000-0000-000000000002', 'Otra solicitud', 'publicada');
insert into public.solicitud_articulos(id, solicitud_id, articulo_id, cantidad) values
  ('47400000-0000-0000-0000-000000000001', '47300000-0000-0000-0000-000000000001', '47200000-0000-0000-0000-000000000001', 100),
  ('47400000-0000-0000-0000-000000000002', '47300000-0000-0000-0000-000000000002', '47200000-0000-0000-0000-000000000001', 100);
insert into public.pagos(id, solicitud_id, tienda_id, monto_centavos, metodo, donante_id, creado_en) values
  ('47500000-0000-0000-0000-000000000001', '47300000-0000-0000-0000-000000000001', '47100000-0000-0000-0000-000000000002', 100, 'push', '47000000-0000-0000-0000-000000000001', now() - interval '1 hour'),
  ('47500000-0000-0000-0000-000000000002', '47300000-0000-0000-0000-000000000001', '47100000-0000-0000-0000-000000000002', 100, 'qr', '47000000-0000-0000-0000-000000000001', now() - interval '5 minutes'),
  ('47500000-0000-0000-0000-000000000003', '47300000-0000-0000-0000-000000000001', '47100000-0000-0000-0000-000000000002', 100, 'link', '47000000-0000-0000-0000-000000000001', now() - interval '1 hour');
insert into public.pago_articulos(pago_id, solicitud_articulo_id, unidades)
select id, '47400000-0000-0000-0000-000000000001', 1 from public.pagos
where id in ('47500000-0000-0000-0000-000000000001', '47500000-0000-0000-0000-000000000002', '47500000-0000-0000-0000-000000000003');
update public.solicitud_articulos set unidades_pagadas = 1 where id = '47400000-0000-0000-0000-000000000001';
update public.pagos set estado = 'pagado', pagado_en = now(), pey_transaccion_id = 'TX_CONCILIADO'
where id = '47500000-0000-0000-0000-000000000003';

set local role service_role;
select is((select tipo from privado.pagos_sin_conciliar() where pago_id = '47500000-0000-0000-0000-000000000001'), 'creado_antiguo', 'Creado hace una hora aparece con umbral por omisión');
select is((select count(*)::int from privado.pagos_sin_conciliar() where pago_id = '47500000-0000-0000-0000-000000000002'), 0, 'Creado reciente no aparece');
select is((select count(*)::int from privado.pagos_sin_conciliar() where pago_id = '47500000-0000-0000-0000-000000000003'), 0, 'Pagado con transacción, detalle y pedido conciliados no aparece');
select is((select count(*)::int from privado.pagos_sin_conciliar(120) where pago_id = '47500000-0000-0000-0000-000000000001'), 0, 'El umbral es configurable');
select is((select tipo from privado.pagos_sin_conciliar(1) where pago_id = '47500000-0000-0000-0000-000000000002'), 'creado_antiguo', 'Umbral menor incluye el pago de cinco minutos');
select throws_ok($$select * from privado.pagos_sin_conciliar(0)$$, '22023', null, 'Umbral cero inválido');
select throws_ok($$select * from privado.pagos_sin_conciliar(-1)$$, '22023', null, 'Umbral negativo inválido');
select throws_ok($$select * from privado.pagos_sin_conciliar(null)$$, '22023', null, 'Umbral nulo inválido');

update public.pagos set creado_en = now() - interval '15 minutes' where id = '47500000-0000-0000-0000-000000000001';
select is((select count(*)::int from privado.pagos_sin_conciliar() where pago_id = '47500000-0000-0000-0000-000000000001'), 0, 'Exactamente quince minutos no es más de quince');
update public.pagos set creado_en = now() - interval '1 hour' where id = '47500000-0000-0000-0000-000000000001';

-- Dos pedidos anómalos: sin vínculo y con pago todavía creado.
insert into public.pedidos(id, solicitud_id, tienda_id, pago_id) values
  ('47600000-0000-0000-0000-000000000001', '47300000-0000-0000-0000-000000000001', '47100000-0000-0000-0000-000000000002', null),
  ('47600000-0000-0000-0000-000000000002', '47300000-0000-0000-0000-000000000001', '47100000-0000-0000-0000-000000000002', '47500000-0000-0000-0000-000000000002');
select is((select count(*)::int from privado.pagos_sin_conciliar() where tipo = 'pedido_sin_pago_pagado' and pedido_id in ('47600000-0000-0000-0000-000000000001', '47600000-0000-0000-0000-000000000002')), 2, 'Pedido sin pago y pedido con pago creado aparecen');
select ok(exists(select 1 from privado.pagos_sin_conciliar() where tipo = 'pedido_sin_detalle' and pedido_id = '47600000-0000-0000-0000-000000000001'), 'Pedido sin detalle aparece');
update public.pedidos set tienda_id = '47100000-0000-0000-0000-000000000003' where id = '47600000-0000-0000-0000-000000000001';
select ok(exists(select 1 from privado.pagos_sin_conciliar() where tipo = 'pedido_datos_inconsistentes' and pedido_id = '47600000-0000-0000-0000-000000000001'), 'Tienda del pedido distinta de la solicitud aparece');

update public.pedido_articulos set unidades = 2 where pedido_id in (select id from public.pedidos where pago_id = '47500000-0000-0000-0000-000000000003');
select ok(exists(select 1 from privado.pagos_sin_conciliar() where tipo = 'pedido_detalle_inconsistente' and pago_id = '47500000-0000-0000-0000-000000000003'), 'Pedido con unidades distintas del pago aparece');
update public.pedido_articulos set unidades = 1 where pedido_id in (select id from public.pedidos where pago_id = '47500000-0000-0000-0000-000000000003');
delete from public.pedidos where pago_id = '47500000-0000-0000-0000-000000000003';
select ok(exists(select 1 from privado.pagos_sin_conciliar() where tipo = 'pago_pagado_sin_pedido' and pago_id = '47500000-0000-0000-0000-000000000003'), 'Pago pagado sin pedido aparece aunque haya otros pedidos de la solicitud');
update public.pagos set pey_transaccion_id = null where id = '47500000-0000-0000-0000-000000000003';
select ok(exists(select 1 from privado.pagos_sin_conciliar() where tipo = 'pago_pagado_sin_transaccion' and pago_id = '47500000-0000-0000-0000-000000000003'), 'Pagado sin transacción de Pey aparece');

delete from public.pago_articulos where pago_id = '47500000-0000-0000-0000-000000000001';
select ok(exists(select 1 from privado.pagos_sin_conciliar() where tipo = 'pago_sin_detalle' and pago_id = '47500000-0000-0000-0000-000000000001'), 'Pago sin detalle aparece');
insert into public.pago_articulos values ('47500000-0000-0000-0000-000000000001', '47400000-0000-0000-0000-000000000001', 1);
update public.pagos set monto_centavos = 200 where id = '47500000-0000-0000-0000-000000000001';
select ok(exists(select 1 from privado.pagos_sin_conciliar() where tipo = 'pago_detalle_inconsistente' and pago_id = '47500000-0000-0000-0000-000000000001'), 'Importe distinto del detalle aparece');
update public.pagos set monto_centavos = 100 where id = '47500000-0000-0000-0000-000000000001';
update public.pago_articulos set solicitud_articulo_id = '47400000-0000-0000-0000-000000000002' where pago_id = '47500000-0000-0000-0000-000000000001';
select ok(exists(select 1 from privado.pagos_sin_conciliar() where tipo = 'pago_detalle_inconsistente' and pago_id = '47500000-0000-0000-0000-000000000001'), 'Artículo de otra solicitud aparece aunque el total coincida');
update public.pagos set tienda_id = '47100000-0000-0000-0000-000000000003' where id = '47500000-0000-0000-0000-000000000001';
select ok(exists(select 1 from privado.pagos_sin_conciliar() where tipo = 'pago_tienda_inconsistente' and pago_id = '47500000-0000-0000-0000-000000000001'), 'Tienda del pago distinta de la solicitud aparece');

update public.pagos set metadata = '{"phoneNumber":"5512345678","bankAccountId":"BANCO_PRIVADO","anomalias":[{"motivo":"excede_cantidad","transactionId":"TX_TARDIO","montoCentavos":100},{"motivo":"excede_cantidad"},{"motivo":"5512345678"}]}'::jsonb where id = '47500000-0000-0000-0000-000000000001';
select results_eq($$select motivo from privado.pagos_sin_conciliar() where tipo = 'anomalia_webhook' and pago_id = '47500000-0000-0000-0000-000000000001' order by motivo$$, $$values ('excede_cantidad'::text), ('otro'::text)$$, 'Pago confirmado en Pey pero excedido y motivos desconocidos se listan sin duplicar');
select ok(not exists(select 1 from privado.pagos_sin_conciliar() r where to_jsonb(r)::text ~ 'phoneNumber|5512345678|bankAccountId|BANCO_PRIVADO'), 'La salida no incluye teléfono, datos bancarios ni metadata libre');
update public.pagos set metadata = '{"anomalias": {"motivo":"excede_cantidad"}}' where id = '47500000-0000-0000-0000-000000000001';
select lives_ok($$select * from privado.pagos_sin_conciliar()$$, 'Metadata con formato inesperado no rompe la consulta');

reset role;
select ok(has_function_privilege('service_role', 'privado.pagos_sin_conciliar(integer)', 'execute'), 'Service_role puede ejecutar');
select ok(not has_function_privilege('anon', 'privado.pagos_sin_conciliar(integer)', 'execute'), 'Anon sin privilegio de ejecución');
select ok(not has_function_privilege('authenticated', 'privado.pagos_sin_conciliar(integer)', 'execute'), 'Authenticated sin privilegio de ejecución');
set local role anon;
select throws_ok($$select * from privado.pagos_sin_conciliar()$$, '42501', null, 'Anon recibe 42501');
set local role authenticated;
select throws_ok($$select * from privado.pagos_sin_conciliar(1)$$, '42501', null, 'Authenticated recibe 42501 también con parámetro');
reset role;
select * from finish();
rollback;
