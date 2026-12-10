begin;
create extension if not exists pgtap with schema extensions;
select plan(11);
insert into public.jornadas(id,organizacion_id,titulo,inicia_en,termina_en,cupos)
values('63000000-0000-0000-0000-000000000001','f2000000-0000-0000-0000-000000000001','Contacto prueba',now()+interval '1 day',now()+interval '2 days',5);
insert into public.inscripciones_jornada(id,jornada_id,usuario_id,nombre_contacto,contacto,asistentes)
values('63000000-0000-0000-0000-000000000002','63000000-0000-0000-0000-000000000001','f1000000-0000-0000-0000-000000000004','Ana Prueba','ana@ejemplo.test',1);
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"f1000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select throws_ok($$select contacto from public.inscripciones_jornada$$,'42501',null,'No lectura de contacto sin auditoría');
select is((select contacto from public.inscripciones_de_mi_fundacion() where id='63000000-0000-0000-0000-000000000002'),'ana@ejemplo.test','Fundación ve sus inscritos por RPC auditada');
select lives_ok($$select public.inscripciones_de_mi_fundacion()$$,'Segunda consulta');
select throws_ok($$select * from privado.consultas_contacto$$,'42501',null,'Cliente no lee bitácora de consultas');
reset role;
select is((select count(*) from privado.consultas_contacto where objetivo_id='63000000-0000-0000-0000-000000000002'),2::bigint,'Registra cada consulta de fundación');
select throws_ok($$delete from privado.consultas_contacto$$,'42501','El registro de contactos solo admite agregar','No borra consultas');
select throws_ok($$truncate privado.consultas_contacto$$,'42501','El registro de contactos solo admite agregar','No trunca consultas');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"f1000000-0000-0000-0000-000000000004","role":"authenticated"}',true);
select lives_ok($$select public.consultar_inscripcion('63000000-0000-0000-0000-000000000002')$$,'Titular consulta por vía auditada');
select set_config('request.jwt.claims','{"sub":"f1000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select is(public.consultar_inscripcion('63000000-0000-0000-0000-000000000002'),null::jsonb,'UUID ajeno no da datos personales por el folio');
select is(public.consultar_inscripcion('63000000-0000-0000-0000-000000000099'),null::jsonb,'UUID inexistente tampoco da datos');
set local role anon;
select set_config('request.jwt.claims','{"role":"anon"}',true);
select throws_ok($$select public.consultar_inscripcion('63000000-0000-0000-0000-000000000002')$$,'42501',null,'anónimo no consulta una inscripción por UUID');
reset role;
select * from finish();
rollback;
