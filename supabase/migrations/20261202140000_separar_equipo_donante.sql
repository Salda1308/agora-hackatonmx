-- MD2: una cuenta del equipo no opera como donante ni se inscribe a jornadas.
create or replace function privado.validar_donante_pago()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 perform 1 from auth.users where id=new.donante_id for share;
 if exists(select 1 from privado.moderadores where usuario_id=new.donante_id)
    or not privado.cuenta_activa(new.donante_id) or not exists (
   select 1 from public.perfiles where id=new.donante_id and rol='donante'
 ) then
   raise exception 'Necesitas una cuenta donante activa y confirmada' using errcode='42501';
 end if;
 return new;
end $$;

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
  if exists(select 1 from privado.moderadores where usuario_id=auth.uid()) then
    raise exception 'Las cuentas del equipo no se inscriben a jornadas' using errcode='42501';
  end if;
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

