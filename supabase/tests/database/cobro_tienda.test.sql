-- AGO-39: estado de cobro propio, aislamiento y datos mínimos según AGO-64.
-- Correr con: npx supabase test db. Todo se revierte.
begin;
create extension if not exists pgtap with schema extensions;

select plan(27);

insert into auth.users (id, aud, role, email, email_confirmed_at) values
  ('c0390000-0000-0000-0000-000000000001', 'authenticated', 'authenticated', 'tienda-uno-ago39@ejemplo.test', now()),
  ('c0390000-0000-0000-0000-000000000002', 'authenticated', 'authenticated', 'tienda-dos-ago39@ejemplo.test', now()),
  ('c0390000-0000-0000-0000-000000000003', 'authenticated', 'authenticated', 'tienda-tres-ago39@ejemplo.test', now()),
  ('c0390000-0000-0000-0000-000000000004', 'authenticated', 'authenticated', 'fundacion-ago39@ejemplo.test', now()),
  ('c0390000-0000-0000-0000-000000000005', 'authenticated', 'authenticated', 'donante-ago39@ejemplo.test', now());

insert into public.organizaciones (id, tipo, categoria, nombre, slug, verificada) values
  ('c0391000-0000-0000-0000-000000000001', 'tienda', null, 'Tienda uno AGO39', 'tienda-uno-ago39', true),
  ('c0391000-0000-0000-0000-000000000002', 'tienda', null, 'Tienda dos AGO39', 'tienda-dos-ago39', true),
  ('c0391000-0000-0000-0000-000000000003', 'tienda', null, 'Tienda tres AGO39', 'tienda-tres-ago39', true),
  ('c0391000-0000-0000-0000-000000000004', 'fundacion', 'asilo', 'Fundación AGO39', 'fundacion-ago39', true);

insert into public.perfiles (id, rol, organizacion_id) values
  ('c0390000-0000-0000-0000-000000000001', 'tienda', 'c0391000-0000-0000-0000-000000000001'),
  ('c0390000-0000-0000-0000-000000000002', 'tienda', 'c0391000-0000-0000-0000-000000000002'),
  ('c0390000-0000-0000-0000-000000000003', 'tienda', 'c0391000-0000-0000-0000-000000000003'),
  ('c0390000-0000-0000-0000-000000000004', 'fundacion', 'c0391000-0000-0000-0000-000000000004'),
  ('c0390000-0000-0000-0000-000000000005', 'donante', null)
on conflict (id) do update set rol = excluded.rol, organizacion_id = excluded.organizacion_id;

insert into public.tiendas_cobro
  (organizacion_id, titular_nombre, rfc, clabe_ultimos4, credencial_ref, actualizado_en) values
  ('c0391000-0000-0000-0000-000000000001', 'Tienda uno SA de CV', 'TUN010101AB1', '0123', 'PEY_AGO39_UNO', '2026-12-01 12:00:00+00'),
  ('c0391000-0000-0000-0000-000000000003', 'Tienda tres SA de CV', 'TTR010101AB1', '9876', 'PEY_AGO39_TRES', '2026-12-02 12:00:00+00');

select is(pg_get_function_result('public.mi_cobro()'::regprocedure),
  'TABLE(configurada boolean, estado text, titular_nombre text, clabe_ultimos4 text, actualizado_en timestamp with time zone)',
  'la firma expone solo los cinco campos acordados, sin rfc ni credencial_ref');
select ok((select prosecdef and provolatile = 's' and proconfig @> array['search_path=""']
  from pg_proc where oid = 'public.mi_cobro()'::regprocedure),
  'la función es security definer, stable y tiene search_path vacío');
select ok(has_function_privilege('authenticated', 'public.mi_cobro()', 'execute'),
  'authenticated puede ejecutar la función');
select ok(not has_function_privilege('anon', 'public.mi_cobro()', 'execute'),
  'anon no puede ejecutar la función, tampoco por un permiso público');
select ok(not has_table_privilege('anon', 'public.tiendas_cobro', 'select,insert,update,delete,truncate,references,trigger')
  and not has_any_column_privilege('anon', 'public.tiendas_cobro', 'select,insert,update,references'),
  'tiendas_cobro sigue sin privilegios de tabla ni columna para anon');
select ok(not has_table_privilege('authenticated', 'public.tiendas_cobro', 'select,insert,update,delete,truncate,references,trigger')
  and not has_any_column_privilege('authenticated', 'public.tiendas_cobro', 'select,insert,update,references'),
  'tiendas_cobro sigue sin privilegios de tabla ni columna para authenticated');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"c0390000-0000-0000-0000-000000000001","role":"authenticated"}', true);

select is((select count(*)::int from public.mi_cobro()), 1, 'la tienda con cuenta recibe exactamente una fila');
select is((select configurada from public.mi_cobro()), true, 'la tienda tiene cuenta registrada');
select is((select estado from public.mi_cobro()), 'registrada', 'una cuenta activa está registrada');
select is((select titular_nombre from public.mi_cobro()), 'Tienda uno SA de CV', 'la tienda ve su titular');
select is((select clabe_ultimos4 from public.mi_cobro()), '0123', 'la tienda ve sus cuatro dígitos, incluido el cero inicial');
select is((select actualizado_en from public.mi_cobro()), '2026-12-01 12:00:00+00'::timestamptz,
  'la tienda ve la fecha de actualización de su cuenta');
select throws_ok($$select * from public.tiendas_cobro$$, '42501', null,
  'la tienda no puede leer directamente los datos sensibles');

select set_config('request.jwt.claims',
  '{"sub":"c0390000-0000-0000-0000-000000000002","role":"authenticated"}', true);
select is((select count(*)::int from public.mi_cobro()), 1, 'la tienda sin cuenta recibe exactamente una fila');
select is((select configurada from public.mi_cobro()), false, 'la tienda sin fila no tiene cuenta configurada');
select is((select estado from public.mi_cobro()), 'sin_cuenta', 'la tienda sin fila ve sin_cuenta');
select ok((select titular_nombre is null and clabe_ultimos4 is null and actualizado_en is null from public.mi_cobro()),
  'la tienda sin cuenta recibe datos nulos y no ve la cuenta de otra tienda');

select set_config('request.jwt.claims',
  '{"sub":"c0390000-0000-0000-0000-000000000003","role":"authenticated"}', true);
select is((select clabe_ultimos4 from public.mi_cobro()), '9876', 'otra tienda con cuenta solo ve sus propios cuatro dígitos');

reset role;
update public.organizaciones set suspendida = true where id = 'c0391000-0000-0000-0000-000000000003';
set local role authenticated;
select is((select count(*)::int from public.mi_cobro()), 1, 'la tienda suspendida recibe exactamente una fila');
select is((select configurada from public.mi_cobro()), true, 'la cuenta de una tienda suspendida sigue configurada');
select is((select estado from public.mi_cobro()), 'inhabilitada', 'la tienda suspendida ve inhabilitada');
select is((select clabe_ultimos4 from public.mi_cobro()), '9876', 'la suspensión conserva los datos de cobro propios');

select set_config('request.jwt.claims',
  '{"sub":"c0390000-0000-0000-0000-000000000004","role":"authenticated"}', true);
select throws_ok($$select * from public.mi_cobro()$$, '42501',
  'Solo una tienda puede consultar su cuenta de cobro', 'una fundación no consulta cuentas de cobro');
select set_config('request.jwt.claims',
  '{"sub":"c0390000-0000-0000-0000-000000000005","role":"authenticated"}', true);
select throws_ok($$select * from public.mi_cobro()$$, '42501',
  'Solo una tienda puede consultar su cuenta de cobro', 'un donante no consulta cuentas de cobro');

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
select throws_ok($$select * from public.mi_cobro()$$, '42501', null, 'anon no consulta cuentas de cobro');

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"c0390000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select public.dar_de_baja_mi_cuenta('ELIMINAR');
select throws_ok($$select * from public.mi_cobro()$$, '42501',
  'Solo una tienda puede consultar su cuenta de cobro', 'una cuenta dada de baja no consulta con un JWT aún válido');
reset role;
select ok((select o.suspendida and c.clabe_ultimos4 = '0123'
  from public.organizaciones o join public.tiendas_cobro c on c.organizacion_id = o.id
  where o.id = 'c0391000-0000-0000-0000-000000000001'),
  'la baja de la última cuenta suspende la tienda y conserva su fila de cobro');

select * from finish();
rollback;
