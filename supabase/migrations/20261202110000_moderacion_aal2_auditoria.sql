-- AGO-75 D: MFA en base, contactos bajo demanda, registro de solo inserción y bloqueo global.
create or replace function privado.moderador_actual()
returns text language plpgsql stable security definer set search_path='' as $$
declare v_correo text;
begin
 if (auth.jwt()->>'aal') is distinct from 'aal2' then
  raise exception 'Moderación requiere MFA aal2' using errcode='42501';
 end if;
 select lower(u.email) into v_correo from privado.moderadores m join auth.users u on u.id=m.usuario_id
 where m.usuario_id=auth.uid() and privado.cuenta_activa(m.usuario_id);
 if v_correo is null then
  raise exception 'Solo el equipo de moderación tiene acceso' using errcode='42501';
 end if;
 return v_correo;
end $$;

create function public.moderacion_acceso()
returns boolean language plpgsql stable security definer set search_path='' as $$
begin
 -- Permite identificar a un miembro antes de configurar su segundo factor.
 return privado.cuenta_activa(auth.uid()) and exists(
  select 1 from privado.moderadores where usuario_id=auth.uid());
end $$;
revoke all on function public.moderacion_acceso() from public,anon;
grant execute on function public.moderacion_acceso() to authenticated;

create function privado.limitar_equipo_moderacion()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtextextended('agora:equipo_moderacion',0));
 if (select count(*) from privado.moderadores where usuario_id<>new.usuario_id)>=2 then
  raise exception 'El equipo admite como máximo dos moderadores' using errcode='23514';
 end if;
 if not privado.cuenta_activa(new.usuario_id) then
  raise exception 'La cuenta moderadora debe estar activa y confirmada' using errcode='42501';
 end if;
 return new;
end $$;
create trigger moderadores_lista_cerrada before insert or update on privado.moderadores
for each row execute function privado.limitar_equipo_moderacion();
revoke all on function privado.limitar_equipo_moderacion() from public,anon,authenticated;

alter table public.acciones_moderacion add column actor_id uuid references auth.users(id);
alter table public.solicitudes_alta add column resuelta_por_id uuid references auth.users(id);
create function privado.auditar_moderacion()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if tg_op <> 'INSERT' then
  raise exception 'El registro de moderación solo admite agregar' using errcode='42501';
 end if;
 if auth.uid() is not null then
  perform privado.moderador_actual();
  if new.actor_id is not null and new.actor_id<>auth.uid() then
   raise exception 'No puedes atribuir una acción a otra cuenta' using errcode='42501';
  end if;
  new.actor_id:=auth.uid();
 else
  if new.actor_id is null or not exists(select 1 from privado.moderadores where usuario_id=new.actor_id) then
   raise exception 'Indica la cuenta moderadora que actúa' using errcode='42501';
  end if;
 end if;
 return new;
end $$;
create trigger acciones_solo_agregar before insert or update or delete on public.acciones_moderacion
for each row execute function privado.auditar_moderacion();
create trigger acciones_sin_truncate before truncate on public.acciones_moderacion
for each statement execute function privado.auditar_moderacion();
revoke update,delete,truncate on public.acciones_moderacion from service_role,anon,authenticated;
revoke all on function privado.auditar_moderacion() from public,anon,authenticated;

create or replace function public.moderacion_pendientes()
returns table(id uuid,rol text,org_nombre text,org_categoria text,nombre_contacto text,
 telefono text,ciudad text,rfc text,enlace text,org_descripcion text,correo text,creada_en timestamptz,rechazos_previos int)
language plpgsql stable security definer set search_path='' as $$
begin
 perform privado.moderador_actual();
 return query select s.id,s.rol::text,s.org_nombre,s.org_categoria::text,
 null::text,null::text,null::text,null::text,s.enlace,s.org_descripcion,null::text,s.creada_en,
 (select count(*)::int from public.solicitudes_alta r where r.usuario_id=s.usuario_id and r.estado='rechazada')
 from public.solicitudes_alta s where s.estado='pendiente' and s.rol in ('fundacion','tienda')
 order by s.creada_en,s.id;
end $$;

create function public.moderacion_contacto(p_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_moderador text:=privado.moderador_actual(); v_datos jsonb;
begin
 select jsonb_build_object('nombre_contacto',s.nombre_contacto,'telefono',s.telefono,
 'ciudad',s.ciudad,'rfc',s.rfc,'correo',u.email)
 into v_datos from public.solicitudes_alta s join auth.users u on u.id=s.usuario_id
 where s.id=p_id and s.estado='pendiente';
 if v_datos is null then raise exception 'La solicitud no está pendiente' using errcode='P0002'; end if;
 insert into public.acciones_moderacion(moderador,accion,objetivo_tabla,objetivo_id,motivo)
 values(v_moderador,'consultar_contacto','solicitudes_alta',p_id,'Revisión de alta');
 return v_datos;
end $$;
revoke all on function public.moderacion_contacto(uuid) from public,anon;
grant execute on function public.moderacion_contacto(uuid) to authenticated;

-- Lista de bloqueos sin correo ni contacto. Se opera por UUID.
create or replace function public.moderacion_bloqueados()
returns table(usuario_id uuid,correo text,motivo text,bloqueado_por text,creado_en timestamptz)
language plpgsql stable security definer set search_path='' as $$
begin
 perform privado.moderador_actual();
 return query select b.usuario_id,null::text,b.motivo,b.bloqueado_por,b.creado_en
 from public.usuarios_bloqueados b order by b.creado_en desc,b.usuario_id;
end $$;
-- Comentarios no forman parte del núcleo contratado. Evitar otra vía de contacto sin auditar.
revoke execute on function public.moderacion_comentarios(), public.moderacion_comentario(uuid,text,text)
 from authenticated,anon,public,service_role;

create or replace function privado.mi_rol()
returns public.usuario_rol language sql stable security definer set search_path='' as $$
select rol from public.perfiles where id=auth.uid() and privado.cuenta_activa(auth.uid());
$$;
create or replace function privado.mi_organizacion()
returns uuid language sql stable security definer set search_path='' as $$
select organizacion_id from public.perfiles where id=auth.uid() and privado.cuenta_activa(auth.uid());
$$;

-- Defensa común también dentro de RPC SECURITY DEFINER. El JWT permanece válido
-- tras un bloqueo; se consulta el estado de cuenta en cada escritura.
create function privado.exigir_cuenta_activa()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is not null and not privado.cuenta_activa(auth.uid()) then
  raise exception 'Cuenta inhabilitada' using errcode='42501';
 end if;
 if tg_op='DELETE' then return old; end if;
 return new;
end $$;
revoke all on function privado.exigir_cuenta_activa() from public,anon,authenticated;
do $$ declare t record;
begin
 for t in select tablename from pg_tables where schemaname='public' and tablename<>'acciones_moderacion' loop
  execute format('create trigger cuenta_activa_antes_de_escribir before insert or update or delete on public.%I for each row execute function privado.exigir_cuenta_activa()',t.tablename);
  execute format('create policy cuenta_activa_restrictiva on public.%I as restrictive for all to authenticated using (privado.cuenta_activa(auth.uid())) with check (privado.cuenta_activa(auth.uid()))',t.tablename);
 end loop;
end $$;
create policy cuenta_activa_storage on storage.objects as restrictive for all to authenticated
using(privado.cuenta_activa(auth.uid())) with check(privado.cuenta_activa(auth.uid()));

create or replace function public.aprobar_alta(p_id uuid, p_moderador text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_s public.solicitudes_alta;
  v_moderador text := btrim(p_moderador);
  v_org uuid;
begin
  v_moderador := privado.moderador_actual();
  if v_moderador is null or v_moderador = '' then
    raise exception 'Indica quién modera' using errcode = '23514';
  end if;
  select * into v_s from public.solicitudes_alta where id = p_id for update;
  if v_s.id is null or v_s.estado <> 'pendiente' then
    raise exception 'La solicitud no está pendiente' using errcode = 'P0001';
  end if;
  if v_s.usuario_id=auth.uid() then
    raise exception 'No puedes revisar tu propia solicitud' using errcode='42501';
  end if;
  if not privado.cuenta_activa(v_s.usuario_id) then
    raise exception 'Cuenta solicitante inhabilitada' using errcode='42501';
  end if;
  if v_s.rol not in ('fundacion','tienda') then
    raise exception 'Solo se aprueban fundaciones y tiendas' using errcode='42501';
  end if;
  if exists (select 1 from public.perfiles where id = v_s.usuario_id and rol <> 'donante') then
    raise exception 'La cuenta ya tiene un perfil' using errcode = 'P0001';
  end if;

  if v_s.rol in ('fundacion', 'tienda') then
    if exists (select 1 from public.organizaciones
               where privado.normalizar_nombre(nombre) = privado.normalizar_nombre(v_s.org_nombre)) then
      raise exception 'Ya existe una organización con ese nombre' using errcode = '23505';
    end if;
    if v_s.rfc is not null and exists (select 1 from public.tiendas_cobro where rfc = v_s.rfc) then
      raise exception 'Ese RFC ya está registrado' using errcode = '23505';
    end if;
    insert into public.organizaciones (tipo, categoria, nombre, slug, descripcion, verificada, verificada_en)
    values (v_s.rol::text::public.organizacion_tipo, v_s.org_categoria, v_s.org_nombre,
            privado.slug_libre(v_s.org_nombre), v_s.org_descripcion, true, now())
    returning id into v_org;
    insert into public.acciones_moderacion (moderador, accion, objetivo_tabla, objetivo_id, motivo)
    values (v_moderador, 'verificar_organizacion', 'organizaciones', v_org, 'Alta aprobada ' || p_id::text);
  end if;

  insert into public.perfiles (id, rol, organizacion_id, nombre_visible)
  values (v_s.usuario_id, v_s.rol, v_org, 'Integrante')
  on conflict(id) do update set rol=excluded.rol, organizacion_id=excluded.organizacion_id, nombre_visible=excluded.nombre_visible;

  update public.solicitudes_alta
    set estado = 'aprobada', resuelta_en = now(), resuelta_por = v_moderador, resuelta_por_id=auth.uid()
    where id = p_id;

  insert into public.acciones_moderacion (moderador, accion, objetivo_tabla, objetivo_id)
  values (v_moderador, 'aprobar_alta', 'solicitudes_alta', p_id);
end;
$$;



create or replace function public.rechazar_alta(p_id uuid, p_motivo text, p_moderador text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_moderador text := btrim(p_moderador);
  v_motivo text := btrim(p_motivo);
begin
  v_moderador := privado.moderador_actual();
  if exists(select 1 from public.solicitudes_alta where id=p_id and usuario_id=auth.uid()) then
    raise exception 'No puedes revisar tu propia solicitud' using errcode='42501';
  end if;
  if v_moderador is null or v_moderador = '' then
    raise exception 'Indica quién modera' using errcode = '23514';
  end if;
  if v_motivo is null or length(v_motivo) not between 5 and 500 then
    raise exception 'Escribe un motivo de 5 a 500 caracteres' using errcode = '23514';
  end if;
  update public.solicitudes_alta
    set estado = 'rechazada', motivo = v_motivo, resuelta_en = now(), resuelta_por = v_moderador, resuelta_por_id=auth.uid()
    where id = p_id and estado = 'pendiente';
  if not found then
    raise exception 'La solicitud no está pendiente' using errcode = 'P0001';
  end if;
  insert into public.acciones_moderacion (moderador, accion, objetivo_tabla, objetivo_id, motivo)
  values (v_moderador, 'rechazar_alta', 'solicitudes_alta', p_id, v_motivo);
end;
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
  perform 1 from auth.users where id=p_usuario for update;
  if not found then
    raise exception 'La cuenta no existe' using errcode = 'P0002';
  end if;
  if exists (select 1 from privado.moderadores where usuario_id = p_usuario) then
    raise exception 'No puedes bloquear a alguien del equipo' using errcode = '22023';
  end if;
  update auth.users set banned_until='infinity'::timestamptz where id=p_usuario;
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
  perform 1 from auth.users where id=p_usuario for update;
  if exists(select 1 from privado.moderadores where usuario_id=p_usuario) then
    raise exception 'No puedes actuar sobre alguien del equipo' using errcode='42501';
  end if;
  delete from public.usuarios_bloqueados where usuario_id = p_usuario;
  if not found then
    raise exception 'La cuenta no está bloqueada' using errcode = 'P0001';
  end if;
  update auth.users set banned_until=null where id=p_usuario;
  insert into public.acciones_moderacion (moderador, accion, objetivo_tabla, objetivo_id)
  values (v_moderador, 'desbloquear_usuario', 'usuarios_bloqueados', p_usuario);
end;
$$;


revoke execute on function public.aprobar_alta(uuid,text), public.rechazar_alta(uuid,text,text) from service_role;
