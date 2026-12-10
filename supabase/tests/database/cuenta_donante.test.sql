begin;
create extension if not exists pgtap with schema extensions;
select plan(18);
insert into auth.users(id,email,email_confirmed_at) values
 ('77000000-0000-0000-0000-000000000001','uno@ejemplo.test',now()),
 ('77000000-0000-0000-0000-000000000002','dos@ejemplo.test',now()),
 ('77000000-0000-0000-0000-000000000003','sin@ejemplo.test',null);
select is((select rol::text from public.perfiles where id='77000000-0000-0000-0000-000000000001'),'donante','Confirmado tiene rol donante');
select is((select count(*) from public.perfiles where id='77000000-0000-0000-0000-000000000003'),0::bigint,'Sin confirmar no tiene perfil');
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
 ('77000000-0000-0000-0000-000000000006','seis@ejemplo.test',now(),'{}');
select is((select nombre_visible from public.perfiles where id='77000000-0000-0000-0000-000000000004'),'Ana María','El nombre del registro se limpia y se guarda');
select is((select nombre_visible from public.perfiles where id='77000000-0000-0000-0000-000000000005'),'Donante','Un nombre con arroba se descarta');
select is((select nombre_visible from public.perfiles where id='77000000-0000-0000-0000-000000000006'),'Donante','Sin nombre queda Donante');
select * from finish();
rollback;
