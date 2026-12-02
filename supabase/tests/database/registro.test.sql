begin;
create extension if not exists pgtap with schema extensions;
select no_plan();
insert into auth.users(id,email,email_confirmed_at) values
 ('22000000-0000-0000-0000-000000000001','alta1@ejemplo.test',now()),
 ('22000000-0000-0000-0000-000000000002','alta2@ejemplo.test',now()),
 ('22000000-0000-0000-0000-000000000003','alta3@ejemplo.test',now()),
 ('22000000-0000-0000-0000-000000000004','sin-confirmar@ejemplo.test',null),
 ('22000000-0000-0000-0000-000000000005','temporal@mailinator.com',now());
create function pg_temp.solicitar(
 rol text default 'fundacion',nombre text default 'Ana López',tel text default '5511112222',
 ciudad text default 'Puebla',org text default 'Albergue nuevo AGO75',categoria text default 'albergue',
 descripcion text default 'Una organización que ayuda a las personas de nuestra comunidad.',
 rfc text default null,enlace text default 'https://ejemplo.test/albergue')
returns uuid language sql as $$select public.solicitar_alta(rol,nombre,tel,ciudad,org,categoria,descripcion,rfc,enlace)$$;
set local role anon;
select throws_ok($$select public.solicitar_alta('fundacion','Ana','5511112222','Puebla')$$,'42501',null,'Anónimo no solicita');
select throws_ok($$select public.mi_solicitud_alta()$$,'42501',null,'Anónimo no consulta');
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"22000000-0000-0000-0000-000000000004","role":"authenticated"}',true);
select throws_ok($$select pg_temp.solicitar()$$,'42501','Confirma tu correo primero','Correo confirmado obligatorio');
select set_config('request.jwt.claims','{"sub":"22000000-0000-0000-0000-000000000005","role":"authenticated"}',true);
select throws_ok($$select pg_temp.solicitar()$$,'42501','Usa un correo permanente, no uno desechable','No desechables');
select set_config('request.jwt.claims','{"sub":"f1000000-0000-0000-0000-000000000004","role":"authenticated"}',true);
select throws_ok($$select pg_temp.solicitar()$$,'42501','Las cuentas demo no pueden solicitar alta','No alta demo');
select set_config('request.jwt.claims','{"sub":"22000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select throws_ok($$select pg_temp.solicitar(rol=>'repartidor')$$,'22023','Elige fundación o tienda','Rol retirado rechazado');
select throws_ok($$select pg_temp.solicitar(rol=>'moderador')$$,'22023','Elige fundación o tienda','No autoalta de moderador');
select throws_ok($$select pg_temp.solicitar(rol=>'donante')$$,'22023','Elige fundación o tienda','Donante no necesita solicitud');
select throws_ok($$select pg_temp.solicitar(nombre=>'A')$$,'23514',null,'Nombre mínimo');
select throws_ok($$select pg_temp.solicitar(nombre=>repeat('a',121))$$,'23514',null,'Nombre máximo');
select throws_ok($$select pg_temp.solicitar(nombre=>'Ana www.estafa.com')$$,'23514','El nombre no puede llevar direcciones web','Nombre sin URL');
select throws_ok($$select pg_temp.solicitar(tel=>'123')$$,'23514',null,'Teléfono inválido');
select throws_ok($$select pg_temp.solicitar(ciudad=>' ')$$,'23514','Escribe la ciudad','Ciudad requerida');
select throws_ok($$select pg_temp.solicitar(org=>' ')$$,'23514','Escribe el nombre de la organización','Organización requerida');
select throws_ok($$select pg_temp.solicitar(categoria=>'otra')$$,'23514','Elige una categoría válida','Categoría cerrada');
select throws_ok($$select pg_temp.solicitar(descripcion=>'Muy corta')$$,'23514','La descripción necesita al menos 40 caracteres','Descripción mínima');
select throws_ok($$select pg_temp.solicitar(enlace=>null)$$,'23514','Agrega un enlace verificable (sitio o red social)','Enlace requerido');
select throws_ok($$select pg_temp.solicitar(enlace=>'http://ejemplo.test')$$,'23514',null,'Solo HTTPS');
select throws_ok($$select pg_temp.solicitar(enlace=>'https://bit.ly/algo')$$,'23514','Usa el enlace completo, sin acortadores','Sin acortadores');
select throws_ok($$select pg_temp.solicitar(rol=>'tienda',categoria=>null,rfc=>null)$$,'23514','El RFC es obligatorio para tiendas','RFC de tienda requerido');
select throws_ok($$select pg_temp.solicitar(rol=>'tienda',categoria=>null,rfc=>'INVALIDO')$$,'23514','El RFC no tiene un formato válido','RFC válido');
select lives_ok($$select pg_temp.solicitar()$$,'Fundación envía alta');
select is((select estado::text from public.mi_solicitud_alta()),'pendiente','Estado pendiente visible al titular');
select throws_ok($$select pg_temp.solicitar()$$,'23505','Ya tienes una solicitud en revisión','Una pendiente por cuenta');
select throws_ok($$select * from public.solicitudes_alta$$,'42501',null,'No lectura directa de contactos');
select throws_ok($$select public.aprobar_alta((select id from public.mi_solicitud_alta()),'inventado')$$,'42501',null,'No autoaprobación por función antigua');
select set_config('request.jwt.claims','{"sub":"22000000-0000-0000-0000-000000000002","role":"authenticated"}',true);
select is((select count(*) from public.mi_solicitud_alta()),0::bigint,'Otra cuenta no ve la solicitud');
select throws_ok($$select pg_temp.solicitar(org=>'Otra organización')$$,'23505','Ese teléfono ya está registrado','Teléfono único');
select throws_ok($$select pg_temp.solicitar(tel=>'5511112223')$$,'23505','Ya existe una organización con ese nombre','Nombre único');
select lives_ok($$select pg_temp.solicitar(rol=>'tienda',tel=>'5511112224',org=>'Tienda nueva AGO75',categoria=>null,descripcion=>null,rfc=>'AAA800101AAA',enlace=>null)$$,'Tienda envía alta sin cobro automático');
reset role;
select is((select count(*) from public.tiendas_cobro where rfc='AAA800101AAA'),0::bigint,'Solicitar tienda no habilita cobro');
select is(privado.normalizar_telefono('+52 (55) 1234-5678'),'5512345678','Normaliza teléfono');
select * from finish();
rollback;
