-- AGO-35: panel de moderación para el equipo (#/moderacion en la web).
--   * privado.moderadores: cuentas de Auth que moderan. Solo la llena service_role
--     (ver supabase/MODERACION.md). No hay rol nuevo en perfiles: un moderador es una
--     cuenta cualquiera que además está en esta tabla.
--   * Altas: public.moderacion_pendientes, moderacion_aprobar y moderacion_rechazar
--     llaman a public.aprobar_alta y public.rechazar_alta, que siguen solo para
--     service_role. El nombre del moderador es el correo de su cuenta.
--   * Comentarios: public.moderacion_comentarios lista los que tienen reportes abiertos;
--     public.moderacion_comentario los oculta, restaura o borra y cierra sus reportes.
--   * Bloqueos: public.moderacion_bloqueados, moderacion_bloquear y moderacion_desbloquear.
--   * Todo es security definer con search_path vacío, EXECUTE solo para authenticated,
--     y cada función rechaza (42501) a quien no es moderador. Cada acción queda en
--     acciones_moderacion.
-- Códigos: 42501 sin permiso, 23514 motivo inválido, 22023 acción inválida,
-- P0002 no existe, P0001 estado (ya resuelto, ya bloqueado, etc.).

create table privado.moderadores (
  usuario_id uuid primary key references auth.users (id) on delete cascade,
  creado_en timestamptz not null default now()
);

comment on table privado.moderadores is
  'Cuentas del equipo que usan el panel de moderación. Solo service_role la escribe.';

alter table privado.moderadores enable row level security;
revoke all on privado.moderadores from public, anon, authenticated;
grant select, insert, delete on privado.moderadores to service_role;

-- Apoyo (privado) -----------------------------------------------------------------

-- Correo de quien llama si es moderador; si no, error 42501.
create function privado.moderador_actual()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_correo text;
begin
  select lower(u.email) into v_correo
  from privado.moderadores m
  join auth.users u on u.id = m.usuario_id
  where m.usuario_id = (select auth.uid());
  if v_correo is null then
    raise exception 'Solo el equipo de moderación tiene acceso' using errcode = '42501';
  end if;
  return v_correo;
end;
$$;

-- Motivo recortado de 5 a 500 caracteres (misma regla que rechazar_alta).
create function privado.motivo_moderacion(p_motivo text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := btrim(p_motivo);
begin
  if v is null or length(v) not between 5 and 500 then
    raise exception 'Escribe un motivo de 5 a 500 caracteres' using errcode = '23514';
  end if;
  return v;
end;
$$;

revoke all on function privado.moderador_actual() from public, anon, authenticated;
revoke all on function privado.motivo_moderacion(text) from public, anon, authenticated;

-- Altas ---------------------------------------------------------------------------

create function public.moderacion_pendientes()
returns table (
  id uuid,
  rol text,
  org_nombre text,
  org_categoria text,
  nombre_contacto text,
  telefono text,
  ciudad text,
  rfc text,
  enlace text,
  org_descripcion text,
  correo text,
  creada_en timestamptz,
  rechazos_previos int
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform privado.moderador_actual();
  return query
  select s.id, s.rol::text, s.org_nombre, s.org_categoria::text, s.nombre_contacto, s.telefono, s.ciudad,
         s.rfc, s.enlace, s.org_descripcion, u.email::text, s.creada_en,
         (select count(*)::int from public.solicitudes_alta r
          where r.usuario_id = s.usuario_id and r.estado = 'rechazada')
  from public.solicitudes_alta s
  join auth.users u on u.id = s.usuario_id
  where s.estado = 'pendiente'
  order by s.creada_en, s.id;
end;
$$;

create function public.moderacion_aprobar(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.aprobar_alta(p_id, privado.moderador_actual());
end;
$$;

create function public.moderacion_rechazar(p_id uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.rechazar_alta(p_id, p_motivo, privado.moderador_actual());
end;
$$;

-- Comentarios reportados ---------------------------------------------------------

-- Comentarios no borrados con al menos un reporte abierto (incluye los ocultados
-- solos por 3 reportes). Al resolverlos sus reportes se cierran y salen de la lista.
create function public.moderacion_comentarios()
returns table (
  id uuid,
  tipo text,
  objetivo_id uuid,
  texto text,
  creado_en timestamptz,
  oculto boolean,
  autor_id uuid,
  autor_correo text,
  autor_bloqueado boolean,
  reportes int,
  motivos text[]
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform privado.moderador_actual();
  return query
  select c.id, c.tipo, c.objetivo_id, c.texto, c.creado_en, c.oculto, c.usuario_id, u.email::text,
         exists (select 1 from public.usuarios_bloqueados b where b.usuario_id = c.usuario_id),
         count(r.*)::int,
         array_agg(r.motivo order by r.creado_en, r.usuario_id)
  from public.comentarios c
  join auth.users u on u.id = c.usuario_id
  join public.reportes_comentario r on r.comentario_id = c.id and r.estado = 'abierto'
  where c.borrado_en is null
  group by c.id, u.email
  order by c.oculto desc, count(r.*) desc, c.creado_en;
end;
$$;

create function public.moderacion_comentario(p_id uuid, p_accion text, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_moderador text := privado.moderador_actual();
  v_motivo text;
  v_c public.comentarios;
begin
  if p_accion is null or p_accion not in ('ocultar', 'restaurar', 'borrar') then
    raise exception 'Elige ocultar, restaurar o borrar' using errcode = '22023';
  end if;
  v_motivo := privado.motivo_moderacion(p_motivo);
  select * into v_c from public.comentarios where id = p_id for update;
  if not found then
    raise exception 'El comentario no existe' using errcode = 'P0002';
  end if;
  if v_c.borrado_en is not null then
    raise exception 'El comentario ya fue borrado' using errcode = 'P0001';
  end if;

  if p_accion = 'ocultar' then
    update public.comentarios set oculto = true, oculto_en = coalesce(oculto_en, now()) where id = p_id;
    update public.reportes_comentario set estado = 'atendido' where comentario_id = p_id and estado = 'abierto';
  elsif p_accion = 'restaurar' then
    -- Los reportes quedan descartados para que no vuelva a ocultarse solo por ellos.
    update public.comentarios set oculto = false, oculto_en = null where id = p_id;
    update public.reportes_comentario set estado = 'descartado' where comentario_id = p_id and estado = 'abierto';
  else
    update public.comentarios set borrado_en = now(), borrado_por = (select auth.uid()) where id = p_id;
    update public.reportes_comentario set estado = 'atendido' where comentario_id = p_id and estado = 'abierto';
  end if;

  insert into public.acciones_moderacion (moderador, accion, objetivo_tabla, objetivo_id, motivo)
  values (v_moderador, p_accion || '_comentario', 'comentarios', p_id, v_motivo);
end;
$$;

-- Bloqueos ------------------------------------------------------------------------

create function public.moderacion_bloqueados()
returns table (
  usuario_id uuid,
  correo text,
  motivo text,
  bloqueado_por text,
  creado_en timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform privado.moderador_actual();
  return query
  select b.usuario_id, u.email::text, b.motivo, b.bloqueado_por, b.creado_en
  from public.usuarios_bloqueados b
  join auth.users u on u.id = b.usuario_id
  order by b.creado_en desc, b.usuario_id;
end;
$$;

create function public.moderacion_bloquear(p_usuario uuid, p_motivo text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_moderador text := privado.moderador_actual();
  v_motivo text := privado.motivo_moderacion(p_motivo);
begin
  if not exists (select 1 from auth.users where id = p_usuario) then
    raise exception 'La cuenta no existe' using errcode = 'P0002';
  end if;
  if exists (select 1 from privado.moderadores where usuario_id = p_usuario) then
    raise exception 'No puedes bloquear a alguien del equipo' using errcode = '22023';
  end if;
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

create function public.moderacion_desbloquear(p_usuario uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_moderador text := privado.moderador_actual();
begin
  delete from public.usuarios_bloqueados where usuario_id = p_usuario;
  if not found then
    raise exception 'La cuenta no está bloqueada' using errcode = 'P0001';
  end if;
  insert into public.acciones_moderacion (moderador, accion, objetivo_tabla, objetivo_id)
  values (v_moderador, 'desbloquear_usuario', 'usuarios_bloqueados', p_usuario);
end;
$$;

-- Privilegios ---------------------------------------------------------------------

revoke all on function public.moderacion_pendientes() from public, anon, authenticated;
revoke all on function public.moderacion_aprobar(uuid) from public, anon, authenticated;
revoke all on function public.moderacion_rechazar(uuid, text) from public, anon, authenticated;
revoke all on function public.moderacion_comentarios() from public, anon, authenticated;
revoke all on function public.moderacion_comentario(uuid, text, text) from public, anon, authenticated;
revoke all on function public.moderacion_bloqueados() from public, anon, authenticated;
revoke all on function public.moderacion_bloquear(uuid, text) from public, anon, authenticated;
revoke all on function public.moderacion_desbloquear(uuid) from public, anon, authenticated;

grant execute on function public.moderacion_pendientes() to authenticated;
grant execute on function public.moderacion_aprobar(uuid) to authenticated;
grant execute on function public.moderacion_rechazar(uuid, text) to authenticated;
grant execute on function public.moderacion_comentarios() to authenticated;
grant execute on function public.moderacion_comentario(uuid, text, text) to authenticated;
grant execute on function public.moderacion_bloqueados() to authenticated;
grant execute on function public.moderacion_bloquear(uuid, text) to authenticated;
grant execute on function public.moderacion_desbloquear(uuid) to authenticated;
