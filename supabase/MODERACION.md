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

URLs locales: puerto 5173, con retornos permitidos para `127.0.0.1` y `localhost`. En el alojado, Site URL y Redirect URLs apuntan a `https://agora-hackatonmx.onrender.com/`. Recuperación usa el enlace de Auth y abre `#/restablecer`. Desde el 10 de diciembre de 2026 el alojado envía los correos de Auth por el SMTP de Gmail de la cuenta del proyecto (D13), con límite de 30 correos por hora; la contraseña de aplicación vive solo en el panel de Auth. Probar el correo en un buzón real antes del piloto. Los mensajes de recuperación no revelan si el correo existe.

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

Después del retiro único de AGO-43, inhabilitar con suspendida, cancelada, retirada o activo=false y registrar cada acción en acciones_moderacion con actor_id. El retiro alojado sigue pendiente; la guía de operación de AGO-44 está en las secciones siguientes. La baja de cuenta sigue siendo la de P1.

## Cuenta de cobro de una tienda

Una tienda cobra solo si tiene una fila en `public.tiendas_cobro` y un secreto de Supabase con el nombre que dice su `credencial_ref` (`PEY_TIENDA_<SLUG>`). No hay pantalla para esto: se hace en sesión, con dos personas, y cada acción deja una fila en `public.acciones_moderacion`.

Papeles en cada procedimiento:

- Quien autoriza: la persona que aprueba el paso por escrito en el chat del equipo.
- Quien guarda el secreto: la persona que pega el valor en el panel de Supabase. No es quien ejecuta el SQL cuando hay dos personas disponibles.
- Quien ejecuta: la persona con acceso a `postgres` que corre el SQL en el editor del panel.

Reglas que no se rompen:

- Ningún valor de clave, de webhook o de contraseña se escribe en chat, correo, captura, commit ni en la documentación. Solo se escribe el nombre del secreto.
- Secreto primero, fila después. Con fila y sin secreto, `crear-cobro` responde `CONFIGURACION_INCOMPLETA`; sin fila responde `TIENDA_SIN_CUENTA`. Ninguno cobra.
- Nada se borra: la fila de `tiendas_cobro` se conserva al retirar. `acciones_moderacion` solo admite inserts (los UPDATE, DELETE y TRUNCATE están bloqueados), así que una corrección se registra como una fila nueva.
- Antes de anunciar a una tienda como lista para cobrar, se corre la prueba de $0.01 (`probar_cobro`).

### habilitar_cobro

1. Confirmar que la solicitud de alta de la tienda está aprobada y que el RFC pasó la revisión de moderación.
2. Verificar la cuenta de cobro en vivo, con la pantalla de la tienda abierta: el titular coincide con el nombre de la solicitud, y los últimos 4 dígitos de la CLABE (si se muestran) se anotan sin guardar la cuenta completa. No se copia el RFC a ningún documento.
3. Guardar el secreto `PEY_TIENDA_<SLUG>` en el panel de Supabase (Edge Functions, Secrets) con este formato, sustituyendo solo la clave en el panel:

   ```json
   { "apiKey": "<pegar en el panel>", "useLinkedAccount": true }
   ```

   Se usa `bankAccountId` en lugar de `useLinkedAccount` si la cuenta de cobro lo requiere. Nunca los dos: el código los rechaza. No usar `supabase secrets set` con el valor en la línea de comandos.
4. Ejecutar en el editor SQL (una sola transacción). Sustituir `<solicitud_id>`, `<SLUG>`, `<S>`, `<J>` y los datos verificados:

   ```sql
   begin;
   insert into public.tiendas_cobro (organizacion_id, titular_nombre, rfc, clabe_ultimos4, credencial_ref)
   select p.organizacion_id, '<titular verificado>', s.rfc, '<4 dígitos o null>', 'PEY_TIENDA_<SLUG>'
   from public.solicitudes_alta s
   join public.perfiles p on p.id = s.usuario_id
   where s.id = '<solicitud_id>' and s.estado = 'aprobada' and s.rol = 'tienda';

   insert into public.acciones_moderacion (moderador, accion, objetivo_tabla, objetivo_id, motivo)
   select '<quien ejecuta>', 'habilitar_cobro', 'organizaciones', p.organizacion_id,
          'Titular y últimos 4 verificados en sesión. Autoriza: <S>. Secreto guardado por: <J>. Secreto: PEY_TIENDA_<SLUG>.'
   from public.solicitudes_alta s
   join public.perfiles p on p.id = s.usuario_id
   where s.id = '<solicitud_id>';
   commit;
   ```

   Si la tienda ya tiene fila, el `insert` falla por la clave primaria. Eso es la protección contra un alta duplicada; para cambiar una fila existente ver `rotar_cobro`, y para una tienda retirada ver `reactivar_cobro`.
5. Comprobar sin exponer datos sensibles (no se selecciona `rfc`):

   ```sql
   select organizacion_id, titular_nombre, clabe_ultimos4, credencial_ref, actualizado_en
   from public.tiendas_cobro where organizacion_id = '<organizacion_id>';
   ```

6. Si `pey-webhook` debe recibir los avisos de esta tienda, configurar su webhook en el portal de pey para la clave de Ágora y apuntar el secreto de firma a la lista `PEY_WEBHOOK_SECRETS` (lista de secretos separados por comas, sin valores en la documentación). Pey admite un webhook por clave, así que cada tienda con clave propia necesita su secreto en esa lista. Confirmar si el cambio exige redeploy de la función (por confirmar).

### probar_cobro

Hacer el cobro de prueba antes de anunciar la tienda:

1. Usar una solicitud de prueba con un solo artículo de $0.01, claramente nombrado como prueba, publicada por una fundación verificada. El precio queda congelado al publicar.
2. Quien autoriza confirma por escrito en el chat. Una persona del equipo paga $0.01 con QR desde su propia app bancaria. Repetir con enlace de pago y, si la tienda lo usa, con push.
3. La tienda o quien revisa confirma en su propio movimiento que entró el monto a su cuenta. El pago debe quedar en `pagado` por webhook. No marcar nada a mano.
4. Registrar la prueba (pago, método y resultado; el identificador del pago es un UUID, no un dato personal):

   ```sql
   insert into public.acciones_moderacion (moderador, accion, objetivo_tabla, objetivo_id, motivo)
   values ('<quien ejecuta>', 'probar_cobro', 'pagos', '<pago_id>',
           'Prueba de 0.01 por <QR o enlace o push>. Resultado: <pagado o el que sea>. Autoriza: <S>.');
   ```

5. Después, cerrar o cancelar la solicitud de prueba y desactivar el artículo, para que no se vea como donación real. El $0.01 queda en la cuenta de la tienda y no hay reembolso desde la plataforma.

Si la prueba falla, la tienda no se anuncia y el cobro sigue sin habilitar. Los códigos de error y su causa probable están en `supabase/functions/crear-cobro/README.md`.

### rotar_cobro

Rotación sin cortar el servicio, o después de una sospecha de fuga (en ese caso, suspender primero, ver más abajo):

1. La tienda crea una clave nueva y dedicada en su portal de pey y configura su webhook.
2. Guardar el valor como un secreto nuevo `PEY_TIENDA_<SLUG>_V2` en el panel. El secreto anterior sigue ahí.
3. Quien autoriza confirma por escrito. Ejecutar:

   ```sql
   begin;
   update public.tiendas_cobro
   set credencial_ref = 'PEY_TIENDA_<SLUG>_V2', actualizado_en = now()
   where organizacion_id = '<organizacion_id>';

   insert into public.acciones_moderacion (moderador, accion, objetivo_tabla, objetivo_id, motivo)
   values ('<quien ejecuta>', 'rotar_cobro', 'organizaciones', '<organizacion_id>',
           'Rotación a PEY_TIENDA_<SLUG>_V2. Autoriza: <S>. Motivo: <programada, evento o petición de la tienda>.');
   commit;
   ```

4. Repetir la prueba de $0.01 con la clave nueva.
5. Antes de revocar la clave anterior, revisar que no queden pagos pendientes de la tienda. Un pago en `creado` puede confirmarse con la clave anterior:

   ```sql
   select id, estado, metodo, monto_centavos, creado_en
   from public.pagos
   where tienda_id = '<organizacion_id>' and estado = 'creado'
   order by creado_en;
   ```

   Esperar a que no queden pagos recientes en `creado`, o conciliarlos con el portal de pey. No marcar ninguno como `pagado` a mano.
6. La tienda borra la clave anterior en su portal. Quien guarda el secreto borra `PEY_TIENDA_<SLUG>` del panel.

### Suspender y reactivar

Suspender frena las solicitudes nuevas de la tienda: `crear-cobro` responde 404 (`SOLICITUD_NO_DISPONIBLE`) para sus solicitudes. Es reversible.

```sql
begin;
update public.organizaciones set suspendida = true where id = '<organizacion_id>';
insert into public.acciones_moderacion (moderador, accion, objetivo_tabla, objetivo_id, motivo)
values ('<quien ejecuta>', 'suspender', 'organizaciones', '<organizacion_id>', 'Motivo: <texto>. Autoriza: <S>.');
commit;
```

Reactivar usa el mismo patrón con `suspendida = false` y la acción `reactivar`. Antes de reactivar una tienda que tuvo una sospecha de fuga, hacer la prueba de $0.01.

### retirar_cobro

Retirar se hace inhabilitando, no borrando (la fila se conserva con sus datos para conciliar pagos viejos):

1. Quien autoriza decide el retiro y lo anota con el motivo.
2. Revisar pagos en `creado` (consulta de `rotar_cobro`, paso 5) y conciliarlos antes de suspender, para no generar pagos sin pedido.
3. Suspender la tienda (sección anterior).
4. Decidir qué pasa con las solicitudes publicadas de esa tienda: cancelarlas o reasignarlas. No se dejan visibles con un cobro que va a fallar.
5. La tienda borra su clave en el portal de pey. Quien guarda el secreto borra `PEY_TIENDA_<SLUG>` del panel. La fila de `tiendas_cobro` no se borra.
6. Registrar la acción:

   ```sql
   insert into public.acciones_moderacion (moderador, accion, objetivo_tabla, objetivo_id, motivo)
   values ('<quien ejecuta>', 'retirar_cobro', 'organizaciones', '<organizacion_id>',
           'Cuenta de cobro inhabilitada: tienda suspendida, clave revocada por la tienda, secreto retirado, fila conservada. Autoriza: <S>. Motivo: <texto>.');
   ```

Hoy la tabla `tiendas_cobro` no tiene columna de inhabilitado, así que la señal de retiro es la suspensión más la fila `retirar_cobro` (por confirmar si se agrega la columna). Si alguien reactiva la tienda sin una nueva clave, `crear-cobro` responde `CONFIGURACION_INCOMPLETA` y no cobra.

### reactivar_cobro

Una tienda retirada reactivada es una rotación, porque la fila ya existe: la tienda crea una clave nueva, se guarda como `PEY_TIENDA_<SLUG>_V2` (o un nombre nuevo), se ejecuta el `update` de `rotar_cobro`, se quita la suspensión y se repite la prueba de $0.01. Registrar `reactivar_cobro` con el motivo y las dos personas.

### Salida de una persona con acceso

Quitar su acceso al proyecto de Supabase y a cualquier otro servicio el mismo día. Rotar los secretos del proyecto y de cada tienda con una sesión de `rotar_cobro`. Registrar `rotar_cobro` con el motivo "salida de persona con acceso", sin su nombre.

## Guía de moderación (operación diaria)

- Revisar cada día las alertas A1 a A8 de [docs/arquitectura/arquitectura-objetivo.md](../docs/arquitectura/arquitectura-objetivo.md), sección 6. Las de severidad Crítica y Alta se atienden el mismo día. El procedimiento por escenario está en [docs/arquitectura/entornos.md](../docs/arquitectura/entornos.md), sección 6.
- Visitar el panel de Supabase cada 2 o 3 días para que el proyecto no quede pausado por inactividad (D1).
- Recordatorio mensual: confirmar que cada clave de la tabla de `docs/arquitectura/entornos.md` sigue existiendo, que no hay accesos de personas que ya no están, que `PEY_MAXIMO_CENTAVOS` sigue en 20000 y que no quedan pagos viejos en `creado` sin conciliar.
- Cambiar una clave solo por evento (sospecha de fuga, salida de una persona, cambio de tienda o de dominio), no por calendario.
- No hay respaldo automático en el plan Free (D2). El respaldo manual está en `supabase/MONITOREO.md`.
- Pagos sin conciliar: consultar `privado.pagos_sin_conciliar()` desde el editor SQL del panel. El esquema `privado` no está expuesto por la API, así que solo se consulta desde el editor SQL. El umbral por omisión es de 15 minutos.
- Las acciones de moderación quedan en `acciones_moderacion`. Por confirmar: si el campo `actor_id` queda vacío cuando el SQL se ejecuta desde el editor del panel (el disparador lo toma de `auth.uid()`).
