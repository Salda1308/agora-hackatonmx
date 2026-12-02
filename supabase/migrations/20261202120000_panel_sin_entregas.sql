-- AGO-75: adaptar el panel público al retiro de tareas y fotografías.
alter table public.pedidos add column recogido_en timestamptz;
alter table public.pedidos add column recogido_por uuid references auth.users(id);
create or replace function public.confirmar_recogida(p_pedido uuid, p_codigo text)
returns table (resultado text, intentos_restantes integer)
language plpgsql security definer set search_path = '' as $$
declare v_pedido public.pedidos; v_intentos privado.intentos_recogida;
begin
  if privado.mi_rol() is distinct from 'tienda' then
    raise exception 'Solo la tienda del pedido confirma la recogida' using errcode = '42501';
  end if;
  select * into v_pedido from public.pedidos
  where id = p_pedido and tienda_id = privado.mi_organizacion() for update;
  if v_pedido.id is null or v_pedido.estado <> 'listo' or v_pedido.codigo_recogida is null then
    raise exception 'No hay una recogida por confirmar' using errcode = 'P0002';
  end if;
  select * into v_intentos from privado.intentos_recogida where pedido_id = p_pedido;
  if v_intentos.bloqueada_en is not null then
    return query select 'bloqueada'::text, 0; return;
  end if;
  if upper(btrim(coalesce(p_codigo, ''))) <> v_pedido.codigo_recogida then
    insert into privado.intentos_recogida as i (pedido_id, intentos_fallidos)
    values (p_pedido, 1) on conflict (pedido_id) do update
    set intentos_fallidos = i.intentos_fallidos + 1,
        bloqueada_en = case when i.intentos_fallidos + 1 >= 5 then now() end
    returning * into v_intentos;
    return query select case when v_intentos.bloqueada_en is null then 'incorrecto' else 'bloqueada' end,
      (5 - v_intentos.intentos_fallidos)::integer; return;
  end if;
  update public.pedidos set estado = 'entregado', recogido_en=now(), recogido_por=auth.uid() where id = p_pedido;
  update public.solicitud_articulos sa
  set unidades_entregadas = sa.unidades_entregadas + pa.unidades
  from public.pedido_articulos pa
  where pa.pedido_id = p_pedido and pa.solicitud_articulo_id = sa.id;
  return query select 'confirmada'::text, null::integer;
end $$;

create or replace function public.panel_publico()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
with solicitudes_publicas as (
  select
    s.id,
    s.titulo,
    o.nombre as organizacion,
    privado.zona_publica(o.id) as zona,
    (s.es_ejemplo or o.es_ejemplo) as ejemplo
  from public.solicitudes s
  join public.organizaciones o on o.id = s.organizacion_id
  where s.estado in ('publicada', 'cerrada')
    and privado.org_publica(s.organizacion_id)
),
unidades as (
  select
    sp.id,
    sp.titulo,
    sp.organizacion,
    sp.zona,
    sp.ejemplo,
    coalesce(sum(sa.unidades_pagadas), 0)::bigint as recibido,
    coalesce(sum(sa.unidades_listas), 0)::bigint as comprado,
    coalesce(sum(sa.unidades_entregadas), 0)::bigint as entregado
  from solicitudes_publicas sp
  left join public.solicitud_articulos sa on sa.solicitud_id = sp.id
  group by sp.id, sp.titulo, sp.organizacion, sp.zona, sp.ejemplo
),
resumen as (
  select
    coalesce(sum(recibido), 0)::bigint as recibido,
    coalesce(sum(comprado), 0)::bigint as comprado,
    coalesce(sum(entregado), 0)::bigint as entregado
  from unidades
),
zonas as (
  select
    zona,
    sum(recibido)::bigint as recibido,
    sum(comprado)::bigint as comprado,
    sum(entregado)::bigint as entregado
  from unidades
  group by zona
),
usos as (
  select
    p.id,
    concat('AGORA-', lpad(p.num_ref::text, 7, '0')) as ticket,
    p.monto_centavos,
    p.pagado_en,
    u.id as solicitud_id,
    u.titulo as solicitud,
    u.organizacion,
    u.zona,
    pe.id as pedido_id,
    case when pe.estado='entregado' then pe.id end as entrega_id,
    pe.recogido_en as entregada_en,
    pe.recogido_en as confirmada_en,
    case when pe.estado='entregado' then 'confirmada' else 'pendiente' end as estado_entrega
  from public.pagos p
  join unidades u on u.id = p.solicitud_id
  left join public.pedidos pe on pe.pago_id = p.id
  where p.estado = 'pagado'
    and p.pagado_en is not null
)
select jsonb_build_object(
  'evento', jsonb_build_object(
    'nombre', 'HackatónMX · Ágora',
    'recibido', resumen.recibido,
    'comprado', resumen.comprado,
    'entregado', resumen.entregado
  ),
  'resumen', jsonb_build_object(
    'recibido', resumen.recibido,
    'comprado', resumen.comprado,
    'entregado', resumen.entregado
  ),
  'solicitudes', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', id,
      'titulo', titulo,
      'organizacion', organizacion,
      'zona', zona,
      'ejemplo', ejemplo,
      'recibido', recibido,
      'comprado', comprado,
      'entregado', entregado
    ) order by titulo)
    from unidades
  ), '[]'::jsonb),
  'zonas', coalesce((
    select jsonb_agg(jsonb_build_object(
      'nombre', zona,
      'recibido', recibido,
      'comprado', comprado,
      'entregado', entregado
    ) order by zona)
    from zonas
  ), '[]'::jsonb),
  'usos', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', id,
      'ticket', ticket,
      'monto_centavos', monto_centavos,
      'pagado_en', pagado_en,
      'solicitud_id', solicitud_id,
      'solicitud', solicitud,
      'organizacion', organizacion,
      'zona', zona,
      'ejemplo', (select ejemplo from unidades where id = solicitud_id),
      'entrega', jsonb_build_object(
        'id', entrega_id,
        'pedido_id', pedido_id,
        'estado', estado_entrega,
        'entregada_en', entregada_en,
        'confirmada_en', confirmada_en,
        'foto_publica', false,
        'constancia', case
          when estado_entrega = 'confirmada' then 'Recogida confirmada por la tienda'
          else 'Recogida pendiente de confirmación'
        end
      )
    ) order by pagado_en desc, ticket desc)
    from usos
  ), '[]'::jsonb),
  'actualizado_en', now()
)
from resumen;
$$;

