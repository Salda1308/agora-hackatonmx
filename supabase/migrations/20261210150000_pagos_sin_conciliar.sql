-- AGO-47 A: consulta operativa por SQL, sin RPC pública ni datos de contacto.
-- privado está fuera de api.schemas (public, graphql_public) en config.toml.
-- Los 30 minutos por omisión están pendientes de confirmar con el usuario.
create function privado.pagos_sin_conciliar(p_minutos integer default 30)
returns table (
  tipo text,
  pago_id uuid,
  pedido_id uuid,
  solicitud_id uuid,
  tienda_id uuid,
  num_ref integer,
  estado_pago text,
  monto_centavos bigint,
  creado_en timestamptz,
  motivo text
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
begin
  if p_minutos is null or p_minutos < 1 then
    raise exception 'El umbral debe ser un entero positivo de minutos' using errcode = '22023';
  end if;

  return query
  with detalle_pago as (
    select pa.pago_id, count(*) as cantidad,
      sum(pa.unidades::bigint * sa.precio_centavos) as total,
      bool_and(sa.solicitud_id = p.solicitud_id) as misma_solicitud,
      jsonb_object_agg(pa.solicitud_articulo_id::text, pa.unidades) as unidades
    from public.pago_articulos pa
    join public.pagos p on p.id = pa.pago_id
    join public.solicitud_articulos sa on sa.id = pa.solicitud_articulo_id
    group by pa.pago_id
  ), detalle_pedido as (
    select pa.pedido_id, count(*) as cantidad,
      sum(pa.unidades::bigint * sa.precio_centavos) as total,
      bool_and(sa.solicitud_id = pe.solicitud_id) as misma_solicitud,
      jsonb_object_agg(pa.solicitud_articulo_id::text, pa.unidades) as unidades
    from public.pedido_articulos pa
    join public.pedidos pe on pe.id = pa.pedido_id
    join public.solicitud_articulos sa on sa.id = pa.solicitud_articulo_id
    group by pa.pedido_id
  )
  select caso.tipo, p.id, pe.id, p.solicitud_id, p.tienda_id,
    p.num_ref, p.estado::text, p.monto_centavos::bigint, p.creado_en, null::text
  from public.pagos p
  join public.solicitudes s on s.id = p.solicitud_id
  left join public.pedidos pe on pe.pago_id = p.id
  left join detalle_pago d on d.pago_id = p.id
  cross join lateral (values
    ('creado_antiguo', p.estado = 'creado' and p.creado_en < now() - make_interval(mins => p_minutos)),
    ('pago_pagado_sin_pedido', p.estado = 'pagado' and pe.id is null),
    ('pago_sin_detalle', p.estado in ('creado', 'pagado') and d.cantidad is null),
    ('pago_detalle_inconsistente', p.estado in ('creado', 'pagado') and
      (d.total <> p.monto_centavos or not d.misma_solicitud)),
    ('pago_tienda_inconsistente', p.tienda_id <> s.tienda_id),
    ('pago_pagado_sin_transaccion', p.estado = 'pagado' and nullif(btrim(p.pey_transaccion_id), '') is null)
  ) caso(tipo, aplica)
  where caso.aplica

  union all

  select 'anomalia_webhook', p.id, pe.id, p.solicitud_id, p.tienda_id,
    p.num_ref, p.estado::text, p.monto_centavos::bigint, p.creado_en, a.motivo
  from public.pagos p
  left join public.pedidos pe on pe.pago_id = p.id
  cross join lateral (
    -- No devolver metadata libre: solo motivos conocidos, sin cuerpos de Pey.
    select distinct case when entrada->>'motivo' in (
      'transaccion_no_encontrada', 'transaccion_inconsistente', 'moneda_distinta',
      'correlacion_distinta', 'correlacion_no_confirmada', 'metodo_distinto',
      'monto_distinto', 'pago_ya_confirmado_con_otra_transaccion', 'pago_no_vigente',
      'transaccion_distinta_a_la_guardada', 'transaccion_de_otro_pago',
      'pago_sin_detalle', 'excede_cantidad', 'detalle_no_cuadra'
    ) then entrada->>'motivo' else 'otro' end as motivo
    from jsonb_array_elements(case
      when jsonb_typeof(p.metadata->'anomalias') = 'array' then p.metadata->'anomalias'
      else '[]'::jsonb end) entrada
  ) a

  union all

  select caso.tipo, p.id, pe.id, pe.solicitud_id, pe.tienda_id,
    p.num_ref, p.estado::text, coalesce(p.monto_centavos::bigint, d.total, 0)::bigint,
    pe.creado_en, null::text
  from public.pedidos pe
  join public.solicitudes s on s.id = pe.solicitud_id
  left join public.pagos p on p.id = pe.pago_id
  left join detalle_pedido d on d.pedido_id = pe.id
  left join detalle_pago dp on dp.pago_id = p.id
  cross join lateral (values
    ('pedido_sin_pago_pagado', p.id is null or p.estado <> 'pagado'),
    ('pedido_sin_detalle', d.cantidad is null),
    ('pedido_datos_inconsistentes', pe.tienda_id <> s.tienda_id or
      (p.id is not null and (pe.tienda_id <> p.tienda_id or pe.solicitud_id <> p.solicitud_id))),
    ('pedido_detalle_inconsistente', d.cantidad is not null and
      (not d.misma_solicitud or (p.id is not null and d.unidades is distinct from dp.unidades)))
  ) caso(tipo, aplica)
  where caso.aplica;
end;
$$;

revoke all on function privado.pagos_sin_conciliar(integer) from public, anon, authenticated;
grant usage on schema privado to service_role;
grant execute on function privado.pagos_sin_conciliar(integer) to service_role;
comment on function privado.pagos_sin_conciliar(integer) is
  'AGO-47 A. Solo service_role por SQL; umbral 30 minutos pendiente de confirmar. No consulta Pey ni modifica estados.';
