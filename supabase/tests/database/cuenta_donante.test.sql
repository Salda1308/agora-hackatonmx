begin;
create extension if not exists pgtap with schema extensions;
select plan(39);
insert into auth.users(id,email,email_confirmed_at) values
 ('77000000-0000-0000-0000-000000000001','uno@ejemplo.test',now()),
 ('77000000-0000-0000-0000-000000000002','dos@ejemplo.test',now()),
 ('77000000-0000-0000-0000-000000000003','sin@ejemplo.test',null);
select is((select count(*) from public.perfiles where id='77000000-0000-0000-0000-000000000001'),0::bigint,'Recién confirmado nace sin perfil hasta elegir rol');
select is((select count(*) from public.perfiles where id='77000000-0000-0000-0000-000000000003'),0::bigint,'Sin confirmar no tiene perfil');
set local role anon;
select throws_ok($$select public.confirmar_rol_donante()$$,'42501',null,'Anónimo no confirma rol donante');
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"77000000-0000-0000-0000-000000000003","role":"authenticated"}',true);
select throws_ok($$select public.confirmar_rol_donante()$$,'42501','Necesitas una cuenta activa con correo confirmado','Sin confirmar no activa rol donante');
select set_config('request.jwt.claims','{"sub":"77000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select lives_ok($$select public.confirmar_rol_donante()$$,'Cuenta confirmada activa rol donante');
select throws_ok($$select public.solicitar_alta('fundacion','Ana','5512345678','Puebla','Casa Uno','albergue','Descripción larga de al menos cuarenta caracteres para probar el bloqueo.',null,'https://ejemplo.org')$$,'42501','Tu cuenta ya tiene un perfil y no puede cambiar de rol','Donante confirmado no puede cambiar a fundación');
select set_config('request.jwt.claims','{"sub":"77000000-0000-0000-0000-000000000002","role":"authenticated"}',true);
select lives_ok($$select public.confirmar_rol_donante()$$,'Segunda cuenta activa rol donante');
reset role;
select is((select rol::text from public.perfiles where id='77000000-0000-0000-0000-000000000001'),'donante','Confirmado tiene rol donante');
insert into public.jornadas(id,organizacion_id,titulo,inicia_en,termina_en,cupos)
values('77000000-0000-0000-0000-000000000010','f2000000-0000-0000-0000-000000000001','Jornada cuenta',now()+interval '1 day',now()+interval '2 days',20);
set local role anon;
select throws_ok($$select public.inscribirse_jornada('77000000-0000-0000-0000-000000000010','Ana','ana@test.mx',1)$$,'42501',null,'Anónimo no se inscribe');
select throws_ok($$select public.mis_donaciones()$$,'42501',null,'Anónimo no ve donaciones');
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"77000000-0000-0000-0000-000000000003","role":"authenticated"}',true);
select throws_ok($$select public.inscribirse_jornada('77000000-0000-0000-0000-000000000010','Ana','ana@test.mx',1)$$,'42501','Necesitas una cuenta activa con correo confirmado','No confirmado no se inscribe');
select set_config('request.jwt.claims','{"sub":"77000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select lives_ok($$select public.inscribirse_jornada('77000000-0000-0000-0000-000000000010','Ana','ana@test.mx',4)$$,'Cuenta confirmada se inscribe');
select throws_ok($$select public.inscribirse_jornada('77000000-0000-0000-0000-000000000010','Ana','otro@test.mx',1)$$,'22023','Máximo 4 asistentes por cuenta y jornada','Cambiar contacto no evita límite');
reset role;
create temp table folio as select id from public.inscripciones_jornada where usuario_id='77000000-0000-0000-0000-000000000001';
grant select on folio to authenticated;
set local role authenticated;
select is((public.consultar_inscripcion((select id from folio))->>'asistentes')::int,4,'Titular consulta inscripción');
select set_config('request.jwt.claims','{"sub":"77000000-0000-0000-0000-000000000002","role":"authenticated"}',true);
select is(public.consultar_inscripcion((select id from folio)),null::jsonb,'Otro usuario no consulta por UUID');
select throws_ok($$select donante_id from public.pagos$$,'42501',null,'Sin acceso directo a identidad del donante');
select throws_ok($$select metadata from public.pagos$$,'42501',null,'Sin metadata para organizaciones');
reset role;
select throws_ok($$insert into public.pagos(solicitud_id,tienda_id,monto_centavos,metodo) values
 ('f9200000-0000-0000-0000-000000000001','f2000000-0000-0000-0000-000000000002',1,'qr')$$,'42501','Necesitas una cuenta donante activa y confirmada','La base impide nuevos pagos sin donante');
insert into public.pagos(id,solicitud_id,tienda_id,monto_centavos,metodo,donante_id) values
 ('77000000-0000-0000-0000-000000000020','f9200000-0000-0000-0000-000000000001','f2000000-0000-0000-0000-000000000002',1,'qr','77000000-0000-0000-0000-000000000001');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"77000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select is((select count(*) from public.mis_donaciones()),1::bigint,'Titular ve su pago');
select set_config('request.jwt.claims','{"sub":"77000000-0000-0000-0000-000000000002","role":"authenticated"}',true);
select is((select count(*) from public.mis_donaciones()),0::bigint,'Otro donante no ve pagos ajenos');
reset role;
select is((select donante_id from public.pagos where id='77000000-0000-0000-0000-000000000020'),'77000000-0000-0000-0000-000000000001'::uuid,'Pago ligado a cuenta');
insert into auth.users(id,email,email_confirmed_at,raw_user_meta_data) values
 ('77000000-0000-0000-0000-000000000004','cuatro@ejemplo.test',now(),'{"nombre_visible":"  Ana   María  "}'),
 ('77000000-0000-0000-0000-000000000005','cinco@ejemplo.test',now(),'{"nombre_visible":"x@y.mx"}'),
 ('77000000-0000-0000-0000-000000000006','seis@ejemplo.test',now(),'{}'),
 ('77000000-0000-0000-0000-000000000007','siete@ejemplo.test',now(),'{"nombre_visible":"Visita ejemplo.com"}');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"77000000-0000-0000-0000-000000000004","role":"authenticated"}',true);
select lives_ok($$select public.confirmar_rol_donante()$$,'Confirma con nombre del registro');
select set_config('request.jwt.claims','{"sub":"77000000-0000-0000-0000-000000000005","role":"authenticated"}',true);
select lives_ok($$select public.confirmar_rol_donante()$$,'Confirma con nombre que parece correo');
select set_config('request.jwt.claims','{"sub":"77000000-0000-0000-0000-000000000006","role":"authenticated"}',true);
select lives_ok($$select public.confirmar_rol_donante()$$,'Confirma sin nombre');
select set_config('request.jwt.claims','{"sub":"77000000-0000-0000-0000-000000000007","role":"authenticated"}',true);
select lives_ok($$select public.confirmar_rol_donante()$$,'Confirma con nombre que parece enlace');
reset role;
select is((select nombre_visible from public.perfiles where id='77000000-0000-0000-0000-000000000004'),'Ana María','El nombre del registro se limpia y se guarda');
select is((select nombre_visible from public.perfiles where id='77000000-0000-0000-0000-000000000005'),'Donante','Un nombre con arroba se descarta');
select is((select nombre_visible from public.perfiles where id='77000000-0000-0000-0000-000000000006'),'Donante','Sin nombre queda Donante');
select is((select nombre_visible from public.perfiles where id='77000000-0000-0000-0000-000000000007'),'Donante','Un nombre con enlace se descarta');
-- Casos de rechazo de confirmar_rol_donante.
insert into auth.users(id,email,email_confirmed_at) values
 ('77000000-0000-0000-0000-000000000008','ocho@ejemplo.test',now()),
 ('77000000-0000-0000-0000-000000000009','nueve@ejemplo.test',now()),
 ('77000000-0000-0000-0000-00000000000a','diez@ejemplo.test',now());
insert into privado.moderadores(usuario_id) values('77000000-0000-0000-0000-000000000008');
insert into public.cuentas_baja(usuario_id,motivo) values('77000000-0000-0000-0000-00000000000a','Prueba de baja');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"77000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select lives_ok($$select public.confirmar_rol_donante()$$,'Confirmar dos veces no falla');
select set_config('request.jwt.claims','{"sub":"77000000-0000-0000-0000-000000000008","role":"authenticated"}',true);
select throws_ok($$select public.confirmar_rol_donante()$$,'42501','Las cuentas del equipo no operan como donante','Moderador no se vuelve donante');
select set_config('request.jwt.claims','{"sub":"f1000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select throws_ok($$select public.confirmar_rol_donante()$$,'42501','Tu cuenta ya tiene un perfil','Fundación no se vuelve donante');
select set_config('request.jwt.claims','{"sub":"f1000000-0000-0000-0000-000000000002","role":"authenticated"}',true);
select throws_ok($$select public.confirmar_rol_donante()$$,'42501','Tu cuenta ya tiene un perfil','Tienda no se vuelve donante');
select set_config('request.jwt.claims','{"sub":"77000000-0000-0000-0000-000000000009","role":"authenticated"}',true);
select lives_ok($$select public.solicitar_alta('tienda','Luis Prueba','5512349014','CDMX','Tienda cuenta AGO18',null,null,'CDA800101AB1')$$,'Cuenta sin perfil pide alta de tienda');
select throws_ok($$select public.confirmar_rol_donante()$$,'42501','Ya tienes una solicitud de alta activa','Con solicitud pendiente no se vuelve donante');
select set_config('request.jwt.claims','{"sub":"77000000-0000-0000-0000-00000000000a","role":"authenticated"}',true);
select throws_ok($$select public.confirmar_rol_donante()$$,'42501','Necesitas una cuenta activa con correo confirmado','Cuenta dada de baja no se vuelve donante');
reset role;
select is((select count(*) from public.perfiles where id='77000000-0000-0000-0000-000000000001'),1::bigint,'Confirmar dos veces deja un solo perfil');
select is((select count(*) from public.perfiles where id in ('77000000-0000-0000-0000-000000000008','77000000-0000-0000-0000-000000000009','77000000-0000-0000-0000-00000000000a')),0::bigint,'Los rechazos no crean perfil');
select is((select rol::text from public.perfiles where id='f1000000-0000-0000-0000-000000000001'),'fundacion','La fundación conserva su rol');
select * from finish();
rollback;
