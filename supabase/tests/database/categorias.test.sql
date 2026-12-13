-- AGO-76: las pantallas reciben unidades solicitadas completas, no solo las pagadas.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);
select ok(not has_function_privilege('anon','public.feed_publico(integer,timestamptz)','execute'), 'feed conserva el cierre anónimo de P1');
select ok(not has_function_privilege('anon','public.pedidos_de_mi_tienda()','execute'), 'pedidos conserva el cierre anónimo de P1');
set local role authenticated;
select set_config('request.jwt.claims','{"sub":"f1000000-0000-0000-0000-000000000004","role":"authenticated"}',true);
select ok((select extra->'articulos' @> '[{"nombre":"Paquete de pañales para adulto","cantidad":6},{"nombre":"Arroz 1 kg","cantidad":20}]'::jsonb
 from public.feed_publico() where id='f8200000-0000-0000-0000-000000000001'), 'Inicio recibe 6 pañales y 20 arroces de la despensa');
select is((select count(*) from public.pedidos_de_mi_tienda()),0::bigint,'donante no recibe pedidos ajenos');
select set_config('request.jwt.claims','{"sub":"f1000000-0000-0000-0000-000000000002","role":"authenticated"}',true);
select is((select jsonb_array_length(solicitud_articulos) from public.pedidos_de_mi_tienda()
 where solicitud_titulo='Despensa de noviembre para la Casa de la Abuela' limit 1),3,'tienda recibe las tres líneas de la solicitud');
select is((select jsonb_array_length(articulos) from public.pedidos_de_mi_tienda()
 where solicitud_titulo='Despensa de noviembre para la Casa de la Abuela' limit 1),1,'el pedido pagado sigue incluyendo solo su propia línea');
select ok((select solicitud_articulos @> '[{"nombre":"Paquete de pañales para adulto","cantidad":6},{"nombre":"Arroz 1 kg","cantidad":20}]'::jsonb
 from public.pedidos_de_mi_tienda() where solicitud_titulo='Despensa de noviembre para la Casa de la Abuela' limit 1),'tienda clasifica con las mismas cantidades que Inicio, sin cambiar las unidades a preparar');
select set_config('request.jwt.claims','{"sub":"f1000000-0000-0000-0000-000000000001","role":"authenticated"}',true);
select is((select count(*) from public.pedidos_de_mi_tienda()),0::bigint,'fundación no recibe el panel de tienda');
reset role;
select * from finish();
rollback;
