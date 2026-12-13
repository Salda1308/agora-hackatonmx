begin;
create extension if not exists pgtap with schema extensions;
select plan(44);
insert into auth.users(id,email,email_confirmed_at) values
 ('35000000-0000-0000-0000-000000000001','mod1@ejemplo.test',now()),
 ('35000000-0000-0000-0000-000000000002','mod2@ejemplo.test',now()),
 ('35000000-0000-0000-0000-000000000003','mod3@ejemplo.test',now()),
 ('35000000-0000-0000-0000-000000000004','alta@ejemplo.test',now()),
 ('35000000-0000-0000-0000-000000000005','donante5@ejemplo.test',now());
insert into privado.moderadores(usuario_id) values('35000000-0000-0000-0000-000000000001'),('35000000-0000-0000-0000-000000000002');
-- La cuenta 3 eligió donar (AGO-18); la 4 aún no elige rol y pide alta.
insert into public.perfiles(id,rol,nombre_visible) values('35000000-0000-0000-0000-000000000003','donante','Donante');
select throws_ok($$insert into privado.moderadores(usuario_id) values('35000000-0000-0000-0000-000000000003')$$,'23514','El equipo admite como máximo dos moderadores','Lista cerrada de dos');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"35000000-0000-0000-0000-000000000004","role":"authenticated","aal":"aal2"}',true);
select throws_ok($$select public.moderacion_pendientes()$$,'42501','Solo el equipo de moderación tiene acceso','AAL2 sin pertenencia no basta');
select lives_ok($$select public.solicitar_alta('fundacion','Ana Prueba','5512349012','CDMX','Fundación nueva AGO75','asilo',repeat('Ayuda para personas mayores. ',3),null,'https://ejemplo.test/fundacion')$$,'Cuenta confirmada sin perfil puede pedir alta');
reset role;
create temp table ids as select id from public.solicitudes_alta where usuario_id='35000000-0000-0000-0000-000000000004';
grant select on ids to authenticated;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"35000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal1"}',true);
select throws_ok($$select public.moderacion_pendientes()$$,'42501','Moderación requiere MFA aal2','Moderador sin MFA no lista');
select throws_ok($$select public.moderacion_aprobar((select id from ids))$$,'42501','Moderación requiere MFA aal2','No aprueba sin MFA');
select throws_ok($$select public.moderacion_contacto((select id from ids))$$,'42501','Moderación requiere MFA aal2','No consulta contacto sin MFA');
select set_config('request.jwt.claims','{"sub":"35000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}',true);
select is((select telefono from public.moderacion_pendientes() where id=(select id from ids)),null::text,'Lista sin teléfono');
select is((select correo from public.moderacion_pendientes() where id=(select id from ids)),null::text,'Lista sin correo');
select is(public.moderacion_contacto((select id from ids))->>'telefono','5512349012','Detalle autorizado muestra teléfono');
select lives_ok($$select public.moderacion_contacto((select id from ids))$$,'Segunda consulta también registrada');
reset role;
select is((select count(*) from public.acciones_moderacion where accion='consultar_contacto' and objetivo_id=(select id from ids)),2::bigint,'Una entrada por consulta');
select is((select count(*) from public.acciones_moderacion where objetivo_id=(select id from ids) and actor_id='35000000-0000-0000-0000-000000000001'),2::bigint,'Registro con UUID del actor');
select throws_ok($$update public.acciones_moderacion set motivo='alterado'$$,'42501','El registro de moderación solo admite agregar','No se edita bitácora ni como propietario');
select throws_ok($$delete from public.acciones_moderacion$$,'42501','El registro de moderación solo admite agregar','No se borra bitácora');
select throws_ok($$truncate public.acciones_moderacion$$,'42501','El registro de moderación solo admite agregar','No se trunca bitácora');
set local role authenticated;
select throws_ok($$select public.moderacion_rechazar((select id from ids),'mal')$$,'23514',null,'Rechazo exige motivo');
select lives_ok($$select public.moderacion_aprobar((select id from ids))$$,'Moderador AAL2 aprueba');
reset role;
select is((select resuelta_por_id from public.solicitudes_alta where id=(select id from ids)),'35000000-0000-0000-0000-000000000001'::uuid,'Resolución guarda actor UUID');
select is((select rol::text from public.perfiles where id='35000000-0000-0000-0000-000000000004'),'fundacion','El alta asigna fundación a la cuenta sin perfil');
select isnt((select nombre_visible from public.perfiles where id='35000000-0000-0000-0000-000000000004'),'Ana Prueba','No publica nombre de contacto');
-- La persona moderadora puede pedir alta pero no revisar la propia.
set local role authenticated;
select lives_ok($$select public.solicitar_alta('tienda','Moderador Uno','5512349013','CDMX','Tienda propia AGO75',null,null,'AAA800101AAA')$$,'Prepara alta propia');
select throws_ok($$select public.moderacion_aprobar((select id from public.mi_solicitud_alta()))$$,'42501','No puedes revisar tu propia solicitud','No autoaprobación');
select lives_ok($$select public.moderacion_bloquear('f1000000-0000-0000-0000-000000000001','Bloqueo de prueba')$$,'Bloquea fundación');
-- JWT anterior al bloqueo conserva sub y rol. La base debe negar escribir.
select set_config('request.jwt.claims','{"sub":"f1000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal1"}',true);
select throws_ok($$insert into public.publicaciones(organizacion_id,texto,consentimiento) values('f2000000-0000-0000-0000-000000000001','No publicar',true)$$,'42501',null,'Bloqueo impide publicar con JWT anterior');
select throws_ok($$select public.inscribirse_jornada('f1800000-0000-0000-0000-000000000001','Ana','ana@test.mx',1)$$,'42501','Necesitas una cuenta activa con correo confirmado','Bloqueo impide inscripción');
select throws_ok($$select public.marcar_pedido_listo((select id from public.pedidos limit 1))$$,'42501',null,'Bloqueo impide operar');
reset role;
select throws_ok($$insert into public.pagos(solicitud_id,tienda_id,monto_centavos,metodo,donante_id) values('f9200000-0000-0000-0000-000000000001','f2000000-0000-0000-0000-000000000002',1,'qr','f1000000-0000-0000-0000-000000000001')$$,'42501',null,'Base impide cobro de cuenta bloqueada');
select is((select banned_until from auth.users where id='f1000000-0000-0000-0000-000000000001'),'infinity'::timestamptz,'Auth queda inhabilitado');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"35000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}',true);
select throws_ok($$select public.moderacion_bloquear('35000000-0000-0000-0000-000000000002','No permitido')$$,'22023','No puedes bloquear a alguien del equipo','No actúa sobre otro moderador');
select lives_ok($$select public.moderacion_desbloquear('f1000000-0000-0000-0000-000000000001')$$,'Desbloquea cuenta');
reset role;
set local role authenticated;
select lives_ok($$select public.moderacion_bloquear('35000000-0000-0000-0000-000000000003','Bloquear donante')$$,'Bloquea a un donante real');
reset role;
select set_config('request.jwt.claims','{}',true);
select throws_ok($$insert into public.pagos(solicitud_id,tienda_id,monto_centavos,metodo,donante_id) values('f9200000-0000-0000-0000-000000000001','f2000000-0000-0000-0000-000000000002',1,'qr','35000000-0000-0000-0000-000000000003')$$,'42501','Necesitas una cuenta donante activa y confirmada','Backend sin JWT tampoco cobra a donante bloqueado');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"35000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}',true);
select lives_ok($$select public.moderacion_bloquear('f1000000-0000-0000-0000-000000000002','Bloquear tienda')$$,'Bloquea tienda');
select set_config('request.jwt.claims','{"sub":"f1000000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal1"}',true);
select throws_ok($$insert into public.catalogo_articulos(tienda_id,nombre,precio_centavos) values('f2000000-0000-0000-0000-000000000002','No operar',1)$$,'42501',null,'Tienda bloqueada no opera catálogo');
select throws_ok($$select public.marcar_pedido_listo('00000000-0000-0000-0000-000000000000')$$,'42501',null,'Tienda bloqueada no marca listo');
select is(privado.mi_organizacion(),null::uuid,'Bloqueada no obtiene organización operativa');
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"35000000-0000-0000-0000-000000000001","role":"authenticated","aal":"aal2"}',true);
select throws_ok($$select public.moderacion_rechazar((select id from public.mi_solicitud_alta()),'Datos sin verificar')$$,'42501','No puedes revisar tu propia solicitud','No autorrechazo');
reset role;
create temp table propia as select id from public.solicitudes_alta where usuario_id='35000000-0000-0000-0000-000000000001';
grant select on propia to authenticated;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"35000000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}',true);
select lives_ok($$select public.moderacion_rechazar((select id from propia),'No pudimos verificar el establecimiento')$$,'Otro moderador rechaza con motivo');
reset role;
select is((select resuelta_por_id from public.solicitudes_alta where id=(select id from propia)),'35000000-0000-0000-0000-000000000002'::uuid,'Rechazo guarda cuenta del actor');
select is((select motivo from public.solicitudes_alta where id=(select id from propia)),'No pudimos verificar el establecimiento','Rechazo guarda motivo');
-- Aunque tenga un perfil donante, la cuenta del equipo no paga.
insert into public.perfiles(id,rol,nombre_visible) values('35000000-0000-0000-0000-000000000001','donante','Integrante');
select throws_ok($$insert into public.pagos(solicitud_id,tienda_id,monto_centavos,metodo,donante_id) values('f9200000-0000-0000-0000-000000000001','f2000000-0000-0000-0000-000000000002',1,'qr','35000000-0000-0000-0000-000000000001')$$,'42501','Necesitas una cuenta donante activa y confirmada','Moderador no dona con su perfil base');
set local role authenticated;
select throws_ok($$select public.inscribirse_jornada('f1800000-0000-0000-0000-000000000001','Mod','mod@test.mx',1)$$,'42501','Las cuentas del equipo no se inscriben a jornadas','Moderador no se inscribe a jornadas');
reset role;
-- Una cuenta donante no se aprueba como tienda aunque exista su solicitud.
insert into public.perfiles(id,rol,nombre_visible) values('35000000-0000-0000-0000-000000000005','donante','Donante');
insert into public.solicitudes_alta(id,usuario_id,rol,nombre_contacto,telefono,ciudad,org_nombre,rfc)
 values('35a00000-0000-0000-0000-000000000001','35000000-0000-0000-0000-000000000005','tienda','Donante Cinco','5512349019','CDMX','Tienda donante AGO18','DCA800101AB1');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"35000000-0000-0000-0000-000000000002","role":"authenticated","aal":"aal2"}',true);
select throws_ok($$select public.moderacion_aprobar('35a00000-0000-0000-0000-000000000001')$$,'P0001','La cuenta ya tiene un perfil','No aprueba el alta de un donante');
reset role;
select is((select rol::text from public.perfiles where id='35000000-0000-0000-0000-000000000005'),'donante','El donante conserva su rol');
select * from finish();
rollback;
