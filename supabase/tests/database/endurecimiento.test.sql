begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

-- Fixtures propias con perfiles explícitos.
insert into auth.users(id, email, email_confirmed_at) values
  ('b7000000-0000-0000-0000-000000000001', 'fundacion-b7@ejemplo.test', now()),
  ('b7000000-0000-0000-0000-000000000002', 'donante-b7@ejemplo.test', now()),
  ('b7000000-0000-0000-0000-000000000003', 'otra-b7@ejemplo.test', now()),
  ('b7000000-0000-0000-0000-000000000004', 'sin-confirmar-b7@ejemplo.test', null);
insert into public.organizaciones(id, tipo, categoria, nombre, slug, verificada) values
  ('b7100000-0000-0000-0000-000000000001', 'fundacion', 'asilo', 'Fundación B7', 'fundacion-b7', true),
  ('b7100000-0000-0000-0000-000000000002', 'tienda', null, 'Tienda B7', 'tienda-b7', true);
insert into public.perfiles(id, rol, organizacion_id, nombre_visible) values
  ('b7000000-0000-0000-0000-000000000001', 'fundacion', 'b7100000-0000-0000-0000-000000000001', 'Fundación B7'),
  ('b7000000-0000-0000-0000-000000000002', 'donante', null, 'Donante'),
  ('b7000000-0000-0000-0000-000000000003', 'donante', null, 'Donante')
on conflict (id) do update set rol = excluded.rol, organizacion_id = excluded.organizacion_id, nombre_visible = excluded.nombre_visible;
insert into public.catalogo_articulos(id, tienda_id, nombre, precio_centavos) values
  ('b7200000-0000-0000-0000-000000000001', 'b7100000-0000-0000-0000-000000000002', 'Arroz B7', 100);
insert into public.solicitudes(id, organizacion_id, tienda_id, titulo, estado)
select ('b7300000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid,
  'b7100000-0000-0000-0000-000000000001', 'b7100000-0000-0000-0000-000000000002',
  'Solicitud B7 ' || n, 'publicada'
from generate_series(1, 6) n;
insert into public.solicitud_articulos(solicitud_id, articulo_id, cantidad)
select id, 'b7200000-0000-0000-0000-000000000001', 10
from public.solicitudes where organizacion_id = 'b7100000-0000-0000-0000-000000000001';
insert into public.pagos(solicitud_id, tienda_id, monto_centavos, metodo, estado, donante_id, pagado_en)
select ('b7300000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid,
  'b7100000-0000-0000-0000-000000000002', 100, 'qr', estado::public.pago_estado,
  'b7000000-0000-0000-0000-000000000002', case when estado = 'pagado' then now() end
from (values (2, 'creado'), (3, 'pagado'), (5, 'fallido'), (6, 'expirado')) p(n, estado);
update public.solicitud_articulos set unidades_pagadas = 1
where solicitud_id = 'b7300000-0000-0000-0000-000000000004';
insert into public.publicaciones(id, organizacion_id, texto, consentimiento)
select ('b7500000-0000-0000-0000-' || lpad(n::text, 12, '0'))::uuid,
  'b7100000-0000-0000-0000-000000000001', 'Publicación B7 ' || n, true
from generate_series(1, 12) n;

-- R1: el INSERT administrativo de arriba sigue permitido; el cliente crea borradores.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b7000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok($$insert into public.solicitudes(organizacion_id, tienda_id, titulo, estado)
  values ('b7100000-0000-0000-0000-000000000001', 'b7100000-0000-0000-0000-000000000002', 'Alta directa', 'publicada')$$,
  '42501', null, 'R1: la fundación verificada no crea una solicitud publicada');
select throws_ok($$insert into public.solicitudes(organizacion_id, tienda_id, titulo, estado)
  values ('b7100000-0000-0000-0000-000000000001', 'b7100000-0000-0000-0000-000000000002', 'Alta cerrada', 'cerrada')$$,
  '42501', null, 'R1: tampoco crea solicitudes cerradas');
select lives_ok($$insert into public.solicitudes(organizacion_id, tienda_id, titulo)
  values ('b7100000-0000-0000-0000-000000000001', 'b7100000-0000-0000-0000-000000000002', 'Borrador permitido')$$,
  'R1: puede crear un borrador con el estado por defecto');
-- AGO-76 agrega el sexto argumento de fecha límite; se verifica la RPC vigente.
select lives_ok(format($sql$select public.publicar_solicitud(
  'b7100000-0000-0000-0000-000000000002', 'Publicada por RPC B7',
  '[{"articulo_id":"b7200000-0000-0000-0000-000000000001","cantidad":2}]', null, null%s)$sql$,
  case when to_regprocedure('public.publicar_solicitud(uuid,text,jsonb,text,text,date)') is not null
    then ', current_date + 10' else '' end), 'R1: publicar_solicitud sigue publicando con sus artículos');
select is((select estado::text from public.solicitudes where titulo = 'Publicada por RPC B7'),
  'publicada', 'R1: la RPC llegó al estado publicada');

-- R3: el texto queda protegido aunque todavía no se hayan actualizado contadores.
select lives_ok($$update public.solicitudes set titulo = 'Texto antes de donar', descripcion = 'Corregida'
  where id = 'b7300000-0000-0000-0000-000000000001'$$, 'R3: edita antes de la primera donación');
select throws_ok($$update public.solicitudes set titulo = 'Cambio con pago creado'
  where id = 'b7300000-0000-0000-0000-000000000002'$$,
  '42501', null, 'R3: un pago creado impide cambiar el título');
select throws_ok($$update public.solicitudes set descripcion = 'Cambio con pago pagado'
  where id = 'b7300000-0000-0000-0000-000000000003'$$,
  '42501', null, 'R3: un pago pagado impide cambiar la descripción');
select throws_ok($$update public.solicitudes set titulo = 'Cambio con contador'
  where id = 'b7300000-0000-0000-0000-000000000004'$$,
  '42501', null, 'R3: las unidades pagadas también protegen el texto');
select lives_ok($$update public.solicitudes set titulo = titulo, descripcion = descripcion
  where id = 'b7300000-0000-0000-0000-000000000002'$$, 'R3: repetir el mismo texto no falla');
select lives_ok($$update public.solicitudes set descripcion = 'Intentos sin donación'
  where id in ('b7300000-0000-0000-0000-000000000005', 'b7300000-0000-0000-0000-000000000006')$$,
  'R3: pagos fallidos o expirados no bloquean el texto');
reset role;
set local role service_role;
select lives_ok($$update public.solicitudes set titulo = 'Corrección moderada', descripcion = 'Texto moderado'
  where id = 'b7300000-0000-0000-0000-000000000003'$$, 'R3: service_role conserva las correcciones');
select is((select titulo from public.solicitudes where id = 'b7300000-0000-0000-0000-000000000003'),
  'Corrección moderada', 'R3: la corrección moderada quedó guardada');
reset role;

-- R4: el privilegio de nombre se conserva para organizaciones aún no verificadas.
set local role authenticated;
select throws_ok($$update public.organizaciones set nombre = 'Nombre suplantado'
  where id = 'b7100000-0000-0000-0000-000000000001'$$,
  '42501', null, 'R4: los miembros no renombran una organización verificada');
select lives_ok($$update public.organizaciones set nombre = nombre, descripcion = 'Descripción actualizada'
  where id = 'b7100000-0000-0000-0000-000000000001'$$, 'R4: conserva el nombre y edita la descripción');
reset role;
set local role service_role;
select lives_ok($$update public.organizaciones set nombre = 'Fundación corregida por moderación'
  where id = 'b7100000-0000-0000-0000-000000000001'$$, 'R4: service_role puede corregir el nombre');
reset role;
update public.organizaciones set verificada = false where id = 'b7100000-0000-0000-0000-000000000001';
set local role authenticated;
select lives_ok($$update public.organizaciones set nombre = 'Fundación antes de verificar'
  where id = 'b7100000-0000-0000-0000-000000000001'$$, 'R4: una organización sin verificar aún puede renombrarse');
reset role;
update public.organizaciones set verificada = true where id = 'b7100000-0000-0000-0000-000000000001';

-- R5: un reporte por cuenta y publicación; el undécimo espera una hora.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b7000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
select lives_ok($$insert into public.reportes(publicacion_id, motivo)
  values ('b7500000-0000-0000-0000-000000000001', 'Revisar')$$, 'R5: acepta el primer reporte de la cuenta');
select throws_ok($$insert into public.reportes(publicacion_id, motivo)
  values ('b7500000-0000-0000-0000-000000000001', 'Otro motivo')$$,
  '23505', null, 'R5: rechaza otro reporte sobre la misma publicación');
select throws_ok($$insert into public.reportes(publicacion_id, motivo, usuario_id)
  values ('b7500000-0000-0000-0000-000000000002', 'Suplantar autor', 'b7000000-0000-0000-0000-000000000003')$$,
  '42501', null, 'R5: el cliente no elige la cuenta autora');
select lives_ok($$insert into public.reportes(publicacion_id, motivo)
  select id, 'Revisar lote' from public.publicaciones
  where organizacion_id = 'b7100000-0000-0000-0000-000000000001'
    and id between 'b7500000-0000-0000-0000-000000000002' and 'b7500000-0000-0000-0000-000000000010'$$,
  'R5: acepta hasta diez reportes, también en un lote');
select throws_ok($$insert into public.reportes(publicacion_id, motivo)
  values ('b7500000-0000-0000-0000-000000000011', 'Undécimo')$$,
  '22023', null, 'R5: rechaza el undécimo reporte de la hora');
select set_config('request.jwt.claims', '{"sub":"b7000000-0000-0000-0000-000000000003","role":"authenticated"}', true);
select lives_ok($$insert into public.reportes(publicacion_id, motivo)
  values ('b7500000-0000-0000-0000-000000000001', 'Otra cuenta')$$, 'R5: otra cuenta puede reportar la misma publicación');
reset role;
select is((select count(*) from public.reportes where usuario_id = 'b7000000-0000-0000-0000-000000000002'),
  10::bigint, 'R5: los reportes guardan la cuenta de la sesión');
update public.reportes set creado_en = now() - interval '61 minutes'
where usuario_id = 'b7000000-0000-0000-0000-000000000002';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b7000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
select lives_ok($$insert into public.reportes(publicacion_id, motivo)
  values ('b7500000-0000-0000-0000-000000000011', 'Nueva ventana')$$, 'R5: vuelve a reportar pasada la hora');
select throws_ok($$insert into public.reportes(publicacion_id, motivo)
  values ('b7500000-0000-0000-0000-000000000001', 'Repetido tras una hora')$$,
  '23505', null, 'R5: la unicidad por publicación no vence con la hora');
reset role;
set local role anon;
select throws_ok($$insert into public.reportes(publicacion_id, motivo)
  values ('b7500000-0000-0000-0000-000000000012', 'Sin sesión')$$,
  '42501', null, 'R5: anon sigue sin poder reportar');
reset role;

-- R7b: INSERT directo, metadata de registro y UPDATE usan la misma regla.
select throws_ok($$insert into public.perfiles(id, rol, nombre_visible)
  values ('b7000000-0000-0000-0000-000000000004', 'donante', 'Soy Ágora')$$,
  '23514', null, 'R7b: rechaza nombres de equipo al crear el perfil');
select lives_ok($$insert into public.perfiles(id, rol, nombre_visible)
  values ('b7000000-0000-0000-0000-000000000004', 'donante', 'Integrante')$$,
  'R7b: Integrante, usado por aprobar_alta, sigue permitido');
insert into auth.users(id, email_confirmed_at, raw_user_meta_data)
  values ('b7000000-0000-0000-0000-000000000005', now(), '{"nombre_visible":"Ana María"}');
select lives_ok(format($sql$do $$begin
  update auth.users set raw_user_meta_data = jsonb_build_object('nombre_visible', %L) where id = 'b7000000-0000-0000-0000-000000000005';
  perform set_config('request.jwt.claims', '{"sub":"b7000000-0000-0000-0000-000000000005","role":"authenticated"}', true);
  perform public.confirmar_rol_donante();
  if (select nombre_visible from public.perfiles where id = 'b7000000-0000-0000-0000-000000000005') is distinct from 'Donante' then
    raise exception 'El nombre de equipo no se reemplazó';
  end if;
  delete from public.perfiles where id = 'b7000000-0000-0000-0000-000000000005';
end$$;$sql$, nombre),
  'R7b: el registro cambia a Donante ' || nombre)
from (values ('Soy AGORA'), ('Ágora oficial'), ('ÉQUIPO local'), ('Moderador'),
  ('Moderación'), ('Sopórte'), ('ADMIN'), (U&'A\0301gora')) nombres(nombre);
update auth.users set raw_user_meta_data = '{"nombre_visible":"Ana María"}' where id = 'b7000000-0000-0000-0000-000000000005';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b7000000-0000-0000-0000-000000000005","role":"authenticated"}', true);
select lives_ok($$select public.confirmar_rol_donante()$$,
  'R7b: el registro con nombre personal sigue funcionando');
reset role;
select is((select nombre_visible from public.perfiles where id = 'b7000000-0000-0000-0000-000000000005'),
  'Ana María', 'R7b: el registro conserva el nombre personal');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b7000000-0000-0000-0000-000000000002","role":"authenticated"}', true);
select throws_ok(format($sql$update public.perfiles set nombre_visible = %L
  where id = 'b7000000-0000-0000-0000-000000000002'$sql$, nombre),
  '23514', null, 'R7b: al editar rechaza ' || nombre)
from (values ('ágora'), ('AGORA'), ('Equipo'), ('MODERADOR'), ('moderación'), ('soporte'), ('Admin local')) nombres(nombre);
select lives_ok($$update public.perfiles set nombre_visible = 'Ana López'
  where id = 'b7000000-0000-0000-0000-000000000002'$$, 'R7b: permite editar un nombre personal');
select lives_ok($$update public.perfiles set nombre_visible = null
  where id = 'b7000000-0000-0000-0000-000000000002'$$, 'R7b: permite quitar el nombre para la baja');
reset role;

-- R9: se valida el host completo, sin afectar las rutas de imágenes existentes.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"b7000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok(format($sql$insert into public.publicacion_medios(publicacion_id, tipo, url)
  values ('b7500000-0000-0000-0000-000000000012', 'video', %L)$sql$, url),
  '23514', null, 'R9: rechaza video ' || url)
from (values ('http://youtube.com/watch?v=123'), ('https://ejemplo.test/video'),
  ('https://youtube.com.ejemplo.test/video'), ('https://youtube.com@ejemplo.test/video'),
  ('javascript:alert(1)'), (E'https://youtube.com/\\@ejemplo.test/video')) urls(url);
select lives_ok(format($sql$insert into public.publicacion_medios(publicacion_id, tipo, url)
  values ('b7500000-0000-0000-0000-000000000012', 'video', %L)$sql$, url),
  'R9: acepta video ' || url)
from (values ('https://www.youtube.com/watch?v=123'), ('https://youtube.com/watch?v=123'),
  ('https://youtu.be/123'), ('https://vimeo.com/123456'), ('https://www.vimeo.com/123456')) urls(url);
select lives_ok($$insert into public.publicacion_medios(publicacion_id, tipo, url)
  values ('b7500000-0000-0000-0000-000000000012', 'imagen', 'b7100000-0000-0000-0000-000000000001/imagen.jpg')$$,
  'R9: las imágenes conservan su ruta de Storage');
select throws_ok(format($sql$update public.organizaciones set logo_url = %L
  where id = 'b7100000-0000-0000-0000-000000000001'$sql$, url),
  '23514', null, 'R9: rechaza logo ' || url)
from (values ('http://ejemplo.test/logo.png'), ('javascript:alert(1)'), ('//ejemplo.test/logo.png')) urls(url);
select lives_ok($$update public.organizaciones set logo_url = 'https://ejemplo.test/logo.png'
  where id = 'b7100000-0000-0000-0000-000000000001'$$, 'R9: permite un logo HTTPS');
select lives_ok($$update public.organizaciones set logo_url = null
  where id = 'b7100000-0000-0000-0000-000000000001'$$, 'R9: permite quitar el logo');
reset role;
select is((select count(*) from pg_constraint
  where conname in ('publicacion_medios_video_https', 'organizaciones_logo_https') and not convalidated),
  2::bigint, 'R9: las dos restricciones son NOT VALID para conservar filas viejas');

-- B7: cada función pierde anon y conserva authenticated, incluidos los dos triggers.
select ok(has_function_privilege(rol, funcion, 'EXECUTE') = permitido,
  'B7: ' || rol || case when permitido then ' conserva ' else ' no ejecuta ' end || funcion)
from (values
  ('privado.mi_rol()'), ('privado.mi_organizacion()'), ('privado.org_publica(uuid)'),
  ('privado.org_verificada(uuid)'), ('privado.jornada_publica(uuid)'), ('privado.jornada_de_mi_org(uuid)'),
  ('privado.pedido_visible_para_mi(uuid)'), ('privado.publicacion_de_mi_org(uuid)'),
  ('privado.publicacion_visible(uuid)'), ('privado.solicitud_de_mi_org(uuid)'),
  ('privado.solicitud_en_borrador_de_mi_org(uuid)'), ('privado.solicitud_publica(uuid)'),
  ('privado.copiar_precio_catalogo()'), ('privado.validar_cupo_jornada()')) funciones(funcion)
cross join (values ('anon', false), ('authenticated', true)) roles(rol, permitido);
set local role anon;
select throws_ok($$select privado.org_publica('b7100000-0000-0000-0000-000000000001')$$,
  '42501', null, 'B7: anon no consulta un auxiliar directamente');
reset role;
set local role authenticated;
select is(privado.org_publica('b7100000-0000-0000-0000-000000000001'), true,
  'B7: authenticated aún consulta los auxiliares de RLS');
reset role;

select * from finish();
rollback;
