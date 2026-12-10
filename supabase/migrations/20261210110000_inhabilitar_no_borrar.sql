-- AGO-76 (bloque B): nada se borra, se inhabilita, para poder auditar (AGO-25 D10).
-- Cierra los permisos de borrado de cuentas autenticadas que podrían arrastrar datos que
-- deben conservarse. Solo agrega y endurece; no edita migraciones anteriores.
--
-- Inventario y decisión (detalle interno en .ai/tasks/AGO-76-B-inventario-borrados.md):
--   * publicaciones: borrar una arrastra por cascada sus reportes de moderación. Una
--     publicación ya no se borra; se inhabilita con `retirada = true` (la lectura pública
--     ya filtra `not retirada`). Se revoca el DELETE y se quita su política.
--   * publicacion_medios: una foto se quita inhabilitando la publicación o con moderación
--     (service_role). Se revoca el DELETE y se quita su política.
--   * jornadas: borrar una arrastra por cascada las inscripciones de voluntarios (datos de
--     terceros). Cancelar o retirar una jornada lo decide moderación (service_role). Se
--     revoca el DELETE y se quita su política.
--
-- pagos, pedidos, acciones_moderacion, entregas e inscripciones_jornada ya no tienen
-- DELETE para authenticated: un intento de borrado falla con 42501. No hace falta tocarlas.

-- publicaciones -----------------------------------------------------------
-- Una publicación ya no se borra desde el cliente (la cascada a `reportes` debe
-- conservarse). Retirarla (inhabilitarla con `retirada`) sigue siendo de moderación, como
-- decidió T17 (20261114150000): el cliente no escribe `retirada`. Aquí solo se cierra el
-- borrado; quien quiera ocultar una publicación lo pide a moderación (service_role).
drop policy "publicaciones: miembros borran las propias" on public.publicaciones;
revoke delete on public.publicaciones from authenticated;

-- publicacion_medios ------------------------------------------------------
drop policy "publicacion_medios: miembros borran los propios" on public.publicacion_medios;
revoke delete on public.publicacion_medios from authenticated;

-- jornadas ----------------------------------------------------------------
drop policy "jornadas: la fundación borra las suyas" on public.jornadas;
revoke delete on public.jornadas from authenticated;
