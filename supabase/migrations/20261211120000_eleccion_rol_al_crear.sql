-- AGO-18 (P6): elegir rol al crear/confirmar cuenta y bloquear cambio desde donante.
-- Una cuenta recién confirmada nace sin fila en public.perfiles hasta elegir rol:
--   * "Solo quiero donar" llama a public.confirmar_rol_donante() y fija rol = 'donante'.
--   * "Fundación" o "Tienda" llama a public.solicitar_alta(...) y espera moderación.
-- Una vez que la cuenta tiene perfil (incluido 'donante'), no puede solicitar cambio de rol.

drop trigger if exists cuenta_donante_confirmado on auth.users;
drop function if exists privado.crear_donante_confirmado();

create or replace function public.confirmar_rol_donante()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_yo uuid := (select auth.uid());
  v_nombre text;
begin
  if v_yo is null then
    raise exception 'Inicia sesión primero' using errcode = '42501';
  end if;
  if exists (select 1 from privado.moderadores where usuario_id = v_yo) then
    raise exception 'Las cuentas del equipo no operan como donante' using errcode = '42501';
  end if;
  if not privado.cuenta_activa(v_yo) then
    raise exception 'Necesitas una cuenta activa con correo confirmado' using errcode = '42501';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('eleccion_rol:' || v_yo::text, 0));

  if exists (select 1 from public.perfiles where id = v_yo and rol = 'donante') then
    return;
  end if;
  if exists (select 1 from public.perfiles where id = v_yo) then
    raise exception 'Tu cuenta ya tiene un perfil' using errcode = '42501';
  end if;
  if exists (select 1 from public.solicitudes_alta
             where usuario_id = v_yo and estado in ('pendiente', 'aprobada')) then
    raise exception 'Ya tienes una solicitud de alta activa' using errcode = '42501';
  end if;

  select btrim(regexp_replace(coalesce(u.raw_user_meta_data->>'nombre_visible', ''), '\s+', ' ', 'g'))
    into v_nombre
    from auth.users u
   where u.id = v_yo;

  -- La metadata la escribe la persona: si el nombre parece correo, enlace o cuenta del
  -- equipo se usa "Donante" para no dejar la cuenta atascada en el error del disparador.
  if v_nombre is null or length(v_nombre) < 2 or length(v_nombre) > 80 or position('@' in v_nombre) > 0
     or privado.tiene_url(v_nombre)
     or privado.normalizar_nombre(normalize(v_nombre, NFKD))
        ~ '(agora|equipo|moderador|moderacion|soporte|admin)' then
    v_nombre := 'Donante';
  end if;

  insert into public.perfiles (id, rol, nombre_visible)
  values (v_yo, 'donante', v_nombre)
  on conflict (id) do nothing;
end;
$$;

revoke all on function public.confirmar_rol_donante() from public, anon, authenticated;
grant execute on function public.confirmar_rol_donante() to authenticated;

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
    raise exception 'Cuenta inhabilitada' using errcode = '42501';
  end if;

  -- Serializa la elección de rol y las solicitudes por usuario (misma llave que confirmar_rol_donante).
  perform pg_advisory_xact_lock(hashtextextended('eleccion_rol:' || v_yo::text, 0));

  if exists (select 1 from public.perfiles where id = v_yo) then
    raise exception 'Tu cuenta ya tiene un perfil y no puede cambiar de rol' using errcode = '42501';
  end if;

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

revoke all on function public.solicitar_alta(text, text, text, text, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.solicitar_alta(text, text, text, text, text, text, text, text, text)
  to authenticated;

-- aprobar_alta: tampoco aprueba a una cuenta que ya tenga perfil, aunque sea donante.
-- Igual que solicitar_alta y confirmar_rol_donante: cada cuenta elige un solo rol.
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
  if exists (select 1 from public.perfiles where id = v_s.usuario_id) then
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
