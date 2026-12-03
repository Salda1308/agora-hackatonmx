-- AGO-75 E (AGO-62 parte a): baja lógica de la propia cuenta con aviso e inhabilitación.
-- No borra pagos, pedidos ni bitácoras; impide baja con operaciones abiertas.

create table public.cuentas_baja (
  usuario_id uuid primary key references auth.users (id) on delete restrict,
  motivo text not null check (length(btrim(motivo)) between 1 and 300),
  baja_en timestamptz not null default now()
);

alter table public.cuentas_baja enable row level security;
revoke all on table public.cuentas_baja from public, anon, authenticated;
grant select on table public.cuentas_baja to service_role;

create or replace function privado.cuenta_activa(p_usuario uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_usuario is not null
    and exists (
      select 1
      from auth.users u
      where u.id = p_usuario
        and u.email_confirmed_at is not null
        and (u.banned_until is null or u.banned_until <= now())
    )
    and not exists (
      select 1 from public.usuarios_bloqueados b where b.usuario_id = p_usuario
    )
    and not exists (
      select 1 from public.cuentas_baja cb where cb.usuario_id = p_usuario
    );
$$;

create or replace function public.comentarios_de(
  p_tipo text,
  p_id uuid,
  p_limite int default 20,
  p_antes timestamptz default null
)
returns table (
  id uuid,
  autor text,
  es_organizacion boolean,
  texto text,
  creado_en timestamptz,
  es_mio boolean
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    c.id,
    case
      when pf.organizacion_id = d.dueno then org.nombre
      when pf.nombre_visible is not null and btrim(pf.nombre_visible) <> ''
        and position('@' in pf.nombre_visible) = 0 then btrim(pf.nombre_visible)
      else 'Vecino ' || upper(substr(md5(c.usuario_id::text), 1, 4))
    end,
    coalesce(pf.organizacion_id = d.dueno, false),
    c.texto,
    c.creado_en,
    coalesce(c.usuario_id = (select auth.uid()), false)
  from (select privado.objetivo_visible(p_tipo, p_id) as dueno) d
  join public.comentarios c on c.tipo = p_tipo and c.objetivo_id = p_id
  join public.organizaciones org on org.id = d.dueno
  left join public.perfiles pf on pf.id = c.usuario_id
  where not c.oculto
    and c.borrado_en is null
    and not exists (select 1 from public.usuarios_bloqueados ub where ub.usuario_id = c.usuario_id)
    and not exists (select 1 from public.cuentas_baja cb where cb.usuario_id = c.usuario_id)
    and (p_antes is null or c.creado_en < p_antes)
  order by c.creado_en desc, c.id desc
  limit least(greatest(coalesce(p_limite, 20), 1), 50);
$$;

create or replace function public.moderacion_bloquear(p_usuario uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_moderador text := privado.moderador_actual();
  v_motivo text := privado.motivo_moderacion(p_motivo);
begin
  perform 1 from auth.users where id = p_usuario for update;
  if not found then
    raise exception 'La cuenta no existe' using errcode = 'P0002';
  end if;
  if exists (select 1 from privado.moderadores where usuario_id = p_usuario) then
    raise exception 'No puedes bloquear a alguien del equipo' using errcode = '22023';
  end if;
  if exists (select 1 from public.cuentas_baja where usuario_id = p_usuario) then
    raise exception 'La cuenta ya causó baja' using errcode = 'P0001';
  end if;
  update auth.users set banned_until = 'infinity'::timestamptz where id = p_usuario;
  insert into public.usuarios_bloqueados (usuario_id, motivo, bloqueado_por)
  values (p_usuario, v_motivo, v_moderador)
  on conflict (usuario_id) do nothing;
  if not found then
    raise exception 'La cuenta ya está bloqueada' using errcode = 'P0001';
  end if;
  insert into public.acciones_moderacion (moderador, accion, objetivo_tabla, objetivo_id, motivo)
  values (v_moderador, 'bloquear_usuario', 'usuarios_bloqueados', p_usuario, v_motivo);
end;
$$;

create or replace function public.moderacion_desbloquear(p_usuario uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_moderador text := privado.moderador_actual();
begin
  perform 1 from auth.users where id = p_usuario for update;
  if exists (select 1 from privado.moderadores where usuario_id = p_usuario) then
    raise exception 'No puedes actuar sobre alguien del equipo' using errcode = '42501';
  end if;
  if exists (select 1 from public.cuentas_baja where usuario_id = p_usuario) then
    raise exception 'Una cuenta dada de baja no se reactiva desde moderación' using errcode = '42501';
  end if;
  delete from public.usuarios_bloqueados where usuario_id = p_usuario;
  if not found then
    raise exception 'La cuenta no está bloqueada' using errcode = 'P0001';
  end if;
  update auth.users set banned_until = null where id = p_usuario;
  insert into public.acciones_moderacion (moderador, accion, objetivo_tabla, objetivo_id)
  values (v_moderador, 'desbloquear_usuario', 'usuarios_bloqueados', p_usuario);
end;
$$;

-- La transición normal de una inscripción confirmada no permite rechazarla.
-- La excepción exige titular y anonimización en una operación de la base.
create or replace function privado.al_cambiar_estado_inscripcion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.estado = old.estado then return new; end if;
  if not (
    (old.estado = 'pendiente' and new.estado in ('confirmada', 'rechazada'))
    or (old.estado = 'confirmada' and new.estado in ('asistio', 'no_asistio'))
    or (old.estado = 'confirmada' and new.estado = 'rechazada'
      and new.usuario_id = old.usuario_id
      and new.nombre_contacto = 'Cuenta dada de baja'
      and new.contacto = 'No disponible'
      and old.usuario_id = auth.uid())
  ) then
    raise exception 'Cambio de estado no permitido' using errcode = '23514';
  end if;
  return new;
end;
$$;

create function public.dar_de_baja_mi_cuenta(
  p_confirmacion text,
  p_motivo text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_perfil public.perfiles;
  v_motivo text := coalesce(nullif(btrim(p_motivo), ''), 'Baja solicitada por la persona');
begin
  if not privado.cuenta_activa(v_uid) then
    raise exception 'Necesitas una cuenta activa y confirmada' using errcode = '42501';
  end if;
  if upper(btrim(coalesce(p_confirmacion, ''))) <> 'ELIMINAR' then
    raise exception 'Escribe ELIMINAR para confirmar la baja' using errcode = '22023';
  end if;
  if length(v_motivo) > 300 then
    raise exception 'El motivo no puede pasar de 300 caracteres' using errcode = '22023';
  end if;
  if exists (select 1 from auth.users where id = v_uid and email like '%@demo.agora.test') then
    raise exception 'Las cuentas de demostración no se dan de baja desde la app' using errcode = '42501';
  end if;
  if exists (select 1 from privado.moderadores where usuario_id = v_uid) then
    raise exception 'Las cuentas del equipo de moderación las gestiona administración' using errcode = '42501';
  end if;

  perform 1 from auth.users where id = v_uid for update;
  select * into v_perfil from public.perfiles where id = v_uid for update;

  if v_perfil.rol = 'fundacion' and v_perfil.organizacion_id is not null then
    if exists (
      select 1 from public.solicitudes
      where organizacion_id = v_perfil.organizacion_id
        and estado in ('borrador', 'publicada')
    ) or exists (
      select 1
      from public.pedidos p
      join public.solicitudes s on s.id = p.solicitud_id
      where s.organizacion_id = v_perfil.organizacion_id
        and p.estado in ('preparando', 'listo', 'recogido')
    ) or exists (
      select 1 from public.jornadas
      where organizacion_id = v_perfil.organizacion_id
        and inicia_en > now()
    ) then
      raise exception 'Tu fundación tiene solicitudes, pedidos o jornadas abiertas. Ciérralas o escribe al canal ARCO antes de dar de baja tu cuenta.'
        using errcode = 'P0001';
    end if;
  elsif v_perfil.rol = 'tienda' and v_perfil.organizacion_id is not null then
    if exists (
      select 1 from public.solicitudes
      where tienda_id = v_perfil.organizacion_id
        and estado in ('borrador', 'publicada')
    ) or exists (
      select 1 from public.pedidos
      where tienda_id = v_perfil.organizacion_id
        and estado in ('preparando', 'listo', 'recogido')
    ) then
      raise exception 'Tu tienda tiene solicitudes o pedidos abiertos. Termínalos o escribe al canal ARCO antes de dar de baja tu cuenta.'
        using errcode = 'P0001';
    end if;
  end if;

  -- Actualizar filas en public.* antes de insertar en cuentas_baja para respetar el trigger de cuenta activa.
  update public.solicitudes_alta
  set estado = 'rechazada',
      motivo = 'Cerrada por baja de la cuenta',
      resuelta_en = now(),
      resuelta_por = 'baja_propia'
  where usuario_id = v_uid and estado = 'pendiente';

  -- La solicitud queda para auditoría, sin datos de contacto consultables.
  update public.solicitudes_alta
  set nombre_contacto = 'Cuenta dada de baja',
      telefono = '0000000000',
      ciudad = 'No disponible'
  where usuario_id = v_uid;

  -- Las jornadas futuras liberan el cupo. El historial conserva el estado,
  -- pero no el nombre ni el medio de contacto de la persona.
  update public.inscripciones_jornada i
  set estado = case when j.inicia_en > now() and i.estado in ('pendiente', 'confirmada')
                    then 'rechazada'::public.inscripcion_estado else i.estado end,
      nombre_contacto = 'Cuenta dada de baja',
      contacto = 'No disponible'
  from public.jornadas j
  where i.jornada_id = j.id and i.usuario_id = v_uid;

  update public.comentarios
  set oculto = true,
      oculto_en = coalesce(oculto_en, now())
  where usuario_id = v_uid and not oculto;

  update public.perfiles
  set nombre_visible = null
  where id = v_uid;

  if v_perfil.organizacion_id is not null and not exists (
    select 1
    from public.perfiles p
    where p.organizacion_id = v_perfil.organizacion_id
      and p.id <> v_uid
      and privado.cuenta_activa(p.id)
  ) then
    update public.organizaciones
    set suspendida = true
    where id = v_perfil.organizacion_id and not suspendida;
  end if;

  insert into public.cuentas_baja (usuario_id, motivo, baja_en)
  values (v_uid, v_motivo, now());

  update auth.users
  set banned_until = 'infinity'::timestamptz
  where id = v_uid;
end;
$$;

revoke all on function public.dar_de_baja_mi_cuenta(text, text) from public, anon;
grant execute on function public.dar_de_baja_mi_cuenta(text, text) to authenticated;
