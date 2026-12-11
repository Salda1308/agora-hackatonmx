-- AGO-85 (P2.1): datos de demostración para el jurado. NO es migración.
-- Sustituye la versión T27 de este archivo: ya no borra nada (AGO-25 D10, nada se borra,
-- se inhabilita) y deja todo con precio de prueba de $0.01 por unidad.
--
-- Qué deja:
--   * 4 fundaciones de ejemplo activas (la demo se llama "Casa de la Abuela") y 2 tiendas.
--   * 14 artículos de catálogo a $0.01: 11 en Despensa del Barrio (tienda demo) y 3 en
--     Abarrotes La Esquina.
--   * 6 solicitudes publicadas, todas surtidas por Despensa del Barrio (la tienda con cuenta
--     demo, que puede preparar y entregar), de 8 a 15 unidades, sin pagos inventados.
--     Fecha límite: el día de hoy (UTC) más 20, el máximo que permite la regla. El cron
--     las cierra a las 00:00 UTC del día siguiente a esa fecha, o sea a las 18:00 de
--     Ciudad de México del día D.
--   * 3 publicaciones y 3 jornadas futuras con cupos.
-- Lo de ejemplo que ya no forma parte de la demo se inhabilita (cancelada, retirada,
-- inactivo), nunca se borra. No toca pagos, pedidos, perfiles, Auth ni tiendas_cobro.
-- Cada cambio queda en acciones_moderacion con el motivo de abajo.
--
-- Idempotente: una segunda corrida no crea ni registra nada. Las solicitudes, publicaciones
-- y jornadas que ya existan no se modifican (conservan contadores, inscripciones y texto).
--
-- Orden en un clon limpio: `npx supabase db reset` (aplica seed.sql), luego
-- `node supabase/datos-ejemplo/subir-imagenes.mjs` y al final este archivo con psql.
-- Si una imagen no está en el bucket, el script la omite y avisa con NOTICE.
-- Registro: el autor queda como 'script datos-ejemplo' (o `set agora.moderador = '<nombre>'`)
-- y la cuenta moderadora es la única que exista o la de `set agora.moderador_id = '<uuid>'`.
begin;

set local lock_timeout = '5s';

do $$
begin
  if not exists (select 1 from public.organizaciones
                 where id = 'f2000000-0000-0000-0000-000000000001' and tipo = 'fundacion')
     or not exists (select 1 from public.organizaciones
                    where id = 'f2000000-0000-0000-0000-000000000002' and tipo = 'tienda'
                      and verificada and not suspendida) then
    raise exception 'Faltan la fundación demo o la tienda demo activa: corre primero seed.sql';
  end if;
end $$;

create temporary table ago85_acciones (accion text, tabla text, objetivo uuid) on commit drop;

-- 1. Organizaciones --------------------------------------------------------------------
create temporary table ago85_orgs (
  id uuid primary key, tipo public.organizacion_tipo, categoria public.fundacion_categoria,
  nombre text, slug text, descripcion text, direccion_publica text, latitud float8, longitud float8
) on commit drop;
insert into ago85_orgs values
  ('f2000000-0000-0000-0000-000000000001', 'fundacion', 'asilo', 'Casa de la Abuela', 'casa-de-la-abuela',
   'Acompañamos a 28 personas mayores con comida caliente, cuidados diarios y muchas tardes de plática. Organización de ejemplo para la demostración.',
   'Col. Toriello Guerra, Tlalpan, Ciudad de México', 19.2955, -99.1712),
  ('f5000000-0000-0000-0000-000000000001', 'fundacion', 'albergue', 'Albergue Camino a Casa', 'albergue-camino-a-casa',
   'Damos techo, cena y regaderas a personas en situación de calle mientras encuentran trabajo y un lugar propio. Organización de ejemplo para la demostración.',
   'Col. Guerrero, Cuauhtémoc, Ciudad de México', 19.4419, -99.1450),
  ('f5000000-0000-0000-0000-000000000003', 'fundacion', 'asilo', 'Hogar Los Girasoles', 'hogar-los-girasoles',
   'Casa de retiro para 15 adultas mayores. Por su seguridad no publicamos la dirección. Organización de ejemplo para la demostración.',
   null, null, null),
  ('e2700000-0000-0000-0000-000000000001', 'fundacion', 'albergue', 'Casa Hogar Semillas', 'casa-hogar-semillas',
   'Hogar temporal para niñas y niños mientras se resuelve su situación familiar. Escuela, juego y tareas todos los días. Organización de ejemplo para la demostración.',
   'Col. Santa María la Ribera, Ciudad de México', 19.4502, -99.1590),
  ('f5000000-0000-0000-0000-000000000002', 'tienda', null, 'Abarrotes La Esquina', 'abarrotes-la-esquina',
   'Abarrotes, artículos de limpieza y agua purificada. Tienda de ejemplo para la demostración.',
   null, null, null);

-- Lo que cambia de verdad (para registrar solo eso).
insert into ago85_acciones
select case when o.id is null then 'crear_demo'
            when o.suspendida then 'reactivar_demo'
            else 'actualizar_demo' end,
       'organizaciones', v.id
from ago85_orgs v
left join public.organizaciones o on o.id = v.id
where o.id is null or o.suspendida or not o.verificada or not o.es_ejemplo
   or o.nombre is distinct from v.nombre or o.descripcion is distinct from v.descripcion;

insert into public.organizaciones
  (id, tipo, categoria, nombre, slug, descripcion, direccion_publica, latitud, longitud,
   verificada, verificada_en, suspendida, es_ejemplo)
select id, tipo, categoria, nombre, slug, descripcion, direccion_publica, latitud, longitud,
       true, now(), false, true
from ago85_orgs
on conflict (id) do update set
  nombre = excluded.nombre, slug = excluded.slug, descripcion = excluded.descripcion,
  direccion_publica = excluded.direccion_publica, latitud = excluded.latitud, longitud = excluded.longitud,
  verificada = true, verificada_en = coalesce(public.organizaciones.verificada_en, now()),
  suspendida = false, es_ejemplo = true
where public.organizaciones.suspendida or not public.organizaciones.verificada
   or not public.organizaciones.es_ejemplo
   or public.organizaciones.nombre is distinct from excluded.nombre
   or public.organizaciones.descripcion is distinct from excluded.descripcion;

-- 2. Catálogo: todo a $0.01 -------------------------------------------------------------
create temporary table ago85_catalogo (id uuid primary key, tienda uuid, nombre text, unidad text) on commit drop;
insert into ago85_catalogo values
  ('a0850001-0000-0000-0000-000000000001', 'f2000000-0000-0000-0000-000000000002', 'Arroz 1 kg', 'bolsa'),
  ('a0850001-0000-0000-0000-000000000002', 'f2000000-0000-0000-0000-000000000002', 'Frijol negro 1 kg', 'bolsa'),
  ('a0850001-0000-0000-0000-000000000003', 'f2000000-0000-0000-0000-000000000002', 'Leche entera 1 L', 'pieza'),
  ('a0850001-0000-0000-0000-000000000004', 'f2000000-0000-0000-0000-000000000002', 'Avena en hojuelas 1 kg', 'bolsa'),
  ('a0850001-0000-0000-0000-000000000005', 'f2000000-0000-0000-0000-000000000002', 'Jabón de tocador', 'pieza'),
  ('a0850001-0000-0000-0000-000000000006', 'f2000000-0000-0000-0000-000000000002', 'Shampoo 750 ml', 'pieza'),
  ('a0850001-0000-0000-0000-000000000007', 'f2000000-0000-0000-0000-000000000002', 'Cobija de polar', 'pieza'),
  ('a0850001-0000-0000-0000-000000000008', 'f2000000-0000-0000-0000-000000000002', 'Calcetines térmicos (par)', 'par'),
  ('a0850001-0000-0000-0000-000000000009', 'f2000000-0000-0000-0000-000000000002', 'Cuaderno profesional de 100 hojas', 'pieza'),
  ('a0850001-0000-0000-0000-000000000010', 'f2000000-0000-0000-0000-000000000002', 'Caja de colores', 'paquete'),
  ('a0850001-0000-0000-0000-000000000011', 'f2000000-0000-0000-0000-000000000002', 'Garrafón de agua 20 L', 'pieza'),
  ('a0850001-0000-0000-0000-000000000012', 'f5000000-0000-0000-0000-000000000002', 'Garrafón de agua 20 L', 'pieza'),
  ('a0850001-0000-0000-0000-000000000013', 'f5000000-0000-0000-0000-000000000002', 'Papel higiénico 4 rollos', 'paquete'),
  ('a0850001-0000-0000-0000-000000000014', 'f5000000-0000-0000-0000-000000000002', 'Detergente en polvo 1 kg', 'bolsa');

insert into ago85_acciones
select 'crear_demo', 'catalogo_articulos', v.id
from ago85_catalogo v
where not exists (select 1 from public.catalogo_articulos c where c.id = v.id);

insert into ago85_acciones
select 'reactivar_demo', 'catalogo_articulos', c.id
from public.catalogo_articulos c join ago85_catalogo v on v.id = c.id
where not c.activo;

insert into public.catalogo_articulos (id, tienda_id, nombre, descripcion, unidad, precio_centavos, activo, es_ejemplo)
select id, tienda, nombre, 'Precio de prueba de $0.01 para la demostración.', unidad, 1, true, true
from ago85_catalogo
on conflict (id) do update set activo = true
where not public.catalogo_articulos.activo;

-- Catálogo de ejemplo anterior: se inhabilita (no se borra).
insert into ago85_acciones
select 'inhabilitar_demo', 'catalogo_articulos', c.id
from public.catalogo_articulos c
where c.es_ejemplo and c.activo and c.id not in (select id from ago85_catalogo);

update public.catalogo_articulos set activo = false
where es_ejemplo and activo and id not in (select id from ago85_catalogo);

-- 3. Solicitudes -----------------------------------------------------------------------
create temporary table ago85_solicitudes (
  id uuid primary key, org uuid, titulo text, descripcion text, imagen text
) on commit drop;
insert into ago85_solicitudes values
  ('a0850002-0000-0000-0000-000000000001', 'f5000000-0000-0000-0000-000000000001',
   'Cobijas para las noches de frío',
   'En diciembre las madrugadas bajan a 5 grados y muchas camas del albergue solo tienen una sábana. Cada cobija es una noche tranquila para alguien que empieza de nuevo. Solicitud de ejemplo: cada unidad cuesta $0.01 para probar el pago real.',
   'f5000000-0000-0000-0000-000000000001/e2780000-0000-0000-0000-000000000005.jpg'),
  ('a0850002-0000-0000-0000-000000000002', 'e2700000-0000-0000-0000-000000000001',
   'Útiles para cerrar el semestre',
   'Las niñas y los niños de la casa ya casi tienen todo. Faltan unos cuadernos y colores para que nadie haga la tarea en hojas sueltas. Solicitud de ejemplo: cada unidad cuesta $0.01 para probar el pago real.',
   'e2700000-0000-0000-0000-000000000001/e2780000-0000-0000-0000-000000000006.jpg'),
  ('a0850002-0000-0000-0000-000000000003', 'f5000000-0000-0000-0000-000000000003',
   'Jabón y shampoo para las abuelas',
   'Las residentes se bañan con ayuda todos los días y los artículos de higiene se acaban rápido. Un jabón y un shampoo les dan comodidad y dignidad. Solicitud de ejemplo: cada unidad cuesta $0.01 para probar el pago real.',
   'f5000000-0000-0000-0000-000000000003/e2780000-0000-0000-0000-000000000002.jpg'),
  ('a0850002-0000-0000-0000-000000000004', 'f2000000-0000-0000-0000-000000000001',
   'Despensa de la semana',
   'Preparamos tres comidas al día para 28 abuelos. Con arroz, frijol y leche la cocina llega tranquila al fin de semana. Solicitud de ejemplo: cada unidad cuesta $0.01 para probar el pago real.',
   'f2000000-0000-0000-0000-000000000001/e2780000-0000-0000-0000-000000000003.jpg'),
  ('a0850002-0000-0000-0000-000000000005', 'f5000000-0000-0000-0000-000000000001',
   'Agua purificada para el albergue',
   'Cada noche llegan más de 30 personas y el agua se termina antes del desayuno. Con garrafones de 20 litros podemos cocinar y ofrecer agua limpia toda la semana. Solicitud de ejemplo: cada unidad cuesta $0.01 para probar el pago real.',
   'f5000000-0000-0000-0000-000000000001/e2780000-0000-0000-0000-000000000001.jpg'),
  ('a0850002-0000-0000-0000-000000000006', 'e2700000-0000-0000-0000-000000000001',
   'Desayunos antes de la escuela',
   'Un plato de avena con leche hace la diferencia en la escuela. Buscamos cubrir los desayunos de las próximas semanas. Solicitud de ejemplo: cada unidad cuesta $0.01 para probar el pago real.',
   'e2700000-0000-0000-0000-000000000001/e2780000-0000-0000-0000-000000000009.jpg');

create temporary table ago85_lineas (id uuid primary key, solicitud uuid, articulo uuid, cantidad int) on commit drop;
insert into ago85_lineas values
  ('a0850003-0000-0000-0000-000000000011', 'a0850002-0000-0000-0000-000000000001', 'a0850001-0000-0000-0000-000000000007', 6),
  ('a0850003-0000-0000-0000-000000000012', 'a0850002-0000-0000-0000-000000000001', 'a0850001-0000-0000-0000-000000000008', 4),
  ('a0850003-0000-0000-0000-000000000021', 'a0850002-0000-0000-0000-000000000002', 'a0850001-0000-0000-0000-000000000009', 8),
  ('a0850003-0000-0000-0000-000000000022', 'a0850002-0000-0000-0000-000000000002', 'a0850001-0000-0000-0000-000000000010', 4),
  ('a0850003-0000-0000-0000-000000000031', 'a0850002-0000-0000-0000-000000000003', 'a0850001-0000-0000-0000-000000000005', 6),
  ('a0850003-0000-0000-0000-000000000032', 'a0850002-0000-0000-0000-000000000003', 'a0850001-0000-0000-0000-000000000006', 3),
  ('a0850003-0000-0000-0000-000000000041', 'a0850002-0000-0000-0000-000000000004', 'a0850001-0000-0000-0000-000000000001', 5),
  ('a0850003-0000-0000-0000-000000000042', 'a0850002-0000-0000-0000-000000000004', 'a0850001-0000-0000-0000-000000000002', 4),
  ('a0850003-0000-0000-0000-000000000043', 'a0850002-0000-0000-0000-000000000004', 'a0850001-0000-0000-0000-000000000003', 6),
  ('a0850003-0000-0000-0000-000000000051', 'a0850002-0000-0000-0000-000000000005', 'a0850001-0000-0000-0000-000000000011', 8),
  ('a0850003-0000-0000-0000-000000000061', 'a0850002-0000-0000-0000-000000000006', 'a0850001-0000-0000-0000-000000000004', 6),
  ('a0850003-0000-0000-0000-000000000062', 'a0850002-0000-0000-0000-000000000006', 'a0850001-0000-0000-0000-000000000003', 4);

-- Solo las que aún no existen: se crean como borrador y se publican con la regla normal
-- (tienda verificada, catálogo vigente, fecha límite futura de hasta 20 días).
create temporary table ago85_nuevas on commit drop as
select v.* from ago85_solicitudes v
where not exists (select 1 from public.solicitudes s where s.id = v.id);

insert into public.solicitudes (id, organizacion_id, tienda_id, titulo, descripcion, estado, fecha_limite, es_ejemplo)
select id, org, 'f2000000-0000-0000-0000-000000000002', titulo, descripcion, 'borrador', current_date + 20, true
from ago85_nuevas;

insert into public.solicitud_articulos (id, solicitud_id, articulo_id, cantidad)
select l.id, l.solicitud, l.articulo, l.cantidad
from ago85_lineas l where l.solicitud in (select id from ago85_nuevas);

-- La imagen solo si el objeto ya está en el bucket (el disparador de T25 lo exige).
update public.solicitudes s set imagen_ruta = n.imagen
from ago85_nuevas n
where s.id = n.id
  and exists (select 1 from storage.objects o where o.bucket_id = 'publicaciones' and o.name = n.imagen);

update public.solicitudes set estado = 'publicada'
where id in (select id from ago85_nuevas) and estado = 'borrador';

insert into ago85_acciones select 'crear_demo', 'solicitudes', id from ago85_nuevas;

-- Solicitudes de ejemplo anteriores que sigan abiertas: se cancelan por moderación.
insert into ago85_acciones
select 'cancelar_solicitud', 'solicitudes', s.id
from public.solicitudes s
where s.es_ejemplo and s.estado in ('borrador', 'publicada')
  and s.id not in (select id from ago85_solicitudes);

update public.solicitudes
set estado = 'cancelada', cancelada_por = 'moderacion', cerrada_motivo = 'cancelada', cerrada_en = now(),
    motivo_cancelacion = 'Dato de ejemplo reemplazado por la demostración AGO-85.'
where es_ejemplo and estado in ('borrador', 'publicada')
  and id not in (select id from ago85_solicitudes);

-- 4. Publicaciones ---------------------------------------------------------------------
create temporary table ago85_publicaciones (id uuid primary key, org uuid, texto text, imagen text, hace interval) on commit drop;
insert into ago85_publicaciones values
  ('a0850004-0000-0000-0000-000000000001', 'f5000000-0000-0000-0000-000000000001',
   'Esta semana lavamos cobijas y ordenamos la bodega para recibir el invierno. Gracias a quienes vinieron a ayudar; la próxima jornada es para clasificar ropa de invierno.',
   'f5000000-0000-0000-0000-000000000001/e2780000-0000-0000-0000-000000000011.jpg', interval '3 hours'),
  ('a0850004-0000-0000-0000-000000000002', 'f2000000-0000-0000-0000-000000000001',
   'Torneo de dominó en la Casa de la Abuela. Don Chema ganó tres partidas seguidas y ya pidió revancha para el viernes.',
   'f2000000-0000-0000-0000-000000000001/e2780000-0000-0000-0000-000000000012.jpg', interval '1 day'),
  ('a0850004-0000-0000-0000-000000000003', 'f5000000-0000-0000-0000-000000000003',
   'Gracias a sus donaciones, esta semana la cocina del hogar tuvo caldo y verduras frescas todos los días. Las abuelas mandan un abrazo enorme.',
   null, interval '2 days');

insert into ago85_acciones
select 'crear_demo', 'publicaciones', v.id
from ago85_publicaciones v
where not exists (select 1 from public.publicaciones p where p.id = v.id);

insert into public.publicaciones (id, organizacion_id, texto, consentimiento, es_ejemplo, creada_en)
select id, org, texto, true, true, now() - hace
from ago85_publicaciones
on conflict (id) do nothing;

insert into public.publicacion_medios (id, publicacion_id, tipo, url, orden)
select ('a0850005' || substr(v.id::text, 9))::uuid, v.id, 'imagen', v.imagen, 0
from ago85_publicaciones v
where v.imagen is not null
  and exists (select 1 from storage.objects o where o.bucket_id = 'publicaciones' and o.name = v.imagen)
on conflict (id) do nothing;

-- Publicaciones de ejemplo anteriores: se retiran (no se borran).
insert into ago85_acciones
select 'retirar_demo', 'publicaciones', p.id
from public.publicaciones p
where p.es_ejemplo and not p.retirada and p.id not in (select id from ago85_publicaciones);

update public.publicaciones set retirada = true
where es_ejemplo and not retirada and id not in (select id from ago85_publicaciones);

-- 5. Jornadas futuras (fechas relativas al día de hoy en Ciudad de México) -------------
create temporary table ago85_jornadas (
  id uuid primary key, org uuid, titulo text, descripcion text, requisitos text, ubicacion text,
  dia int, desde interval, hasta interval, cupos int
) on commit drop;
insert into ago85_jornadas values
  ('a0850006-0000-0000-0000-000000000001', 'f2000000-0000-0000-0000-000000000001',
   'Posada con los abuelos', 'Cantamos villancicos, rompemos una piñata y compartimos ponche con los abuelos de la casa.',
   'Mayores de 16 años. Ganas de convivir.', 'Casa de la Abuela, Col. Toriello Guerra, Tlalpan',
   7, interval '17 hours', interval '20 hours', 15),
  ('a0850006-0000-0000-0000-000000000002', 'f5000000-0000-0000-0000-000000000001',
   'Clasificación de ropa de invierno', 'Separamos por talla las cobijas y la ropa de invierno que llegó al albergue para repartirla antes de Navidad.',
   'Mayores de 18 años. Ropa cómoda.', 'Albergue Camino a Casa, Col. Guerrero',
   9, interval '10 hours', interval '13 hours', 12),
  ('a0850006-0000-0000-0000-000000000003', 'e2700000-0000-0000-0000-000000000001',
   'Tarde de juegos y tareas', 'Ayudamos con las tareas de vacaciones y después jugamos lotería y juegos de mesa.',
   'Mayores de 18 años. Paciencia y buen humor.', 'Casa Hogar Semillas, Col. Santa María la Ribera',
   12, interval '16 hours', interval '18 hours 30 minutes', 10);

insert into ago85_acciones
select 'crear_demo', 'jornadas', v.id
from ago85_jornadas v
where not exists (select 1 from public.jornadas j where j.id = v.id);

insert into public.jornadas (id, organizacion_id, titulo, descripcion, requisitos, ubicacion, inicia_en, termina_en, cupos, es_ejemplo)
select id, org, titulo, descripcion, requisitos, ubicacion,
  ((now() at time zone 'America/Mexico_City')::date + dia + desde) at time zone 'America/Mexico_City',
  ((now() at time zone 'America/Mexico_City')::date + dia + hasta) at time zone 'America/Mexico_City',
  cupos, true
from ago85_jornadas
on conflict (id) do nothing;

-- 6. Registro ---------------------------------------------------------------------------
-- El registro exige una cuenta moderadora (privado.auditar_moderacion). Se usa la de
-- agora.moderador_id o, si hay exactamente una, esa. Sin moderadora (clon local recién
-- sembrado) los cambios se aplican igual y solo se avisa.
do $$
declare
  v_actor uuid := nullif(current_setting('agora.moderador_id', true), '')::uuid;
begin
  if v_actor is null and (select count(*) from privado.moderadores) = 1 then
    select usuario_id into v_actor from privado.moderadores;
  end if;
  if v_actor is null then
    if exists (select 1 from ago85_acciones) then
      raise notice 'AGO-85: sin cuenta moderadora; % cambios quedan sin registro en acciones_moderacion',
        (select count(*) from ago85_acciones);
    end if;
    return;
  end if;
  insert into public.acciones_moderacion (moderador, accion, objetivo_tabla, objetivo_id, motivo, actor_id)
  select coalesce(nullif(current_setting('agora.moderador', true), ''), 'script datos-ejemplo'),
         accion, tabla, objetivo,
         'AGO-85 P2.1: datos de demostración para el jurado (supabase/datos-ejemplo/aplicar.sql)',
         v_actor
  from ago85_acciones;
end $$;

do $$
declare r record;
begin
  for r in select v.imagen from ago85_solicitudes v
           where not exists (select 1 from storage.objects o where o.bucket_id = 'publicaciones' and o.name = v.imagen)
           union all
           select v.imagen from ago85_publicaciones v
           where v.imagen is not null
             and not exists (select 1 from storage.objects o where o.bucket_id = 'publicaciones' and o.name = v.imagen)
  loop
    raise notice 'AGO-85: falta subir la imagen % (corre subir-imagenes.mjs y repite)', r.imagen;
  end loop;
end $$;

select accion, tabla, count(*) as filas from ago85_acciones group by 1, 2 order by 2, 1;

commit;
