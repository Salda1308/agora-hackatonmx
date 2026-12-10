-- AGO-76: decisión del usuario: sin Salud y categoría por más unidades solicitadas.
-- La clasificación vive en web; las RPC entregan nombres y cantidades de la solicitud
-- completa, incluso cuando el pedido solo contiene una parte de sus artículos.
create or replace function public.feed_publico(p_limite int default 20, p_antes timestamptz default null)
returns table (
  tipo text,
  id uuid,
  creado_en timestamptz,
  organizacion_id uuid,
  organizacion_nombre text,
  organizacion_slug text,
  organizacion_logo text,
  titulo text,
  texto text,
  medios jsonb,
  extra jsonb,
  me_gusta int,
  comentarios int,
  yo_di_me_gusta boolean
)
language sql
stable
security definer
set search_path = ''
as $$
with base as (
  select u.tipo, u.id, u.creado_en, u.organizacion_id
  from (
    select 'publicacion'::text as tipo, p.id, p.creada_en as creado_en, p.organizacion_id
    from public.publicaciones p
    where not p.retirada and privado.org_publica(p.organizacion_id)
    union all
    select 'solicitud', s.id, coalesce(s.publicada_en, s.creada_en), s.organizacion_id
    from public.solicitudes s
    where s.estado = 'publicada' and privado.org_publica(s.organizacion_id)
    union all
    select 'jornada', j.id, j.creada_en, j.organizacion_id
    from public.jornadas j
    where j.inicia_en > now() and privado.org_publica(j.organizacion_id)
  ) u
  where p_antes is null or u.creado_en < p_antes
  order by u.creado_en desc, u.id desc
  limit least(greatest(coalesce(p_limite, 20), 1), 50)
)
select
  b.tipo,
  b.id,
  b.creado_en,
  o.id,
  o.nombre,
  o.slug,
  o.logo_url,
  case b.tipo when 'solicitud' then s.titulo when 'jornada' then j.titulo end,
  case b.tipo when 'publicacion' then p.texto when 'solicitud' then s.descripcion else j.descripcion end,
  case
    when b.tipo = 'publicacion' then coalesce((
      select jsonb_agg(jsonb_build_object('ruta', m.url, 'tipo', m.tipo) order by m.orden, m.id)
      from public.publicacion_medios m
      where m.publicacion_id = b.id
    ), '[]'::jsonb)
    when b.tipo = 'solicitud' and s.imagen_ruta is not null
      then jsonb_build_array(jsonb_build_object('ruta', s.imagen_ruta, 'tipo', 'imagen'))
    else '[]'::jsonb
  end,
  case b.tipo
    when 'publicacion' then jsonb_build_object('ejemplo', p.es_ejemplo or o.es_ejemplo)
    when 'solicitud' then jsonb_build_object(
      'ejemplo', s.es_ejemplo or o.es_ejemplo,
      'unidades_pagadas', (select coalesce(sum(sa.unidades_pagadas), 0)::int
        from public.solicitud_articulos sa where sa.solicitud_id = b.id),
      'unidades_totales', (select coalesce(sum(sa.cantidad), 0)::int
        from public.solicitud_articulos sa where sa.solicitud_id = b.id),
      'categoria', o.categoria,
      'articulos', (select coalesce(jsonb_agg(jsonb_build_object(
        'nombre',sa.nombre,'cantidad',sa.cantidad) order by sa.id), '[]'::jsonb)
        from public.solicitud_articulos sa where sa.solicitud_id=b.id),
      'tienda', case when privado.org_publica(t.id)
        then jsonb_build_object('id', t.id, 'nombre', t.nombre, 'slug', t.slug) end)
    else jsonb_build_object(
      'ejemplo', j.es_ejemplo or o.es_ejemplo,
      'inicia_en', j.inicia_en,
      'termina_en', j.termina_en,
      'ubicacion', j.ubicacion,
      'cupos', j.cupos,
      'cupos_ocupados', (select coalesce(sum(i.asistentes), 0)::int
        from public.inscripciones_jornada i
        where i.jornada_id = b.id and i.estado not in ('rechazada', 'no_asistio')),
      'permite_menores', j.permite_menores)
  end,
  (select count(*)::int from public.me_gusta g
    where g.tipo = b.tipo and g.objetivo_id = b.id),
  (select count(*)::int from public.comentarios c
    where c.tipo = b.tipo and c.objetivo_id = b.id
      and not c.oculto and c.borrado_en is null
      and not exists (select 1 from public.usuarios_bloqueados ub where ub.usuario_id = c.usuario_id)),
  exists (select 1 from public.me_gusta g
    where g.tipo = b.tipo and g.objetivo_id = b.id and g.usuario_id = (select auth.uid()))
from base b
join public.organizaciones o on o.id = b.organizacion_id
left join public.publicaciones p on b.tipo = 'publicacion' and p.id = b.id
left join public.solicitudes s on b.tipo = 'solicitud' and s.id = b.id
left join public.jornadas j on b.tipo = 'jornada' and j.id = b.id
left join public.organizaciones t on t.id = s.tienda_id
order by b.creado_en desc, b.id desc;
$$;

-- Nueva columna de salida; conservar el ámbito de la tienda y los permisos de P1.
drop function public.pedidos_de_mi_tienda();
create function public.pedidos_de_mi_tienda()
returns table (id uuid, estado public.pedido_estado, creado_en timestamptz, listo_en timestamptz,
  solicitud_titulo text, organizacion_nombre text, total_centavos bigint, articulos jsonb,
  intentos_restantes integer, bloqueada boolean, solicitud_articulos jsonb)
language sql stable security definer set search_path = '' as $$
select p.id, p.estado, p.creado_en, p.listo_en, s.titulo,
  case when privado.org_publica(o.id) then o.nombre else 'Organización privada' end,
  privado.total_pedido(p.id),
  coalesce((select jsonb_agg(jsonb_build_object('nombre',sa.nombre,'unidades',pa.unidades,
    'precio_centavos',sa.precio_centavos) order by sa.nombre)
    from public.pedido_articulos pa join public.solicitud_articulos sa on sa.id=pa.solicitud_articulo_id
    where pa.pedido_id=p.id), '[]'::jsonb),
  greatest(0, 5-coalesce(i.intentos_fallidos,0))::integer, i.bloqueada_en is not null,
  (select coalesce(jsonb_agg(jsonb_build_object('nombre',sa.nombre,'cantidad',sa.cantidad) order by sa.id),'[]'::jsonb)
   from public.solicitud_articulos sa where sa.solicitud_id=s.id)
from public.pedidos p join public.solicitudes s on s.id=p.solicitud_id
join public.organizaciones o on o.id=s.organizacion_id
left join privado.intentos_recogida i on i.pedido_id=p.id
where privado.mi_rol()='tienda' and p.tienda_id=privado.mi_organizacion()
order by (p.estado='preparando') desc, p.creado_en desc;
$$;
revoke all on function public.pedidos_de_mi_tienda() from public,anon;
grant execute on function public.pedidos_de_mi_tienda() to authenticated,service_role;
