-- AGO-75: el visitante sin sesión solo ve la landing y el acceso. La API deja de
-- entregarle solicitudes, jornadas, directorio, feed, panel y fotografías.
revoke select on
  public.organizaciones,
  public.catalogo_articulos,
  public.solicitudes,
  public.solicitud_articulos,
  public.publicaciones,
  public.publicacion_medios,
  public.jornadas
from anon;

revoke insert on public.reportes from anon;

revoke execute on function
  public.feed_publico(int, timestamptz),
  public.comentarios_de(text, uuid, int, timestamptz),
  public.panel_publico(),
  public.cupos_ocupados_jornadas(uuid[])
from anon;

alter policy "T17 imagenes visibles" on storage.objects to authenticated;
alter policy "T25 imagen de solicitud visible" on storage.objects to authenticated;
