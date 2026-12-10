-- AGO-76 (bloque E1): límites de fotos. 4 por publicación (la 5ª se rechaza) y 10 por
-- organización al día (la 11ª se rechaza). Un video no cuenta. Fixtures propias (c79).
begin;
create extension if not exists pgtap with schema extensions;

select plan(8);

insert into public.organizaciones (id, tipo, categoria, nombre, slug, verificada) values
  ('c7910000-0000-0000-0000-000000000001', 'fundacion', 'asilo', 'Fundación C79', 'fundacion-c79', true);

-- Dos publicaciones de la misma organización.
insert into public.publicaciones (id, organizacion_id, texto, consentimiento) values
  ('c7920000-0000-0000-0000-000000000001', 'c7910000-0000-0000-0000-000000000001', 'Pub A', true),
  ('c7920000-0000-0000-0000-000000000002', 'c7910000-0000-0000-0000-000000000001', 'Pub B', true);

-- Helper: inserta una imagen en una publicación.
-- 4 por publicación: las primeras 4 entran.
select lives_ok($$insert into public.publicacion_medios (publicacion_id, tipo, url)
  select 'c7920000-0000-0000-0000-000000000001', 'imagen', 'c7910000-0000-0000-0000-000000000001/a' || g || '.jpg'
  from generate_series(1, 4) g$$,
  'entran 4 fotos en una publicación');

-- La 5ª de la misma publicación se rechaza.
select throws_ok($$insert into public.publicacion_medios (publicacion_id, tipo, url)
  values ('c7920000-0000-0000-0000-000000000001', 'imagen', 'c7910000-0000-0000-0000-000000000001/a5.jpg')$$,
  '22023', 'Máximo 4 fotos por publicación', 'la 5ª foto de una publicación se rechaza');

-- Un video en la misma publicación no cuenta como foto: entra aunque ya haya 4 imágenes.
select lives_ok($$insert into public.publicacion_medios (publicacion_id, tipo, url)
  values ('c7920000-0000-0000-0000-000000000001', 'video', 'https://youtube.com/watch?v=abc')$$,
  'un video no cuenta para el tope de fotos');

-- Tope diario por organización: ya van 4 en Pub A. Se agregan 4 en Pub B (total 8).
select lives_ok($$insert into public.publicacion_medios (publicacion_id, tipo, url)
  select 'c7920000-0000-0000-0000-000000000002', 'imagen', 'c7910000-0000-0000-0000-000000000001/b' || g || '.jpg'
  from generate_series(1, 4) g$$,
  'entran 4 fotos más en otra publicación (8 en el día)');

-- Faltan 2 para el tope de 10. Como Pub B ya tiene 4, se usa una publicación nueva.
insert into public.publicaciones (id, organizacion_id, texto, consentimiento) values
  ('c7920000-0000-0000-0000-000000000003', 'c7910000-0000-0000-0000-000000000001', 'Pub C', true);
select lives_ok($$insert into public.publicacion_medios (publicacion_id, tipo, url)
  select 'c7920000-0000-0000-0000-000000000003', 'imagen', 'c7910000-0000-0000-0000-000000000001/c' || g || '.jpg'
  from generate_series(1, 2) g$$,
  'entran 2 fotos más (10 en el día, justo el tope)');

-- La 11ª del día se rechaza, aunque la publicación tenga espacio.
select throws_ok($$insert into public.publicacion_medios (publicacion_id, tipo, url)
  values ('c7920000-0000-0000-0000-000000000003', 'imagen', 'c7910000-0000-0000-0000-000000000001/c11.jpg')$$,
  '22023', 'Máximo 10 fotos por organización al día', 'la 11ª foto del día se rechaza');

-- El tope es por día: una foto de ayer no consume el cupo de hoy.
update public.publicacion_medios set creada_en = now() - interval '1 day'
where publicacion_id = 'c7920000-0000-0000-0000-000000000002';
select lives_ok($$insert into public.publicacion_medios (publicacion_id, tipo, url)
  values ('c7920000-0000-0000-0000-000000000003', 'imagen', 'c7910000-0000-0000-0000-000000000001/c-hoy.jpg')$$,
  'al mover 4 fotos a ayer, vuelve a haber cupo hoy');

-- El tope es por organización: otra organización tiene su propio cupo.
insert into public.organizaciones (id, tipo, categoria, nombre, slug, verificada) values
  ('c7910000-0000-0000-0000-000000000002', 'fundacion', 'albergue', 'Otra C79', 'otra-c79', true);
insert into public.publicaciones (id, organizacion_id, texto, consentimiento) values
  ('c7920000-0000-0000-0000-000000000009', 'c7910000-0000-0000-0000-000000000002', 'Pub otra', true);
select lives_ok($$insert into public.publicacion_medios (publicacion_id, tipo, url)
  values ('c7920000-0000-0000-0000-000000000009', 'imagen', 'c7910000-0000-0000-0000-000000000002/x1.jpg')$$,
  'otra organización tiene su propio cupo diario');

select * from finish();
rollback;
