-- AGO-76 (bloque A): ciclo de vida de una solicitud (MD5, tabla 3.1 de modelo-datos.md).
-- Solo agrega y endurece; no edita migraciones anteriores.
--   * solicitudes.fecha_limite: la fija la fundación al publicar, de mañana a +20 días.
--   * Cierre automático al cumplirse la meta (todas las unidades pagadas) y al vencer
--     la fecha sin meta. "Cerrada" es el estado final de una solicitud publicada.
--   * La tienda marca "listo" solo cuando la solicitud ya está cerrada (meta o vencida):
--     con la meta, entrega todo; al vencer, solo lo pagado.
--   * Cancelación: la fundación solo sin pagos; con pagos solo moderación (service_role),
--     con motivo registrado en acciones_moderacion. Sin reembolsos (AGO-25 D9).

-- Plazo máximo de la fecha límite (MD5: lo fija el equipo de Ágora).
-- 20 días desde la publicación (decidido el 26 nov).

-- Columnas nuevas ---------------------------------------------------------

alter table public.solicitudes
  add column fecha_limite date,
  -- Por qué y cuándo se cerró o canceló una solicitud (auditoría; nada se borra).
  add column cerrada_en timestamptz,
  add column cerrada_motivo text check (cerrada_motivo in ('meta', 'vencimiento', 'cancelada')),
  add column cancelada_por text check (cancelada_por in ('fundacion', 'moderacion')),
  add column motivo_cancelacion text check (motivo_cancelacion is null or length(motivo_cancelacion) between 1 and 1000);

comment on column public.solicitudes.fecha_limite is 'La fija la fundación al publicar; máximo 20 días. Al vencer sin meta, la solicitud se cierra sola.';

-- La fundación puede escribir la fecha límite al crear/publicar (en borrador).
grant insert (fecha_limite) on public.solicitudes to authenticated;
grant update (fecha_limite) on public.solicitudes to authenticated;

-- Meta cumplida: toda solicitud con al menos un artículo y todos pagados por completo.
create function privado.solicitud_meta_cumplida(p_solicitud uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.solicitud_articulos where solicitud_id = p_solicitud)
     and not exists (
       select 1 from public.solicitud_articulos
       where solicitud_id = p_solicitud and unidades_pagadas < cantidad
     );
$$;

revoke all on function privado.solicitud_meta_cumplida(uuid) from public, anon, authenticated;
grant execute on function privado.solicitud_meta_cumplida(uuid) to anon, authenticated;

-- Fecha límite al publicar ------------------------------------------------
-- Se engancha al mismo flujo de 20261114130000: al pasar a 'publicada' exige una
-- fecha límite válida (de mañana a +20 días). El trigger de aquel archivo ya fijó
-- publicada_en; este corre después (orden alfabético del nombre) y valida el plazo.

create function privado.validar_fecha_limite_solicitud()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.estado = 'publicada' and old.estado = 'borrador' then
    if new.fecha_limite is null then
      raise exception 'La solicitud necesita una fecha límite' using errcode = '23514';
    end if;
    if new.fecha_limite <= current_date then
      raise exception 'La fecha límite debe ser futura' using errcode = '23514';
    end if;
    if new.fecha_limite > current_date + 20 then
      raise exception 'La fecha límite no puede pasar de 20 días' using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function privado.validar_fecha_limite_solicitud() from public, anon, authenticated;

-- 'z' al final del nombre para que corra después de solicitudes_al_cambiar_estado.
create trigger solicitudes_z_validar_fecha_limite
  before insert or update of estado on public.solicitudes
  for each row execute function privado.validar_fecha_limite_solicitud();

-- Cierre por meta cumplida ------------------------------------------------
-- unidades_pagadas lo escribe el backend (webhook de pey) en solicitud_articulos.
-- Al quedar pagada la última unidad, la solicitud publicada se cierra sola.

create function privado.cerrar_si_meta_cumplida()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.unidades_pagadas >= new.cantidad
     and privado.solicitud_meta_cumplida(new.solicitud_id) then
    update public.solicitudes
    set estado = 'cerrada', cerrada_en = now(), cerrada_motivo = 'meta'
    where id = new.solicitud_id and estado = 'publicada';
  end if;
  return new;
end;
$$;

revoke all on function privado.cerrar_si_meta_cumplida() from public, anon, authenticated;

create trigger solicitud_articulos_cerrar_meta
  after update of unidades_pagadas on public.solicitud_articulos
  for each row execute function privado.cerrar_si_meta_cumplida();

-- Cierre por vencimiento --------------------------------------------------
-- Postgres no dispara nada al pasar una fecha: el backend llama esta función
-- de forma periódica (cron de Supabase). Cierra las publicadas ya vencidas.
-- La tienda prepara solo lo pagado (unidades_pagadas), que es lo que ya tiene pedido.

create function public.cerrar_solicitudes_vencidas()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cerradas integer;
begin
  update public.solicitudes
  set estado = 'cerrada', cerrada_en = now(), cerrada_motivo = 'vencimiento'
  where estado = 'publicada'
    and fecha_limite is not null
    and fecha_limite < current_date;
  get diagnostics v_cerradas = row_count;
  return v_cerradas;
end;
$$;

-- Solo el backend (service_role) la ejecuta; nunca el cliente.
revoke all on function public.cerrar_solicitudes_vencidas() from public, anon, authenticated;

-- Cancelación -------------------------------------------------------------
-- La fundación cancela solo una solicitud sin pagos ni reservas (unidades_pagadas = 0
-- y sin pedidos). Con pagos, la función falla y solo moderación puede cancelar.

create function public.cancelar_solicitud(p_solicitud uuid, p_motivo text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estado public.solicitud_estado;
  v_pagadas integer;
begin
  if privado.mi_rol() is distinct from 'fundacion'
     or not privado.solicitud_de_mi_org(p_solicitud) then
    raise exception 'Solo la fundación dueña cancela su solicitud' using errcode = '42501';
  end if;

  select estado into v_estado from public.solicitudes where id = p_solicitud for update;
  if v_estado is null then
    raise exception 'Solicitud no encontrada' using errcode = 'P0002';
  end if;
  if v_estado not in ('borrador', 'publicada') then
    raise exception 'La solicitud ya está cerrada o cancelada' using errcode = '23514';
  end if;

  select coalesce(sum(unidades_pagadas), 0) into v_pagadas
  from public.solicitud_articulos where solicitud_id = p_solicitud;
  if v_pagadas > 0
     or exists (select 1 from public.pedidos where solicitud_id = p_solicitud)
     or exists (select 1 from public.pagos where solicitud_id = p_solicitud and estado in ('creado', 'pagado')) then
    raise exception 'La solicitud ya recibió pagos: solo moderación puede cancelarla'
      using errcode = '42501';
  end if;

  update public.solicitudes
  set estado = 'cancelada', cerrada_en = now(), cerrada_motivo = 'cancelada',
      cancelada_por = 'fundacion', motivo_cancelacion = nullif(trim(p_motivo), '')
  where id = p_solicitud;
end;
$$;

revoke all on function public.cancelar_solicitud(uuid, text) from public, anon;
grant execute on function public.cancelar_solicitud(uuid, text) to authenticated;

-- Cancelación por moderación (service_role): con motivo obligatorio y registro.
-- La tienda entrega lo pagado; no hay reembolsos (AGO-25 D9).
create function public.cancelar_solicitud_moderacion(
  p_solicitud uuid, p_moderador text, p_motivo text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estado public.solicitud_estado;
  v_actor uuid;
  v_moderador text;
begin
  -- P1: el backend identifica una cuenta real del equipo, no un nombre libre.
  v_actor := p_moderador::uuid;
  select u.email into v_moderador
  from privado.moderadores m join auth.users u on u.id = m.usuario_id
  where m.usuario_id = v_actor and privado.cuenta_activa(m.usuario_id);
  if v_moderador is null then
    raise exception 'Indica una cuenta moderadora activa' using errcode = '42501';
  end if;
  if auth.uid() is not null then
    perform privado.moderador_actual();
    if auth.uid() <> v_actor then
      raise exception 'No puedes atribuir una acción a otra cuenta' using errcode = '42501';
    end if;
  end if;
  if nullif(trim(p_motivo), '') is null then
    raise exception 'Moderación cancela con un motivo' using errcode = '23514';
  end if;
  select estado into v_estado from public.solicitudes where id = p_solicitud for update;
  if v_estado is null then
    raise exception 'Solicitud no encontrada' using errcode = 'P0002';
  end if;
  if v_estado not in ('borrador', 'publicada') then
    raise exception 'La solicitud ya está cerrada o cancelada' using errcode = '23514';
  end if;

  update public.solicitudes
  set estado = 'cancelada', cerrada_en = now(), cerrada_motivo = 'cancelada',
      cancelada_por = 'moderacion', motivo_cancelacion = trim(p_motivo)
  where id = p_solicitud;

  insert into public.acciones_moderacion (actor_id, moderador, accion, objetivo_tabla, objetivo_id, motivo)
  values (v_actor, v_moderador, 'cancelar_solicitud', 'solicitudes', p_solicitud, trim(p_motivo));
end;
$$;

revoke all on function public.cancelar_solicitud_moderacion(uuid, text, text)
  from public, anon, authenticated;

-- Marcar "listo" solo con la solicitud cerrada ----------------------------
-- Regla MD5: la tienda marca listo solo tras la meta cumplida o la fecha vencida,
-- es decir, cuando la solicitud ya está 'cerrada'. Endurece al_marcar_pedido_listo
-- de 20261114140000 sin reescribirlo: valida el estado de la solicitud antes.

create function privado.exigir_solicitud_cerrada_para_listo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_estado public.solicitud_estado;
  v_cancelada_por text;
begin
  if old.estado = 'preparando' and new.estado = 'listo' then
    select estado, cancelada_por into v_estado, v_cancelada_por
    from public.solicitudes where id = new.solicitud_id;
    -- Excepción autorizada: entregar solo lo pagado tras cancelación moderada.
    if v_estado is distinct from 'cerrada'
       and not coalesce(v_estado = 'cancelada' and v_cancelada_por = 'moderacion', false) then
      raise exception 'La solicitud aún no cumple su meta ni venció su fecha'
        using errcode = '23514';
    end if;
  end if;
  return new;
end;
$$;

revoke all on function privado.exigir_solicitud_cerrada_para_listo()
  from public, anon, authenticated;

-- 'a' al inicio del nombre para que corra antes que pedidos_al_marcar_listo.
create trigger pedidos_a_exigir_cerrada
  before update of estado on public.pedidos
  for each row execute function privado.exigir_solicitud_cerrada_para_listo();

-- Publicar con fecha límite ----------------------------------------------
-- La fundación fija la fecha límite al publicar (MD5). Reemplaza la versión de
-- 20261115010000 (T25) añadiendo p_fecha_limite, que se escribe en el borrador antes de
-- pasar a 'publicada'; el trigger solicitudes_z_validar_fecha_limite la valida (futura y
-- de máximo 20 días). No edita la migración anterior: hace drop + create, como hizo T25.

drop function public.publicar_solicitud(uuid, text, jsonb, text, text);

create function public.publicar_solicitud(
  p_tienda_id uuid,
  p_titulo text,
  p_articulos jsonb,
  p_descripcion text default null,
  p_imagen text default null,
  p_fecha_limite date default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_org uuid := privado.mi_organizacion();
  v_id uuid;
begin
  if privado.mi_rol() is distinct from 'fundacion' then
    raise exception 'Solo una fundación publica solicitudes' using errcode = '42501';
  end if;
  if not privado.org_verificada(v_org) then
    raise exception 'Tu fundación aún no está verificada' using errcode = '42501';
  end if;
  if p_articulos is null or jsonb_typeof(p_articulos) <> 'array' or jsonb_array_length(p_articulos) = 0 then
    raise exception 'Agrega al menos un artículo' using errcode = '22023';
  end if;

  insert into public.solicitudes (organizacion_id, tienda_id, titulo, descripcion, imagen_ruta, fecha_limite)
  values (v_org, p_tienda_id, trim(p_titulo), nullif(trim(p_descripcion), ''),
          nullif(trim(p_imagen), ''), p_fecha_limite)
  returning id into v_id;

  insert into public.solicitud_articulos (solicitud_id, articulo_id, cantidad)
  select v_id, (e ->> 'articulo_id')::uuid, (e ->> 'cantidad')::integer
  from jsonb_array_elements(p_articulos) as e;

  -- El trigger solicitudes_z_validar_fecha_limite valida aquí la fecha (futura, ≤20 días).
  update public.solicitudes set estado = 'publicada' where id = v_id;

  return v_id;
end;
$$;

revoke all on function public.publicar_solicitud(uuid, text, jsonb, text, text, date) from public, anon;
grant execute on function public.publicar_solicitud(uuid, text, jsonb, text, text, date) to authenticated;

-- Los permisos por defecto de nuevas funciones no sustituyen estos GRANT explícitos.
grant execute on function public.cerrar_solicitudes_vencidas() to service_role;
grant execute on function public.cancelar_solicitud_moderacion(uuid, text, text) to service_role;

-- DT-06: el UPDATE directo no puede saltarse las reglas de las RPC.
create function privado.validar_transicion_solicitud()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if old.estado in ('cerrada', 'cancelada') and new.estado is distinct from old.estado then
    raise exception 'Una solicitud cerrada o cancelada no se reabre' using errcode = '23514';
  end if;
  if new.estado = 'cancelada' and old.estado is distinct from 'cancelada' then
    if new.cancelada_por is null or new.cerrada_motivo is distinct from 'cancelada' or new.cerrada_en is null then
      raise exception 'Usa la función de cancelación para conservar la auditoría' using errcode = '42501';
    end if;
    if new.cancelada_por = 'fundacion' and (
      exists(select 1 from public.solicitud_articulos where solicitud_id=new.id and unidades_pagadas>0)
      or exists(select 1 from public.pedidos where solicitud_id=new.id)
      or exists(select 1 from public.pagos where solicitud_id=new.id and estado in ('creado','pagado'))
    ) then
      raise exception 'La solicitud ya recibió pagos: solo moderación puede cancelarla' using errcode = '42501';
    end if;
  end if;
  -- El cierre automático conserva motivo y fecha; el cliente carece de GRANT para inventarlos.
  if new.estado = 'cerrada' and old.estado = 'publicada'
     and (new.cerrada_en is null or new.cerrada_motivo not in ('meta','vencimiento') or new.cerrada_motivo is null) then
    raise exception 'La solicitud se cierra por meta o vencimiento' using errcode = '42501';
  end if;
  return new;
end $$;
revoke all on function privado.validar_transicion_solicitud() from public,anon,authenticated;
create trigger solicitudes_y_validar_transicion before update of estado on public.solicitudes
for each row execute function privado.validar_transicion_solicitud();
