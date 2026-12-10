-- AGO-76 (bloque E1): límites de fotos (MD6 de modelo-datos.md).
--   * Máximo 4 imágenes por publicación: la 5ª se rechaza.
--   * Máximo 10 imágenes por organización al día: la 11ª del día se rechaza.
-- Solo agrega y endurece; no edita migraciones anteriores. Aplica a `tipo = 'imagen'`
-- (los videos son enlaces incrustados, no ocupan Storage y no cuentan para estos topes).

-- Marca de tiempo por medio, para contar las subidas del día. Las filas anteriores
-- quedan con la hora de la migración; no afecta los conteos futuros.
alter table public.publicacion_medios
  add column creada_en timestamptz not null default now();

comment on column public.publicacion_medios.creada_en is 'Cuándo se agregó el medio; sirve para el tope diario de fotos por organización (AGO-76 E1).';

-- Trigger que cuenta antes de insertar una imagen -------------------------
create function privado.validar_limite_fotos()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_en_publicacion integer;
  v_en_dia integer;
begin
  -- Solo las imágenes cuentan (los videos son enlaces, no archivos).
  if new.tipo <> 'imagen' then
    return new;
  end if;

  -- Serializa los contadores de una organización antes de contar: dos subidas
  -- concurrentes no deben aceptar a la vez la quinta o la undécima imagen.
  select p.organizacion_id into v_org
  from public.publicaciones p where p.id = new.publicacion_id;
  perform pg_advisory_xact_lock(hashtextextended('ago76:fotos:' || v_org::text, 0));

  -- 4 por publicación.
  select count(*) into v_en_publicacion
  from public.publicacion_medios
  where publicacion_id = new.publicacion_id and tipo = 'imagen';
  if v_en_publicacion >= 4 then
    raise exception 'Máximo 4 fotos por publicación' using errcode = '22023';
  end if;

  -- 10 por organización al día.

  select count(*) into v_en_dia
  from public.publicacion_medios m
  join public.publicaciones p on p.id = m.publicacion_id
  where p.organizacion_id = v_org
    and m.tipo = 'imagen'
    and m.creada_en >= date_trunc('day', now());
  if v_en_dia >= 10 then
    raise exception 'Máximo 10 fotos por organización al día' using errcode = '22023';
  end if;

  return new;
end;
$$;

revoke all on function privado.validar_limite_fotos() from public, anon, authenticated;

create trigger publicacion_medios_limite_fotos
  before insert on public.publicacion_medios
  for each row execute function privado.validar_limite_fotos();
