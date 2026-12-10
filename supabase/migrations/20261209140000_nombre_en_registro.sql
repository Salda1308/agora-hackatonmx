-- AGO-75: el registro puede traer un nombre visible (user_metadata.nombre_visible).
-- Se limpia aquí: 2 a 80 caracteres, sin arroba (parecería un correo); si no sirve, queda "Donante".
create or replace function privado.crear_donante_confirmado()
returns trigger language plpgsql security definer set search_path='' as $$
declare v_nombre text;
begin
 if new.email_confirmed_at is not null then
  v_nombre := btrim(regexp_replace(coalesce(new.raw_user_meta_data->>'nombre_visible',''), '\s+', ' ', 'g'));
  if length(v_nombre) < 2 or length(v_nombre) > 80 or position('@' in v_nombre) > 0 then
   v_nombre := 'Donante';
  end if;
  insert into public.perfiles(id,rol,nombre_visible) values(new.id,'donante',v_nombre)
  on conflict(id) do nothing;
 end if;
 return new;
end $$;
