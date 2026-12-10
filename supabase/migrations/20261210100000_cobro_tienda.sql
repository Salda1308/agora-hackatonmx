-- AGO-39: consultar el estado del cobro propio sin exponer RFC ni credenciales (AGO-64).
-- La suspensión, incluida la baja de la última cuenta, conserva el registro de cobro.
create function public.mi_cobro()
returns table (
  configurada boolean,
  estado text,
  titular_nombre text,
  clabe_ultimos4 text,
  actualizado_en timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if privado.mi_rol() is distinct from 'tienda'::public.usuario_rol then
    raise exception 'Solo una tienda puede consultar su cuenta de cobro' using errcode = '42501';
  end if;

  return query
  select
    c.organizacion_id is not null,
    case
      when c.organizacion_id is null then 'sin_cuenta'
      when o.suspendida then 'inhabilitada'
      else 'registrada'
    end,
    c.titular_nombre,
    c.clabe_ultimos4,
    c.actualizado_en
  from (select privado.mi_organizacion() as id) propia
  left join public.organizaciones o on o.id = propia.id
  left join public.tiendas_cobro c on c.organizacion_id = o.id;
end;
$$;

revoke all on function public.mi_cobro() from public, anon;
grant execute on function public.mi_cobro() to authenticated;
