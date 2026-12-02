begin;
create extension if not exists pgtap with schema extensions;
select no_plan();
insert into auth.users(id,email,email_confirmed_at) values
 ('20000000-0000-0000-0000-000000000001','limite1@test.mx',now()),
 ('20000000-0000-0000-0000-000000000002','limite2@test.mx',now());
insert into public.jornadas(id,organizacion_id,titulo,inicia_en,termina_en,cupos) values
 ('20000000-0000-0000-0000-000000000010','f2000000-0000-0000-0000-000000000001','Futura',now()+interval '1 day',now()+interval '2 days',20),
 ('20000000-0000-0000-0000-000000000011','f2000000-0000-0000-0000-000000000001','Pasada',now()-interval '2 days',now()-interval '1 day',20);
set local role anon;
select throws_ok($$select public.inscribirse_jornada('20000000-0000-0000-0000-000000000010','Ana','uno@test.mx',1)$$,'42501',null,'Anónimo sin inscripción');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"20000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select throws_ok($$select public.inscribirse_jornada('20000000-0000-0000-0000-000000000010','Ana','uno@test.mx',5)$$,'22023','Máximo 4 asistentes por inscripción','Máximo cuatro');
select lives_ok($$select public.inscribirse_jornada('20000000-0000-0000-0000-000000000010','Ana','Uno@Test.mx',4)$$,'Cuatro aceptados');
select throws_ok($$select public.inscribirse_jornada('20000000-0000-0000-0000-000000000010','Ana','otro@test.mx',1)$$,'22023','Máximo 4 asistentes por cuenta y jornada','Cambiar contacto no evita límite por cuenta');
select set_config('request.jwt.claims','{"sub":"20000000-0000-0000-0000-000000000002","role":"authenticated"}',true);
select throws_ok($$select public.inscribirse_jornada('20000000-0000-0000-0000-000000000010','Dos',' uno@TEST.mx ',1)$$,'22023','Este contacto ya inscribió el máximo de asistentes','Contacto normalizado tampoco evita límite');
select lives_ok($$select public.inscribirse_jornada('20000000-0000-0000-0000-000000000010','Dos','dos@test.mx',2)$$,'Otra cuenta y contacto sí');
select throws_ok($$select public.inscribirse_jornada('20000000-0000-0000-0000-000000000011','Dos','dos@test.mx',1)$$,'22023','La jornada ya empezó','No inscripción tardía');
select throws_ok($$insert into public.inscripciones_jornada(jornada_id,nombre_contacto,contacto,asistentes) values('20000000-0000-0000-0000-000000000010','Dos','dos@test.mx',1)$$,'42501',null,'No inserción directa');
select throws_ok($$select * from privado.limites_cobro$$,'42501',null,'Conteo de cobro privado');
select is(pg_get_function_identity_arguments('public.inscribirse_jornada'::regproc),'p_jornada uuid, p_nombre_contacto text, p_contacto text, p_asistentes integer','No se elige cuenta ni empresa en argumentos');
reset role;
select * from finish();
rollback;
