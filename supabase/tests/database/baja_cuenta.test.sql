begin;
create extension if not exists pgtap with schema extensions;

select plan(21);

insert into auth.users (id, email, email_confirmed_at) values
  ('88000000-0000-0000-0000-000000000001', 'baja-donante@ejemplo.test', now()),
  ('88000000-0000-0000-0000-000000000002', 'baja-mod@ejemplo.test', now()),
  ('88000000-0000-0000-0000-000000000003', 'baja-fund-cerrada@ejemplo.test', now()),
  ('88000000-0000-0000-0000-000000000004', 'sin-confirmar-baja@ejemplo.test', null),
  ('88000000-0000-0000-0000-000000000005', 'fund-con-pendientes@ejemplo.test', now());

insert into privado.moderadores (usuario_id) values
  ('88000000-0000-0000-0000-000000000002');

insert into public.organizaciones (id, tipo, categoria, nombre, slug, verificada) values
  ('88100000-0000-0000-0000-000000000001', 'fundacion', 'asilo', 'Fundación sin pendientes AGO75', 'fund-sin-pend-ago75', true);

insert into public.perfiles (id, rol, organizacion_id, nombre_visible) values
  ('88000000-0000-0000-0000-000000000003', 'fundacion', '88100000-0000-0000-0000-000000000001', 'Fundación Cerrada'),
  ('88000000-0000-0000-0000-000000000005', 'fundacion', 'f2000000-0000-0000-0000-000000000001', 'Fundación con pendientes')
on conflict (id) do update set rol = excluded.rol, organizacion_id = excluded.organizacion_id, nombre_visible = excluded.nombre_visible;

update public.perfiles set nombre_visible = 'Persona Donante'
where id = '88000000-0000-0000-0000-000000000001';

insert into public.publicaciones (id, organizacion_id, texto, consentimiento) values
  ('88200000-0000-0000-0000-000000000001', 'f2000000-0000-0000-0000-000000000001', 'Publicación para probar baja', true);

insert into public.comentarios (id, tipo, objetivo_id, usuario_id, texto) values
  ('88300000-0000-0000-0000-000000000001', 'publicacion', '88200000-0000-0000-0000-000000000001', '88000000-0000-0000-0000-000000000001', 'Comentario previo a baja');

insert into public.pagos (id, solicitud_id, tienda_id, monto_centavos, metodo, estado, pagado_en, donante_id) values
  ('88400000-0000-0000-0000-000000000001', 'f9200000-0000-0000-0000-000000000001', 'f2000000-0000-0000-0000-000000000002', 100, 'qr', 'pagado', now(), '88000000-0000-0000-0000-000000000001');

insert into public.solicitudes_alta
  (id, usuario_id, rol, nombre_contacto, telefono, ciudad, org_nombre, org_categoria, org_descripcion, enlace)
values
  ('88500000-0000-0000-0000-000000000001', '88000000-0000-0000-0000-000000000001', 'fundacion',
   'Nombre privado', '5512345678', 'Ciudad de México', 'Fundación de prueba', 'asilo',
   'Descripción suficiente para una solicitud de prueba de baja propia.', 'https://ejemplo.test');

insert into public.inscripciones_jornada
  (id, jornada_id, nombre_contacto, contacto, asistentes, estado, usuario_id)
values
  ('88600000-0000-0000-0000-000000000001', 'f1800000-0000-0000-0000-000000000001',
   'Nombre privado', 'persona@ejemplo.test', 1, 'confirmada', '88000000-0000-0000-0000-000000000001');

set local role anon;
select throws_ok($$select public.dar_de_baja_mi_cuenta('ELIMINAR', null)$$, '42501', null, 'Anónimo no da de baja cuenta');
select throws_ok($$select * from public.cuentas_baja$$, '42501', null, 'Anónimo no lee cuentas_baja');
reset role;

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"88000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok($$select * from public.cuentas_baja$$, '42501', null, 'Autenticado no lee cuentas_baja directo');
select throws_ok($$select public.dar_de_baja_mi_cuenta('no', null)$$, '22023', 'Escribe ELIMINAR para confirmar la baja', 'Exige confirmación exacta');
select lives_ok($$select public.dar_de_baja_mi_cuenta('ELIMINAR', 'Ya no usaré la cuenta')$$, 'Donante da de baja su cuenta');
select throws_ok($$select public.inscribirse_jornada('f1800000-0000-0000-0000-000000000001', 'Ana', 'ana@test.mx', 1)$$, '42501', 'Necesitas una cuenta activa con correo confirmado', 'JWT previo deja de operar');
reset role;

select is((select banned_until from auth.users where id = '88000000-0000-0000-0000-000000000001'), 'infinity'::timestamptz, 'Cuenta dada de baja queda inhabilitada en Auth');
select is((select nombre_visible from public.perfiles where id = '88000000-0000-0000-0000-000000000001'), null::text, 'Nombre visible eliminado en baja');
select is((select count(*) from public.comentarios_de('publicacion', '88200000-0000-0000-0000-000000000001')), 0::bigint, 'Comentarios de cuenta dada de baja ya no aparecen');
select is((select count(*) from public.pagos where id = '88400000-0000-0000-0000-000000000001'), 1::bigint, 'Pagos históricos se conservan sin borrarse');
select is((select estado::text from public.solicitudes_alta where id = '88500000-0000-0000-0000-000000000001'), 'rechazada', 'Solicitud pendiente se cierra');
select is((select nombre_contacto from public.solicitudes_alta where id = '88500000-0000-0000-0000-000000000001'), 'Cuenta dada de baja', 'Contacto de alta queda desvinculado');
select is((select estado::text from public.inscripciones_jornada where id = '88600000-0000-0000-0000-000000000001'), 'rechazada', 'Inscripción futura libera el cupo');
select is((select contacto from public.inscripciones_jornada where id = '88600000-0000-0000-0000-000000000001'), 'No disponible', 'Contacto de jornada queda desvinculado');

set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"88000000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}', true);
select throws_ok($$select public.dar_de_baja_mi_cuenta('ELIMINAR', null)$$, '42501', 'Las cuentas del equipo de moderación las gestiona administración', 'Moderador no se autoelimina');
select throws_ok($$select public.moderacion_desbloquear('88000000-0000-0000-0000-000000000001')$$, '42501', 'Una cuenta dada de baja no se reactiva desde moderación', 'Moderación no reactiva cuenta dada de baja');
select set_config('request.jwt.claims', '{"sub":"f1000000-0000-0000-0000-000000000001","role":"authenticated"}', true);
select throws_ok($$select public.dar_de_baja_mi_cuenta('ELIMINAR', null)$$, '42501', 'Las cuentas de demostración no se dan de baja desde la app', 'Demo no se da de baja');
select set_config('request.jwt.claims', '{"sub":"88000000-0000-0000-0000-000000000005","role":"authenticated"}', true);
select throws_ok($$select public.dar_de_baja_mi_cuenta('ELIMINAR', null)$$, 'P0001', 'Tu fundación tiene solicitudes, pedidos o jornadas abiertas. Ciérralas o escribe al canal ARCO antes de dar de baja tu cuenta.', 'Fundación con solicitudes o pedidos abiertos no puede darse de baja');
select set_config('request.jwt.claims', '{"sub":"88000000-0000-0000-0000-000000000003","role":"authenticated"}', true);
select lives_ok($$select public.dar_de_baja_mi_cuenta('ELIMINAR', null)$$, 'Fundación sin operaciones abiertas sí puede darse de baja');
reset role;

select is((select suspendida from public.organizaciones where id = '88100000-0000-0000-0000-000000000001'), true, 'Organización sin cuentas activas queda suspendida');
select is((select motivo from public.cuentas_baja where usuario_id = '88000000-0000-0000-0000-000000000003'), 'Baja solicitada por la persona', 'Baja registra motivo por defecto y fecha');

select * from finish();
rollback;
