# Moderación de Ágora

La vía normal es `#/moderacion`. El equipo de Ágora revisa altas de fundaciones y tiendas, consulta el contacto de cada solicitud cuando hace falta y bloquea o desbloquea cuentas. Los criterios están en [VERIFICACION-ALTAS.md](VERIFICACION-ALTAS.md).

## Nada se borra, se inhabilita (AGO-76 bloque B)

Para poder auditar (decisión AGO-25 D10), las cuentas de fundación y tienda no borran lo que debe conservarse. La migración `20261210110000_inhabilitar_no_borrar.sql` cerró el borrado de `publicaciones`, `publicacion_medios` y `jornadas` para `authenticated`; `pagos`, `pedidos`, `acciones_moderacion` e `inscripciones_jornada` nunca tuvieron permiso de borrado para el cliente. Un intento de borrado desde la app falla con `42501`.

En vez de borrar:
- Publicación: moderación la retira con `update public.publicaciones set retirada = true` (deja de verse; se conserva con sus reportes). El cliente no escribe `retirada`.
- Jornada: moderación la cancela o retira (service_role), conservando las inscripciones de los voluntarios.
- Solicitud: se cierra (`meta`/`vencimiento`) o se cancela (`cancelada`), nunca se borra (AGO-76 bloque A).

El retiro único de datos demo (AGO-43) se ejecuta por administración con registro. La baja de cuenta y ARCO siguen la inhabilitación de P1, sin borrar cuentas ni historial. Toda acción nueva necesita un actor moderador identificable.

El panel y la exigencia de MFA de P1 se conservan. El cliente no escribe directamente verificada, verificada_en ni suspendida.

## Fotos: límites y plazos de conservación (AGO-76 bloque E)

**Límites al subir (MD6, automáticos en servidor).** La migración `20261210120000_limite_fotos.sql` rechaza la 5ª foto de una publicación (`Máximo 4 fotos por publicación`) y la 11ª del día de una organización (`Máximo 10 fotos por organización al día`). Los videos son enlaces incrustados, no cuentan. El tope diario se cuenta por `publicacion_medios.creada_en` desde el inicio del día.

**Revisión del espacio.** El plan gratis de Supabase Storage da 1 GB. Revisar una vez por semana el uso del bucket `publicaciones` desde el panel de Storage o con la API de `service_role`. Si se acerca al límite, adelantar el borrado de los archivos ya vencidos según los plazos de abajo.

**Plazos de borrado del archivo (confirmar con la revisión legal, AGO-45).** La fila de `publicacion_medios` o la imagen de la solicitud se inhabilita primero (deja de servirse) y el archivo se borra después, según el motivo:

| Caso | Cuándo borrar el archivo |
| --- | --- |
| Portada de una solicitud ya entregada | 1 semana después de entregado el pedido |
| Foto retirada por consentimiento o reporte | 30 días después de retirarla |
| Foto inhabilitada por otro motivo | 12 meses después |

Procedimiento, como `postgres` o `service_role` y registrando en `acciones_moderacion`:

```sql
-- 1. Ver la ruta del archivo antes de borrarlo (de la solicitud o del medio).
select id, imagen_ruta from public.solicitudes where id = '<solicitud_id>';
select id, url from public.publicacion_medios where publicacion_id = '<publicacion_id>' and tipo = 'imagen';
-- 2. Inhabilitar primero: quitar el enlace (solicitud) o la publicación (retirada).
update public.solicitudes set imagen_ruta = null where id = '<solicitud_id>';
-- 3. Borrar el archivo `publicaciones/<ruta>` desde el panel de Storage o con la API de
--    service_role. No borrar la fila de storage.objects con SQL: deja el archivo huérfano.
-- 4. Registrar.
insert into public.acciones_moderacion (actor_id, moderador, accion, objetivo_tabla, objetivo_id, motivo)
values ('<UUID del moderador registrado>', '<quien>', 'borrar_foto_vencida', 'publicacion_medios', '<id>', 'Plazo cumplido');
```

Las URLs firmadas ya entregadas caducan en una hora, así que un enlace viejo deja de abrir el archivo aunque siga unos minutos en Storage.



## Requisitos del equipo

1. Una o dos personas del equipo con cuentas confirmadas. Una fundación no revisa altas.
2. Administración agrega sus UUID a `privado.moderadores`. No hay rol moderador en `perfiles`, ni se confía en metadata editable.
3. TOTP configurado con una app autenticadora. `auth.mfa.totp.enroll_enabled` y `verify_enabled` están activos en la configuración local y en el proyecto alojado. Cada persona del equipo debe completar su propio enrolamiento.
4. La base exige el claim `aal2` en cada operación de moderación. Con `aal1` no se consultan contactos ni se aprueba, rechaza, bloquea o desbloquea.

Administración puede agregar una cuenta desde SQL, después de comprobar su UUID y confirmación de correo:

```sql
insert into privado.moderadores(usuario_id) values ('<UUID del integrante del equipo>');
```

La base rechaza una tercera cuenta y cuentas inhabilitadas o sin confirmar. No agregar las cuentas públicas de demostración. Para retirar acceso, administración elimina esa pertenencia; no borra la cuenta ni su historial:

```sql
delete from privado.moderadores where usuario_id = '<UUID del integrante que sale>';
```

Una cuenta con acceso abre el panel, configura TOTP si aún no tiene factor y escribe el código vigente de su app. Las operaciones siguen sujetas a la base aunque alguien modifique la pantalla. Perder el dispositivo se atiende por administración tras verificar identidad, retirar el factor perdido y revocar las sesiones desde Auth; no desactivar la comprobación `aal2` para resolverlo.

Fuentes: [planes](https://supabase.com/pricing), [MFA](https://supabase.com/docs/guides/auth/auth-mfa), [captcha](https://supabase.com/docs/guides/auth/auth-captcha). Consultadas el 2 de diciembre de 2026. MFA básico con TOTP está incluido en Free. La nota antigua que lo limitaba todo a Pro se corrigió; MFA por teléfono tiene condiciones distintas.

## Revisar un alta

La lista se ordena por antigüedad. No incluye nombre de contacto, teléfono, correo, ciudad ni RFC. Abrir una solicitud llama a `moderacion_contacto`, entrega los datos de esa solicitud y agrega `consultar_contacto` con el UUID del moderador. Cada llamada vuelve a registrarse.

Aprobar requiere confirmar la revisión. Rechazar requiere un motivo de 5 a 500 caracteres. No se puede aprobar ni rechazar la propia solicitud. El perfil de la persona aprobada pasa de donante a fundación o tienda; su nombre real de contacto no se copia al nombre visible.

Una tienda aprobada aún no cobra. La habilitación por administración y las credenciales de pey siguen separadas de la aprobación; este paquete no modifica `tiendas_cobro` ni las credenciales. No guardar datos bancarios ni documentos de personas en el repositorio.

El registro `acciones_moderacion` conserva `actor_id` y la resolución guarda `resuelta_por_id`. UPDATE, DELETE y TRUNCATE del registro se rechazan. Las filas históricas conservan su texto previo y un `actor_id` nulo: no se inventa quién actuó antes.

Como respaldo, usar las mismas RPC de la pantalla desde un cliente autenticado con TOTP completado: `moderacion_pendientes`, `moderacion_contacto`, `moderacion_aprobar`, `moderacion_rechazar`, `moderacion_bloqueados`, `moderacion_bloquear` y `moderacion_desbloquear`. Las funciones antiguas que aceptaban un nombre libre de moderador ya no están disponibles para `service_role`. No simular `aal2` con SQL para aprobar personas reales.

La moderación de comentarios heredada de AGO-35 queda fuera del núcleo: sus RPC no son ejecutables por clientes. No se incorpora suspensión de organizaciones, PQR, reportes ni validación de cobros desde el panel.

## Bloquear una cuenta

Usar el UUID de la cuenta y un motivo. La persona puede consultar su identificador en Mi cuenta para una atención de soporte. El bloqueo agrega su registro y fija `auth.users.banned_until`; corta el acceso futuro de Auth. Las políticas, funciones y disparadores consultan el estado de cuenta para cortar actividad con sesiones ya emitidas: donar, inscribirse, publicar y operar el catálogo o los pedidos. No revierte pagos confirmados ni borra datos.

No se puede bloquear o desbloquear otra cuenta del equipo. Desbloquear una cuenta ordinaria retira el bloqueo y limpia su prohibición de acceso. Una baja propia queda separada en `cuentas_baja` y no se revierte con `moderacion_desbloquear`.

## Contactos de jornadas

La fundación consulta sus inscritos por `inscripciones_de_mi_fundacion`. No hay SELECT directo de nombres ni contactos en `inscripciones_jornada`. Cada fila consultada agrega una entrada en `privado.consultas_contacto`, con actor y fecha. La consulta del folio propio también queda registrada y exige ser titular. La bitácora de contactos solo admite agregar.

Los folios históricos sin titular no se vinculan a una persona inventada. La fundación conserva la gestión de sus jornadas; cualquier atribución de datos antiguos requiere revisión del usuario.

## Preparar Auth y captcha

Supabase admite captcha en Free con hCaptcha o Turnstile. Esta implementación usa hCaptcha y la verificación está activada en `supabase/config.toml`. El backend obtiene el secreto de `AGORA_CAPTCHA_SECRET`, nunca de un archivo versionado. El frontend recibe solo `VITE_CAPTCHA_SITE_KEY`, que es pública. Registro, acceso, reenvío de confirmación y recuperación envían `captchaToken`. Sin sitekey la web cierra esos formularios con un aviso, para no ofrecer una vía sin verificación.

Al 7 de diciembre de 2026, el widget para `agora-hackatonmx.onrender.com`, su secreto en Auth alojado y la sitekey pública en Render están configurados; el secreto no figura en este repositorio. Para un stack local, exportar la variable del proveedor en el proceso que arranca Supabase; usar solo claves de prueba cuando corresponda a pruebas locales.

Los atajos demo que llaman Auth sin un captcha no sirven con esta protección activa. Mantener `VITE_DEMO_AUTH_ENABLED=false`; si se necesita comprobar una cuenta demo local, entrar desde el formulario normal completando el captcha. El seed conserva únicamente cuentas ficticias y nunca debe cargarse en producción.

URLs locales: puerto 5173, con retornos permitidos para `127.0.0.1` y `localhost`. En el alojado, Site URL y Redirect URLs apuntan a `https://agora-hackatonmx.onrender.com/`. Recuperación usa el enlace de Auth y abre `#/restablecer`; no se cambió SMTP. Probar el correo en un buzón real antes del piloto. Los mensajes de recuperación no revelan si el correo existe.

## Aplicación de migraciones y Storage

Antes de aplicar el retiro, respaldar las fotos y borrar tanto los objetos como el bucket `entregas` mediante la API de Storage o su panel. No borrar filas de `storage.objects` ni de `storage.buckets` con SQL: Supabase protege esas tablas y los archivos podrían quedar huérfanos. La migración rechaza un bucket que aún exista; después retira las tablas de reparto y sus funciones. No borra pagos ni pedidos.

Aplicar en orden las migraciones pendientes, incluida la heredada `20261123120000_panel_moderacion.sql` y las nuevas de `20261202`. Nunca reescribir las migraciones ya aplicadas. Coordinar la actualización del endpoint `crear-cobro` y el build de web con esas migraciones: desde ese momento las donaciones nuevas exigen una cuenta confirmada y se guardan con `donante_id`. Los pagos anteriores quedan sin titular; no se reconstruye esa relación por suposición.

Las contraseñas se recuperan desde `#/recuperar`. La persona puede iniciar la baja lógica desde Mi cuenta y confirmarla escribiendo `ELIMINAR`. La función `dar_de_baja_mi_cuenta` registra fecha y motivo, inhabilita Auth, oculta nombre y comentarios, desvincula datos de contacto en solicitudes de alta e inscripciones, y rechaza inscripciones futuras. Conserva pagos y pedidos. Si una fundación o tienda tiene operaciones abiertas, se impide la baja con un aviso para resolverlas o acudir al canal ARCO. Las cuentas del equipo y las de demostración no se dan de baja desde la app. No ejecutar borrados de `auth.users`, pagos ni pedidos para atenderla. El tratamiento y los plazos de ARCO siguen pendientes de validación legal.

## Verificación local

Con Supabase y Docker disponibles: `npx supabase test db`.

Si no están disponibles, `python3 scripts/probar-db-local.py` crea un clúster PostgreSQL aislado, aplica todas las migraciones y el seed y ejecuta toda la suite pgTAP. Requiere PostgreSQL con pgTAP instalado. No accede a bases existentes. `--upgrade-from-ref docs/AGO-26-roles-y-amenazas` carga primero la base y el seed históricos de esa referencia local, compara las instantáneas de pagos y pedidos y luego ejecuta la suite sobre la actualización. `--keep` permite dejarlo abierto para la prueba de integración de cobros; al terminar, apagarlo con el comando que imprime.

Este método prueba funciones, privilegios, RLS y disparadores en PostgreSQL. No prueba GoTrue, JWT firmados, el proveedor de captcha, Storage real, PostgREST ni los correos. No dar esos componentes por verificados con el esquema simulado.

## Ciclo de solicitudes y operación de AGO-76

La fundación publica con fecha futura de hasta 20 días. Al pagarse todas las unidades se cierra con motivo meta. El backend debe ejecutar periódicamente `select public.cerrar_solicitudes_vencidas();`; esta entrega no instala un cron. La tienda prepara solo las unidades del pedido pagado después del cierre. También puede prepararlas cuando moderación canceló la solicitud con pagos, con motivo y actor registrados. Se conserva la recogida con código de P1, sin repartidor ni reembolsos.

`cancelar_solicitud(uuid,text)` permite a la fundación cancelar sin pagos, reservas ni pedidos. La cancelación moderada se ejecuta solo por backend con `cancelar_solicitud_moderacion(solicitud_uuid, moderador_uuid::text, motivo)`. El segundo argumento ya no es un nombre libre: identifica una cuenta activa de `privado.moderadores`; se guardan actor_id y correo. Si la llamada lleva identidad de usuario, se exige que sea ese moderador con MFA aal2. La operación es atómica con su registro. No se añadió botón de cancelación en el panel.

Después del retiro único de AGO-43, inhabilitar con suspendida, cancelada, retirada o activo=false y registrar cada acción en acciones_moderacion con actor_id. El retiro alojado y la guía de operación de AGO-44 siguen pendientes; no se ejecutan desde esta rama. La baja de cuenta sigue siendo la de P1.
