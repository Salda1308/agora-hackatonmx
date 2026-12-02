-- Las consultas de contactos de jornadas también pasan por una vía auditada.
create table privado.consultas_contacto (
 id bigint generated always as identity primary key,
 actor_id uuid not null references auth.users(id),
 contexto text not null,
 objetivo_id uuid not null,
 creada_en timestamptz not null default now()
);
alter table privado.consultas_contacto enable row level security;
revoke all on privado.consultas_contacto from public,anon,authenticated;
grant select on privado.consultas_contacto to service_role;
create function privado.conservar_consultas_contacto()
returns trigger language plpgsql set search_path='' as $$
begin
 raise exception 'El registro de contactos solo admite agregar' using errcode='42501';
end $$;
revoke all on function privado.conservar_consultas_contacto() from public,anon,authenticated;
create trigger consultas_sin_cambios before update or delete on privado.consultas_contacto
for each row execute function privado.conservar_consultas_contacto();
create trigger consultas_sin_truncate before truncate on privado.consultas_contacto
for each statement execute function privado.conservar_consultas_contacto();
revoke select on public.inscripciones_jornada from authenticated;
grant select(id,jornada_id,empresa_id,asistentes,estado,creada_en) on public.inscripciones_jornada to authenticated;

create function public.inscripciones_de_mi_fundacion()
returns table(id uuid,jornada_id uuid,nombre_contacto text,contacto text,asistentes integer,
 estado public.inscripcion_estado,creada_en timestamptz)
language plpgsql security definer set search_path='' as $$
begin
 if privado.mi_rol() is distinct from 'fundacion' then
  raise exception 'Solo la fundación consulta sus inscripciones' using errcode='42501';
 end if;
 insert into privado.consultas_contacto(actor_id,contexto,objetivo_id)
 select auth.uid(),'gestion_jornada',i.id from public.inscripciones_jornada i
 join public.jornadas j on j.id=i.jornada_id where j.organizacion_id=privado.mi_organizacion();
 return query select i.id,i.jornada_id,i.nombre_contacto,i.contacto,i.asistentes,i.estado,i.creada_en
 from public.inscripciones_jornada i join public.jornadas j on j.id=i.jornada_id
 where j.organizacion_id=privado.mi_organizacion();
end $$;
revoke all on function public.inscripciones_de_mi_fundacion() from public,anon;
grant execute on function public.inscripciones_de_mi_fundacion() to authenticated;

create function privado.inscripcion_propia(p_inscripcion uuid)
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



revoke all on function privado.inscripcion_propia(uuid) from public,anon,authenticated;
create or replace function public.consultar_inscripcion(p_inscripcion uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_datos jsonb;
begin
 v_datos:=privado.inscripcion_propia(p_inscripcion);
 if v_datos is not null then
  insert into privado.consultas_contacto(actor_id,contexto,objetivo_id)
  values(auth.uid(),'inscripcion_propia',p_inscripcion);
 end if;
 return v_datos;
end $$;
