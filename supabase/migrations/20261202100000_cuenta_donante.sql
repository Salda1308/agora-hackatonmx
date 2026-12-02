-- AGO-75 B: cuenta confirmada y pagos propios. Los pagos históricos sin cuenta
-- no se atribuyen a una persona inventada y conservan su historial.
create function privado.cuenta_activa(p_usuario uuid)
returns boolean language sql stable security definer set search_path='' as $$
select p_usuario is not null and exists (
 select 1 from auth.users u where u.id=p_usuario and u.email_confirmed_at is not null
 and (u.banned_until is null or u.banned_until<=now())
) and not exists(select 1 from public.usuarios_bloqueados b where b.usuario_id=p_usuario);
$$;
revoke all on function privado.cuenta_activa(uuid) from public,anon;
grant execute on function privado.cuenta_activa(uuid) to authenticated,service_role;

create function privado.crear_donante_confirmado()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.email_confirmed_at is not null then
  insert into public.perfiles(id,rol,nombre_visible) values(new.id,'donante','Donante')
  on conflict(id) do nothing;
 end if;
 return new;
end $$;
revoke all on function privado.crear_donante_confirmado() from public,anon,authenticated;
create trigger cuenta_donante_confirmado after insert or update of email_confirmed_at on auth.users
for each row execute function privado.crear_donante_confirmado();
insert into public.perfiles(id,rol,nombre_visible)
select id,'donante','Donante' from auth.users where email_confirmed_at is not null
on conflict(id) do nothing;

alter table public.pagos add column donante_id uuid references auth.users(id);
create index pagos_donante_idx on public.pagos(donante_id,creado_en desc);
create function privado.validar_donante_pago()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform 1 from auth.users where id=new.donante_id for share;
 if not privado.cuenta_activa(new.donante_id) or not exists (
   select 1 from public.perfiles where id=new.donante_id and rol='donante'
 ) then
   raise exception 'Necesitas una cuenta donante activa y confirmada' using errcode='42501';
 end if;
 return new;
end $$;
revoke all on function privado.validar_donante_pago() from public,anon,authenticated;
create trigger pagos_donante_activo before insert on public.pagos
for each row execute function privado.validar_donante_pago();
-- Ni UUID de donante, metadata ni datos personales del proveedor para organizaciones.
revoke select on public.pagos from authenticated;
grant select(id,num_ref,solicitud_id,tienda_id,monto_centavos,metodo,estado,creado_en,pagado_en)
 on public.pagos to authenticated;
create policy "pagos: donante lee los propios" on public.pagos for select to authenticated
 using(donante_id=auth.uid() and privado.cuenta_activa(auth.uid()));
create function public.mis_donaciones()
returns table(id uuid,solicitud_id uuid,solicitud_titulo text,folio text,estado public.pago_estado,
 monto_centavos integer,creado_en timestamptz,pagado_en timestamptz,articulos jsonb)
language sql stable security definer set search_path='' as $$
select p.id,p.solicitud_id,s.titulo,p.num_ref::text,p.estado,p.monto_centavos,p.creado_en,p.pagado_en,
 coalesce((select jsonb_agg(jsonb_build_object('nombre',sa.nombre,'unidades',pa.unidades,
 'precio_centavos',sa.precio_centavos) order by sa.nombre) from public.pago_articulos pa
 join public.solicitud_articulos sa on sa.id=pa.solicitud_articulo_id where pa.pago_id=p.id),'[]'::jsonb)
from public.pagos p join public.solicitudes s on s.id=p.solicitud_id
where p.donante_id=auth.uid() and privado.cuenta_activa(auth.uid())
order by p.creado_en desc limit 100;
$$;
revoke all on function public.mis_donaciones() from public,anon;
grant execute on function public.mis_donaciones() to authenticated;

alter table public.inscripciones_jornada add column usuario_id uuid references auth.users(id);
create index inscripciones_usuario_idx on public.inscripciones_jornada(usuario_id,jornada_id);
create policy "inscripciones: titular lee las propias" on public.inscripciones_jornada for select to authenticated
using(usuario_id=auth.uid() and privado.cuenta_activa(auth.uid()));

create or replace function public.solicitar_alta(
  p_rol text,
  p_nombre_contacto text,
  p_telefono text,
  p_ciudad text,
  p_org_nombre text default null,
  p_org_categoria text default null,
  p_org_descripcion text default null,
  p_rfc text default null,
  p_enlace text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_yo uuid := (select auth.uid());
  v_correo text;
  v_confirmado boolean;
  v_rol public.usuario_rol;
  v_contacto text;
  v_telefono text;
  v_ciudad text;
  v_org text;
  v_categoria public.fundacion_categoria;
  v_descripcion text;
  v_rfc text;
  v_enlace text;
  v_host text;
  v_id uuid;
  v_restriccion text;
begin
  -- Cuenta ---------------------------------------------------------------------------
  if v_yo is null then
    raise exception 'Inicia sesión primero' using errcode = '42501';
  end if;
  select lower(email), email_confirmed_at is not null into v_correo, v_confirmado
    from auth.users where id = v_yo;
  if not coalesce(v_confirmado, false) then
    raise exception 'Confirma tu correo primero' using errcode = '42501';
  end if;
  if v_correo like '%@demo.agora.test' then
    raise exception 'Las cuentas demo no pueden solicitar alta' using errcode = '42501';
  end if;
  if split_part(v_correo, '@', 2) in (
    'mailinator.com', 'guerrillamail.com', 'guerrillamail.net', 'sharklasers.com', '10minutemail.com',
    'tempmail.com', 'temp-mail.org', 'yopmail.com', 'trashmail.com', 'getnada.com', 'maildrop.cc',
    'dispostable.com', 'throwawaymail.com', 'fakeinbox.com', 'mailnesia.com', 'moakt.com',
    'tempmail.net', 'emailondeck.com', 'mintemail.com', 'mohmal.com') then
    raise exception 'Usa un correo permanente, no uno desechable' using errcode = '42501';
  end if;
  if not privado.cuenta_activa(v_yo) then
    raise exception 'Cuenta inhabilitada' using errcode='42501';
  end if;
  if exists (select 1 from public.perfiles where id = v_yo and rol <> 'donante') then
    raise exception 'Tu cuenta ya tiene un perfil' using errcode = '42501';
  end if;

  -- Una solicitud a la vez por usuario (también ordena los contadores de abajo).
  perform pg_advisory_xact_lock(hashtextextended('solicitar_alta:' || v_yo::text, 0));

  if (select count(*) from public.solicitudes_alta
      where usuario_id = v_yo and estado = 'rechazada') >= 3 then
    raise exception 'Alcanzaste el máximo de solicitudes rechazadas. Escribe al equipo.' using errcode = '42501';
  end if;
  if (select count(*) from public.solicitudes_alta
      where usuario_id = v_yo and creada_en > now() - interval '24 hours') >= 3 then
    raise exception 'Demasiados envíos. Intenta de nuevo mañana.' using errcode = '42501';
  end if;
  if exists (select 1 from public.solicitudes_alta where usuario_id = v_yo and estado = 'pendiente') then
    raise exception 'Ya tienes una solicitud en revisión' using errcode = '23505';
  end if;

  -- Rol y combinación de campos --------------------------------------------------------
  if p_rol is null or p_rol not in ('fundacion', 'tienda') then
    raise exception 'Elige fundación o tienda' using errcode = '22023';
  end if;
  v_rol := p_rol::public.usuario_rol;

  v_contacto := privado.texto_limpio(p_nombre_contacto, 'El nombre de contacto', 120);
  v_ciudad := privado.texto_limpio(p_ciudad, 'La ciudad', 80);
  v_org := privado.texto_limpio(p_org_nombre, 'El nombre de la organización', 120);
  v_descripcion := privado.texto_limpio(p_org_descripcion, 'La descripción', 1000, true);
  v_rfc := nullif(upper(regexp_replace(coalesce(p_rfc, ''), '[[:space:]-]', '', 'g')), '');
  v_enlace := privado.texto_limpio(p_enlace, 'El enlace', 300);

  if v_rol = 'tienda' and nullif(btrim(p_org_categoria), '') is not null then
    raise exception 'La categoría solo aplica a fundaciones' using errcode = '22023';
  end if;

  -- Datos comunes -------------------------------------------------------------------
  if v_contacto is null or length(v_contacto) < 2 then
    raise exception 'Escribe el nombre de contacto' using errcode = '23514';
  end if;
  if privado.tiene_url(v_contacto) then
    raise exception 'El nombre no puede llevar direcciones web' using errcode = '23514';
  end if;
  v_telefono := privado.normalizar_telefono(p_telefono);
  if v_ciudad is null or length(v_ciudad) < 2 then
    raise exception 'Escribe la ciudad' using errcode = '23514';
  end if;

  -- Organización (fundación y tienda) --------------------------------------------------
  if v_rol in ('fundacion', 'tienda') then
    if v_org is null or length(v_org) < 3 or length(privado.normalizar_nombre(v_org)) < 2 then
      raise exception 'Escribe el nombre de la organización' using errcode = '23514';
    end if;
    if privado.tiene_url(v_org) then
      raise exception 'El nombre no puede llevar direcciones web' using errcode = '23514';
    end if;
    if exists (select 1 from public.organizaciones
               where privado.normalizar_nombre(nombre) = privado.normalizar_nombre(v_org))
       or exists (select 1 from public.solicitudes_alta
                  where estado = 'pendiente' and org_nombre is not null
                    and privado.normalizar_nombre(org_nombre) = privado.normalizar_nombre(v_org)) then
      raise exception 'Ya existe una organización con ese nombre' using errcode = '23505';
    end if;
  end if;

  if v_rol = 'fundacion' then
    if nullif(btrim(p_org_categoria), '') is null
       or btrim(p_org_categoria) not in ('albergue', 'asilo', 'refugio_animales', 'colectivo_busqueda') then
      raise exception 'Elige una categoría válida' using errcode = '23514';
    end if;
    v_categoria := btrim(p_org_categoria)::public.fundacion_categoria;
    if v_descripcion is null or length(v_descripcion) < 40 then
      raise exception 'La descripción necesita al menos 40 caracteres' using errcode = '23514';
    end if;
    if v_enlace is null then
      raise exception 'Agrega un enlace verificable (sitio o red social)' using errcode = '23514';
    end if;
  end if;

  if v_rol = 'tienda' and v_rfc is null then
    raise exception 'El RFC es obligatorio para tiendas' using errcode = '23514';
  end if;

  if v_rfc is not null then
    if v_rfc !~ '^[A-ZÑ&]{3,4}[0-9]{6}[A-Z0-9]{3}$' then
      raise exception 'El RFC no tiene un formato válido' using errcode = '23514';
    end if;
    if exists (select 1 from public.tiendas_cobro where rfc = v_rfc)
       or exists (select 1 from public.solicitudes_alta
                  where rfc = v_rfc and estado in ('pendiente', 'aprobada')) then
      raise exception 'Ese RFC ya está registrado' using errcode = '23505';
    end if;
  end if;

  if v_enlace is not null then
    if v_enlace !~* '^https://[a-z0-9.-]+\.[a-z]{2,}(:[0-9]+)?([/?#][^[:space:]]*)?$' then
      raise exception 'El enlace debe empezar con https:// y ser una dirección válida' using errcode = '23514';
    end if;
    v_host := regexp_replace(lower(substring(v_enlace from '^https://([^/?#:]+)')), '^www\.', '');
    if v_host in ('bit.ly', 'bitly.com', 'tinyurl.com', 't.co', 'goo.gl', 'ow.ly', 'is.gd', 'buff.ly',
                  'rebrand.ly', 'cutt.ly', 'shorturl.at', 'tiny.cc', 'rb.gy', 's.id', 't.ly', 'lnkd.in') then
      raise exception 'Usa el enlace completo, sin acortadores' using errcode = '23514';
    end if;
  end if;

  -- Un teléfono, una cuenta.
  if exists (select 1 from public.solicitudes_alta
             where telefono = v_telefono and estado in ('pendiente', 'aprobada')) then
    raise exception 'Ese teléfono ya está registrado' using errcode = '23505';
  end if;

  begin
    insert into public.solicitudes_alta (usuario_id, rol, nombre_contacto, telefono, ciudad, org_nombre,
      org_categoria, org_descripcion, rfc, enlace, creada_en)
    values (v_yo, v_rol, v_contacto, v_telefono, v_ciudad, v_org, v_categoria, v_descripcion, v_rfc, v_enlace,
            clock_timestamp())
    returning id into v_id;
  exception when unique_violation then
    -- Carrera entre dos cuentas: los índices únicos son la última defensa.
    get stacked diagnostics v_restriccion = constraint_name;
    raise exception '%', case v_restriccion
      when 'solicitudes_alta_telefono_unico' then 'Ese teléfono ya está registrado'
      when 'solicitudes_alta_rfc_unico' then 'Ese RFC ya está registrado'
      when 'solicitudes_alta_org_pendiente_unica' then 'Ya existe una organización con ese nombre'
      else 'Ya tienes una solicitud en revisión' end
      using errcode = '23505';
  end;

  return v_id;
end;
$$;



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
  if v_moderador is null or v_moderador = '' then
    raise exception 'Indica quién modera' using errcode = '23514';
  end if;
  select * into v_s from public.solicitudes_alta where id = p_id for update;
  if v_s.id is null or v_s.estado <> 'pendiente' then
    raise exception 'La solicitud no está pendiente' using errcode = 'P0001';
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
    set estado = 'aprobada', resuelta_en = now(), resuelta_por = v_moderador
    where id = p_id;

  insert into public.acciones_moderacion (moderador, accion, objetivo_tabla, objetivo_id)
  values (v_moderador, 'aprobar_alta', 'solicitudes_alta', p_id);
end;
$$;


create or replace function public.inscribirse_jornada(
  p_jornada uuid,
  p_nombre_contacto text,
  p_contacto text,
  p_asistentes integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_contacto text := regexp_replace(lower(trim(p_contacto)), '\s', '', 'g');
  v_del_contacto integer;
begin
  if not privado.cuenta_activa(auth.uid()) then
    raise exception 'Necesitas una cuenta activa con correo confirmado' using errcode='42501';
  end if;
  if not privado.jornada_publica(p_jornada) then
    raise exception 'La jornada no está disponible' using errcode = '42501';
  end if;
  if p_asistentes > 4 then
    raise exception 'Máximo 4 asistentes por inscripción' using errcode = '22023';
  end if;
  -- Serializa las inscripciones de la jornada antes de contar por contacto.
  perform 1 from public.jornadas where id = p_jornada for update;
  if exists (select 1 from public.jornadas where id = p_jornada and inicia_en <= now()) then
    raise exception 'La jornada ya empezó' using errcode = '22023';
  end if;
  select coalesce(sum(asistentes), 0) into v_del_contacto
    from public.inscripciones_jornada
    where jornada_id = p_jornada
      and estado not in ('rechazada', 'no_asistio')
      and regexp_replace(lower(trim(contacto)), '\s', '', 'g') = v_contacto;
  if (select coalesce(sum(asistentes),0) from public.inscripciones_jornada
      where jornada_id=p_jornada and usuario_id=auth.uid() and estado not in ('rechazada','no_asistio'))
      + p_asistentes > 4 then
    raise exception 'Máximo 4 asistentes por cuenta y jornada' using errcode='22023';
  end if;
  if v_del_contacto + p_asistentes > 4 then
    raise exception 'Este contacto ya inscribió el máximo de asistentes' using errcode = '22023';
  end if;

  insert into public.inscripciones_jornada (jornada_id, nombre_contacto, contacto, asistentes, usuario_id)
  values (p_jornada, trim(p_nombre_contacto), trim(p_contacto), p_asistentes, auth.uid())
  returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.consultar_inscripcion(p_inscripcion uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', i.id,
    'estado', i.estado,
    'asistentes', i.asistentes,
    'jornada', jsonb_build_object(
      'id', j.id, 'titulo', j.titulo, 'inicia_en', j.inicia_en, 'termina_en', j.termina_en,
      'organizacion', o.nombre
    ),
    'constancia', case when i.estado = 'asistio' then jsonb_build_object(
      'folio', upper(left(replace(i.id::text, '-', ''), 10)),
      'nombre', i.nombre_contacto,
      'asistentes', i.asistentes,
      'horas', round(extract(epoch from (j.termina_en - j.inicia_en)) / 3600.0, 1)
    ) end
  )
  from public.inscripciones_jornada i
  join public.jornadas j on j.id = i.jornada_id
  join public.organizaciones o on o.id = j.organizacion_id
  where i.id = p_inscripcion and i.usuario_id=auth.uid() and privado.cuenta_activa(auth.uid());
$$;


revoke all on function public.inscribirse_jornada(uuid,text,text,integer), public.consultar_inscripcion(uuid) from public,anon;
