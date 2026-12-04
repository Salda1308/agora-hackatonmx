-- AGO-75 A: la fundación recoge directamente. Migración nueva.
-- Antes de aplicar, retirar objetos y bucket mediante la API de Storage.
do $$ begin
  if exists (select 1 from storage.objects where bucket_id = 'entregas') then
    raise exception 'Vacía el bucket entregas con la API de Storage antes de aplicar AGO-75';
  end if;
  if exists (select 1 from storage.buckets where id = 'entregas') then
    raise exception 'Retira el bucket entregas con la API de Storage antes de aplicar AGO-75';
  end if;
end $$;
drop policy "T10 repartidor sube la foto de su entrega" on storage.objects;
drop policy "T10 fotos de entrega para repartidor y receptora" on storage.objects;
drop trigger pedidos_crear_tarea on public.pedidos;
drop function public.confirmar_recogida(uuid, text);
drop function public.pedidos_de_mi_tienda();
drop function public.tomar_tarea(uuid);
drop function public.liberar_tarea(uuid);
drop function public.tareas_disponibles();
drop function public.mi_tarea();
drop function public.mi_nivel_repartidor();
drop function public.alta_repartidor(text);
drop function public.registrar_entrega(uuid, text);
drop function public.mi_entrega();
drop function public.entregas_de_mi_fundacion();
drop function public.confirmar_entrega(uuid, text);
drop function privado.puedo_subir_foto_entrega(text);
drop function privado.foto_entrega_visible(text);
drop table privado.codigos_entrega;
drop table privado.intentos_recogida;
drop table public.eventos_tarea;
drop table public.entregas;
drop table public.tareas;
drop function privado.crear_tarea_de_pedido();
drop function privado.evento_de_tarea();
drop function privado.registrar_evento(uuid, public.evento_tarea_tipo);
drop function privado.tarea_visible_para_mi(uuid);
drop function privado.limite_repartidor(uuid);
drop type public.evento_tarea_tipo;
drop type public.tarea_estado;
drop type public.tarea_modalidad;

-- Conserva las cuentas históricas sin privilegios operativos del rol retirado.
alter type public.usuario_rol rename value 'repartidor' to 'donante';
update public.solicitudes_alta set estado = 'rechazada',
  motivo = 'Rol retirado: la fundación recoge directamente',
  resuelta_en = now(), resuelta_por = 'AGO-75 migración'
where rol = 'donante' and estado = 'pendiente';
alter table public.solicitudes_alta drop constraint solicitudes_alta_repartidor_check;

create table privado.intentos_recogida (
  pedido_id uuid primary key references public.pedidos(id),
  intentos_fallidos smallint not null default 0 check (intentos_fallidos between 0 and 5),
  bloqueada_en timestamptz
);
alter table privado.intentos_recogida enable row level security;
revoke all on privado.intentos_recogida from public, anon, authenticated;

create function public.confirmar_recogida(p_pedido uuid, p_codigo text)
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
  update public.pedidos set estado = 'entregado' where id = p_pedido;
  update public.solicitud_articulos sa
  set unidades_entregadas = sa.unidades_entregadas + pa.unidades
  from public.pedido_articulos pa
  where pa.pedido_id = p_pedido and pa.solicitud_articulo_id = sa.id;
  return query select 'confirmada'::text, null::integer;
end $$;

create function public.pedidos_de_mi_tienda()
returns table (id uuid, estado public.pedido_estado, creado_en timestamptz, listo_en timestamptz,
  solicitud_titulo text, organizacion_nombre text, total_centavos bigint, articulos jsonb,
  intentos_restantes integer, bloqueada boolean)
language sql stable security definer set search_path = '' as $$
select p.id, p.estado, p.creado_en, p.listo_en, s.titulo,
  case when privado.org_publica(o.id) then o.nombre else 'Organización privada' end,
  privado.total_pedido(p.id),
  coalesce((select jsonb_agg(jsonb_build_object('nombre',sa.nombre,'unidades',pa.unidades,
    'precio_centavos',sa.precio_centavos) order by sa.nombre)
    from public.pedido_articulos pa join public.solicitud_articulos sa on sa.id=pa.solicitud_articulo_id
    where pa.pedido_id=p.id), '[]'::jsonb),
  greatest(0, 5-coalesce(i.intentos_fallidos,0))::integer, i.bloqueada_en is not null
from public.pedidos p join public.solicitudes s on s.id=p.solicitud_id
join public.organizaciones o on o.id=s.organizacion_id
left join privado.intentos_recogida i on i.pedido_id=p.id
where privado.mi_rol()='tienda' and p.tienda_id=privado.mi_organizacion()
order by (p.estado='preparando') desc, p.creado_en desc;
$$;

create function public.recogidas_de_mi_fundacion()
returns table (id uuid, estado public.pedido_estado, solicitud_titulo text, tienda_nombre text,
  tienda_direccion text, codigo_recogida text, bloqueada boolean)
language sql stable security definer set search_path = '' as $$
select p.id, p.estado, s.titulo, t.nombre, t.direccion_publica,
  case when p.estado='listo' and i.bloqueada_en is null then p.codigo_recogida end,
  i.bloqueada_en is not null
from public.pedidos p join public.solicitudes s on s.id=p.solicitud_id
join public.organizaciones t on t.id=p.tienda_id
left join privado.intentos_recogida i on i.pedido_id=p.id
where privado.mi_rol()='fundacion' and s.organizacion_id=privado.mi_organizacion()
order by p.creado_en desc;
$$;
revoke all on function public.confirmar_recogida(uuid,text) from public,anon;
revoke all on function public.pedidos_de_mi_tienda() from public,anon;
revoke all on function public.recogidas_de_mi_fundacion() from public,anon;
grant execute on function public.confirmar_recogida(uuid,text), public.pedidos_de_mi_tienda(),
  public.recogidas_de_mi_fundacion() to authenticated;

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
  if exists (select 1 from public.perfiles where id = v_yo) then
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
  values (v_s.usuario_id, v_s.rol, v_org, v_s.nombre_contacto);

  update public.solicitudes_alta
    set estado = 'aprobada', resuelta_en = now(), resuelta_por = v_moderador
    where id = p_id;

  insert into public.acciones_moderacion (moderador, accion, objetivo_tabla, objetivo_id)
  values (v_moderador, 'aprobar_alta', 'solicitudes_alta', p_id);
end;
$$;

