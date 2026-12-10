-- R1: el cliente solo crea borradores para pasar por las validaciones al publicar.
-- R3: título y descripción se conservan tras el primer pago o unidad pagada.
-- R4: solo moderación cambia el nombre de una organización ya verificada.
-- R5: cada cuenta reporta una publicación una vez y como máximo diez por hora.
-- R7b: ningún perfil puede usar un nombre que suplante al equipo, incluido Auth.
-- R9: videos de YouTube/Vimeo y logos solo con HTTPS, sin revalidar filas viejas.
-- T13 B7: anon pierde los auxiliares de lectura y disparadores que ya no necesita.

alter policy "solicitudes: la fundación crea las suyas" on public.solicitudes
  with check (
    privado.mi_rol() = 'fundacion'
    and organizacion_id = privado.mi_organizacion()
    and estado = 'borrador'
  );

create function privado.conservar_texto_solicitud_con_donaciones()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- El rol efectivo de la petición sobrevive al SECURITY DEFINER; current_user no.
  -- Las cargas SQL y service_role conservan la facultad de corregir por moderación.
  if current_setting('role', true) in ('anon', 'authenticated')
     and (new.titulo is distinct from old.titulo or new.descripcion is distinct from old.descripcion)
     and (
       exists (select 1 from public.pagos where solicitud_id = old.id and estado in ('creado', 'pagado'))
       or exists (select 1 from public.solicitud_articulos where solicitud_id = old.id and unidades_pagadas > 0)
     ) then
    raise exception 'La solicitud ya recibió donaciones: solo moderación puede cambiar su texto'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function privado.conservar_texto_solicitud_con_donaciones() from public, anon, authenticated;
create trigger solicitudes_conservar_texto_con_donaciones
  before update of titulo, descripcion on public.solicitudes
  for each row execute function privado.conservar_texto_solicitud_con_donaciones();

create function privado.conservar_nombre_organizacion_verificada()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user in ('anon', 'authenticated') and old.verificada
     and new.nombre is distinct from old.nombre then
    raise exception 'Solo moderación cambia el nombre de una organización verificada'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

revoke all on function privado.conservar_nombre_organizacion_verificada() from public, anon, authenticated;
create trigger organizaciones_conservar_nombre_verificado
  before update of nombre on public.organizaciones
  for each row execute function privado.conservar_nombre_organizacion_verificada();

-- Los reportes anteriores conservan autor desconocido; no se atribuyen a nadie.
alter table public.reportes add column usuario_id uuid references auth.users(id) on delete set null;
alter table public.reportes alter column usuario_id set default auth.uid();
create unique index reportes_cuenta_publicacion_unica
  on public.reportes(usuario_id, publicacion_id) where usuario_id is not null;
create index reportes_cuenta_hora_idx on public.reportes(usuario_id, creado_en);

create function privado.limitar_reportes_por_cuenta()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ahora timestamptz;
begin
  if current_setting('role', true) = 'authenticated' then
    if auth.uid() is null then
      raise exception 'Inicia sesión para reportar' using errcode = '42501';
    end if;
    new.usuario_id := auth.uid();
  end if;
  if new.usuario_id is null then
    return new;
  end if;
  -- El candado serializa tanto los lotes como las peticiones de la misma cuenta.
  perform pg_advisory_xact_lock(hashtextextended('reportes:' || new.usuario_id::text, 0));
  v_ahora := clock_timestamp();
  new.creado_en := v_ahora;
  if exists (select 1 from public.reportes
      where usuario_id = new.usuario_id and publicacion_id = new.publicacion_id) then
    raise exception 'Ya reportaste esta publicación' using errcode = '23505';
  end if;
  if (select count(*) from public.reportes
      where usuario_id = new.usuario_id and creado_en > v_ahora - interval '1 hour') >= 10 then
    raise exception 'Máximo 10 reportes por cuenta en una hora' using errcode = '22023';
  end if;
  return new;
end;
$$;

revoke all on function privado.limitar_reportes_por_cuenta() from public, anon, authenticated;
create trigger reportes_limitar_por_cuenta
  before insert on public.reportes
  for each row execute function privado.limitar_reportes_por_cuenta();

create function privado.rechazar_nombre_de_equipo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- NFKD también cubre letras con acentos combinados. El normalizador quita signos.
  -- Se valida incluso el INSERT del trigger crear_donante_confirmado de Auth.
  if privado.normalizar_nombre(normalize(new.nombre_visible, NFKD))
      ~ '(agora|equipo|moderador|moderacion|soporte|admin)' then
    raise exception 'El nombre visible no puede suplantar al equipo'
      using errcode = '23514';
  end if;
  return new;
end;
$$;

revoke all on function privado.rechazar_nombre_de_equipo() from public, anon, authenticated;
create trigger perfiles_rechazar_nombre_de_equipo
  before insert or update of nombre_visible on public.perfiles
  for each row execute function privado.rechazar_nombre_de_equipo();

-- La interfaz acepta los dominios con o sin www; no hay rutas de Storage para logos.
-- El separador tras el host impide sufijos falsos, credenciales y puertos arbitrarios.
alter table public.publicacion_medios add constraint publicacion_medios_video_https
  check (tipo <> 'video' or url ~* '^https://(www\.)?(youtube\.com|youtu\.be|vimeo\.com)([/?#][^[:space:]\\]*)?$')
  not valid;
alter table public.organizaciones add constraint organizaciones_logo_https
  check (logo_url is null or logo_url ~* '^https://[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]+)?([/?#][^[:space:]\\]*)?$')
  not valid;

-- AGO-75 ya retiró los permisos de tabla a anon. Alinea las políticas residuales
-- antes de revocar sus auxiliares; ninguna RPC invoker disponible a anon los usa.
alter policy "catalogo: lectura pública de tiendas verificadas" on public.catalogo_articulos to authenticated;
alter policy "solicitudes: lectura pública de publicadas" on public.solicitudes to authenticated;
alter policy "solicitud_articulos: lectura pública de solicitudes publicadas" on public.solicitud_articulos to authenticated;
alter policy "publicaciones: lectura pública" on public.publicaciones to authenticated;
alter policy "publicacion_medios: lectura pública" on public.publicacion_medios to authenticated;
alter policy "jornadas: lectura pública" on public.jornadas to authenticated;
alter policy "reportes: cualquiera reporta" on public.reportes to authenticated;

-- tarea_visible_para_mi ya fue eliminada por AGO-75. validar_cupo_jornada conserva
-- el GRANT inicial pero es un disparador, igual que copiar_precio_catalogo.
revoke execute on function
  privado.mi_rol(),
  privado.mi_organizacion(),
  privado.org_publica(uuid),
  privado.org_verificada(uuid),
  privado.jornada_publica(uuid),
  privado.jornada_de_mi_org(uuid),
  privado.pedido_visible_para_mi(uuid),
  privado.publicacion_de_mi_org(uuid),
  privado.publicacion_visible(uuid),
  privado.solicitud_de_mi_org(uuid),
  privado.solicitud_en_borrador_de_mi_org(uuid),
  privado.solicitud_publica(uuid),
  privado.copiar_precio_catalogo(),
  privado.validar_cupo_jornada()
from anon;
