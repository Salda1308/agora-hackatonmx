<img src="assets/icon.svg" width="64" height="64" alt="">

# Ágora

Red de apoyo por unidades para organizaciones en México. Una fundación publica lo que necesita eligiendo artículos del catálogo de una tienda (precio fijo por unidad); cualquiera paga unidades con CoDi directo a la tienda, y la barra de avance se llena en vivo. La tienda prepara el pedido; la fundación muestra su código y la tienda lo teclea para confirmar la recogida.

Proyecto para Cursor Hackatón México (noviembre 2026). Equipo: Heylin Daniela Hernandez Perez y David Santiago Aldana Gonzalez.

> **Demo con datos de ejemplo.** Organizaciones, tiendas, catálogos, solicitudes, jornadas y publicaciones son ficticios y la interfaz los marca como "ejemplo". Lo único real es el cobro CoDi y su webhook (ver abajo).

## Cómo probarlo

**En vivo:** https://agora-hackatonmx.onrender.com/

1. Abre la web en el celular o en la computadora.
2. Entra a una solicitud de ejemplo marcada con $0.01 por unidad, elige unidades y paga con CoDi (QR, notificación al celular o enlace de pago). Es un cobro real de un centavo.
3. Cuando pey confirma el pago, la barra de la solicitud sube sola y aparece el comprobante con su folio.
4. Para ver los paneles, entra en `#/entrar` con una de las cuentas de demostración (ver "Cuentas de demostración") y resuelve el captcha. El selector "Acceso de demostración" con botones por rol solo aparece cuando `VITE_DEMO_AUTH_ENABLED` está activo, y esto exige que Auth no tenga captcha; en el sitio publicado de Ágora no está activo.

**En local** (requiere Node 20+ y Docker):

```
npm install
npm --prefix web install
npx supabase start          # aplica supabase/migrations y supabase/seed.sql
cp web/.env.example web/.env.local   # pon la llave pública que imprime `npx supabase status`
npm run web
```

Pruebas:

```
npx supabase test db                       # reglas de acceso y flujos en SQL (pgTAP)
npm --prefix web run build && npm --prefix web run lint
node --test web/tests/auth/*.test.ts
cd supabase/functions/crear-cobro && deno task test   # igual en pey-webhook y estado-pago
```

Las pruebas de integración de las funciones (`deno task test:db`) piden `AGORA_TEST_DATABASE_URL` de un stack local; ver el README de cada función.

## Qué usa de CoDi (API de pey)

| Pieza | Qué hace | Dónde |
|---|---|---|
| Cobro por QR | `POST /codi/qr`; la web dibuja el QR desde `qrString` | `supabase/functions/crear-cobro` |
| Cobro por notificación | `POST /codi/pn` al celular del pagador; el teléfono no se guarda ni se registra | `crear-cobro` |
| Enlace de pago | `POST /payment-link/create`; en la cuenta de prueba solo admite CoDi | `crear-cobro` |
| Webhook firmado | Valida la firma Standard Webhooks (`webhook-id`, `webhook-signature`); firma inválida responde 401 | `supabase/functions/pey-webhook` |
| Confirmación | Nunca confía solo en el webhook: consulta `GET /transaction/:id` y exige `PAID`, MXN, método y monto exactos | `pey-webhook` |
| Idempotencia | El mismo evento repetido produce un solo efecto (estado del pago con bloqueo y transacción única) | `pey-webhook` |
| Comprobante | Folio `AGORA-0000000`, artículos, unidades, monto, método, fecha y `transactionId` de pey; se consulta con un token firmado de 7 días | `pey-webhook`, `supabase/functions/estado-pago` |

El monto lo calcula el servidor a partir del precio congelado de cada artículo; el cliente no puede mandarlo. Los datos bancarios del pagador que trae el webhook (CLABE, banco, clave de rastreo) se descartan: no se guardan ni se registran. Cada tienda cobra con su propia credencial de pey, guardada como secreto del backend; la base solo guarda el nombre del secreto.

## Qué es real y qué es simulado

**Real**
- Cobro CoDi con la API de producción de pey. Las solicitudes de ejemplo cobran $0.01 por unidad y el tope por cobro lo fija `PEY_MAXIMO_CENTAVOS` (en el alojado es 200 centavos, $2). Antes de construir la app se hicieron cobros reales de $0.01 por QR, notificación y enlace, y se recibieron sus tres webhooks con firma válida. Ya en la app publicada, un cobro real de $0.01 por QR quedó pagado por webhook, emitió el folio `AGORA-0000003` y subió la barra de su solicitud.
- Webhook firmado, confirmación con `GET /transaction/:id`, idempotencia y comprobante. Probados en local contra Postgres real con pey simulado (pagos repetidos, concurrentes, montos distintos, referencias desconocidas, pagos pendientes).
- Barra de avance en vivo por Supabase Realtime.
- Reglas de acceso por fila: el cliente no marca pagos, no escribe contadores de unidades ni campos de moderación, y una tienda no ve pedidos de otra (pruebas pgTAP).
- Panel de la tienda: pedidos pagados, marcar listo con código de recogida, catálogo con precios y carga CSV.
- Páginas de organización con publicaciones; las imágenes pierden sus metadatos (EXIF, GPS) antes de guardarse.
- Jornadas de voluntariado con cupos sin sobreventa y folio de inscripción.

**Simulado**
- Datos: organizaciones, tiendas, catálogos, solicitudes, pedidos previos, jornadas y publicaciones son de ejemplo (`es_ejemplo`) y la interfaz lo indica.
- Cuentas de demostración: tres cuentas ficticias (fundación, tienda y donante) con una contraseña pública. Las cuentas reales son aparte.
- Registro e inicio de sesión reales: correo y contraseña con confirmación de correo y hCaptcha, o entrar con Google. Al crear la cuenta se elige el rol (ver "Roles y cuentas").
- Verificación de organizaciones: la hace el equipo desde su panel con MFA (ver `supabase/MODERACION.md`); no hay revisión de documentos.
- Panel público y feed social: publicaciones, me gusta y comentarios con moderación; el contenido visible es de ejemplo.
- Constancia de jornada: de ejemplo, sin valor oficial.
- La tienda de prueba cobra a una CLABE pre-autorizada del evento; no es un negocio real.

**Aún no construido**
- Constancia de horas y niveles de voluntarios.
- Correo de aviso a la tienda, la fundación y el donante al recibir un pago (hoy la fundación lo ve en su panel y en la barra en vivo, y el panel de la tienda se refresca solo).

## Qué queda para la entrega nacional

- Una tienda real aliada y validada por pey, y una fundación real, con la entrega grabada en video y el recorrido completo con cuentas reales.
- Pruebas en celular real (iPhone y Android) y revisión de accesibilidad: contraste AA, áreas táctiles de 48 px y lector de pantalla.
- Un dominio propio (`agoramx.app`, hoy pendiente de DNS) y correo propio en lugar del SMTP provisional.
- Pruebas de integración que encadenen pago, pedido, listo y recogida.

## Estructura

- `web/`: aplicación web (Vite, React, TypeScript), mobile-first, tema claro y oscuro. Diseño en `web/DESIGN.md`.
- `supabase/migrations/`: modelo de datos, políticas por fila y funciones SQL.
- `supabase/functions/`: `crear-cobro`, `pey-webhook`, `estado-pago` y `t17-imagen` (Edge Functions de Deno).
- `supabase/tests/`: pruebas pgTAP.
- `supabase/seed.sql`: datos de ejemplo y cuentas de demostración.
- `supabase/datos-ejemplo/`: datos de ejemplo del alojado (`aplicar.sql`, idempotente) y sus imágenes (`subir-imagenes.mjs`).
- `scripts/restablecer-cuentas-demo.mjs`: restablece las cuentas de demostración con `service_role`.
- `docs/arquitectura/`: arquitectura objetivo, modelo de datos, flujos, entornos, retención e inventario. `docs/piloto/`: guías por rol, demo, carta y acuerdo de uso del piloto.
- `supabase/MODERACION.md`, `supabase/VERIFICACION-ALTAS.md` y `supabase/MONITOREO.md`: procedimientos de moderación, criterios de altas, conciliación de pagos y respaldo manual.

## Configuración

Las credenciales van en variables de entorno o secretos del backend; nunca en el repositorio. Ver `.env.example` y `web/.env.example`.

| Variable | Dónde | Qué es |
|---|---|---|
| `VITE_SUPABASE_URL` | web | URL de la API de Supabase |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | web | Llave pública de Supabase |
| `VITE_DEMO_AUTH_ENABLED` | web | `true` muestra el acceso de demostración; apagado por defecto. Funciona con Supabase en loopback o con el host de `VITE_DEMO_AUTH_HOST` |
| `VITE_DEMO_AUTH_HOST` | web | Host exacto (HTTPS) del Supabase de la demo publicada, por ejemplo `<ref>.supabase.co`; vacío fuera de la demo |
| `VITE_CAPTCHA_SITE_KEY` | web | Llave pública (sitekey) de hCaptcha. Sin ella los formularios de entrar y crear cuenta quedan cerrados. Vite la incrusta al construir: cambiarla exige un nuevo despliegue |
| `AGORA_ORIGENES_PERMITIDOS` | funciones | Orígenes de la web que pueden llamar a las funciones (la URL publicada) |
| `PEY_WEBHOOK_SECRET` | `pey-webhook` | Secreto `whsec_` del webhook en el portal de pey |
| `AGORA_SEGUIMIENTO_SECRET` | `crear-cobro` y `estado-pago` | El mismo valor aleatorio en ambas (mínimo 32 caracteres); firma los tokens del comprobante |
| `PEY_SUCCESS_URL`, `PEY_BACK_URL` | `crear-cobro` | URLs HTTPS de regreso para el enlace de pago |
| `PEY_MAXIMO_CENTAVOS` | `crear-cobro` | Límite por cobro; por defecto 1 ($0.01). En el alojado es 200 ($2) |
| Secreto por tienda | `crear-cobro` y `pey-webhook` | JSON con la API key de pey de la tienda; `tiendas_cobro.credencial_ref` guarda solo su nombre |

## Cuentas de demostración

`supabase/seed.sql` precarga organizaciones ficticias marcadas con `es_ejemplo` y tres cuentas de Supabase Auth. Localmente se aplica con `npx supabase db reset` (borra la base local). En el alojado existen las mismas tres cuentas para la demo y la revisión del jurado; los datos de ejemplo se cargan con `supabase/datos-ejemplo/` (primero `subir-imagenes.mjs`, luego `aplicar.sql`), no con el seed.

| Rol | Correo ficticio | Perfil |
|---|---|---|
| Fundación | `fundacion@demo.agora.test` | Casa de la Abuela (ejemplo) |
| Tienda | `tienda@demo.agora.test` | Despensa del Barrio (ejemplo) |
| Donante | `comprador@demo.agora.test` | Donante sin organización |

Contraseña pública de las tres cuentas, solo para la demo: `Agora-demo-2026!`. La contraseña es pública, así que estas cuentas no deben tener datos reales ni permisos de moderación. En el sitio publicado se entra con ellas desde `#/entrar` resolviendo el captcha.

Protección de las cuentas demo:

- La migración `20261114200000_proteger_cuentas_demo.sql` agrega un disparador en `auth.users` que rechaza cualquier cambio de contraseña o de correo de las cuentas `@demo.agora.test`, salvo volver a la contraseña publicada. El resto de las cuentas no cambia.
- `supabase/config.toml` activa `secure_password_change` (pide reautenticación si la sesión no es reciente). En el proyecto alojado el ajuste equivalente está en el panel: Authentication, Sign In / Providers, Email, "Secure password change".
- Si alguien logra cambiarlas (por ejemplo antes de aplicar la migración), se restablecen con la llave `service_role`, que nunca se guarda en el repositorio:

```bash
SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=<llave> node scripts/restablecer-cuentas-demo.mjs
```

El script deja las tres cuentas con su correo, la contraseña publicada, el correo confirmado y sin bloqueo. Termina con código 1 si alguna falla.

## Modelo de datos

El cliente nunca escribe pagos, contadores de unidades, pedidos ni campos de moderación (`verificada`, `suspendida`, `retirada`): eso lo hace el backend con `service_role`. Las tablas nuevas de `public` reciben todos los privilegios por defecto; cada migración nueva debe quitarlos y dar solo los necesarios, como `20261114120100_politicas_acceso.sql`.

## Datos de ejemplo en el alojado

Cargados con `supabase/datos-ejemplo/` en diciembre de 2026: 4 fundaciones y 2 tiendas activas, 14 artículos a $0.01, 6 solicitudes publicadas con fecha límite del 31 de diciembre, 3 publicaciones y 3 jornadas. La organización "Refugio Huellitas de Coyoacán" queda suspendida por parecerse a refugios reales. No hay pagos inventados.

## Roles y cuentas, AGO-75

Se puede crear la cuenta con correo y contraseña o entrar con Google. Después de confirmar el correo aparece la pantalla "¿Qué quieres ser?": "Solo quiero donar" es definitivo (el perfil queda como donante y no cambia después), o se pide el alta como fundación o tienda, que revisa el equipo. Donar e inscribirse exige una cuenta con correo confirmado. La fundación recoge su pedido con el código que le muestra su panel; la tienda lo teclea y confirma la recogida sin foto ni segundo código. Mis donaciones consulta los comprobantes asociados a la cuenta.

El equipo de Ágora revisa altas en `#/moderacion`, con TOTP obligatorio y `aal2` verificado en la base. Hay como máximo dos moderadores en una tabla privada; no son un rol del perfil. Cada consulta de contacto y acción queda registrada. Bloquear una cuenta detiene también la actividad con sesiones previas.

Mi cuenta permite solicitar la baja lógica con confirmación en dos pasos. Se inhabilita el acceso y se ocultan o desvinculan datos de contacto, mientras los pagos y pedidos se conservan. Una organización con operaciones abiertas debe resolverlas antes o acudir al canal ARCO.

Antes de ejecutar los formularios de Auth, configurar hCaptcha: `VITE_CAPTCHA_SITE_KEY` pública en web y el secreto únicamente en Auth o en el proceso local. Sin configuración los formularios quedan cerrados. La llave pública y el secreto deben ser de la misma cuenta de hCaptcha: si no, Auth responde `captcha_failed (sitekey-secret-mismatch)` y la web lo muestra como "No pudimos entrar". El secreto de una cuenta de hCaptcha no se vuelve a ver después de generarlo. Recuperación de contraseña en `#/recuperar`. Los atajos de acceso demo deben permanecer desactivados con captcha; se pueden probar las cuentas ficticias locales desde el formulario normal.

Ver [procedimiento de moderación y configuración](supabase/MODERACION.md) y [criterios de altas](supabase/VERIFICACION-ALTAS.md). Las migraciones AGO-75 y la configuración de Auth se aplicaron al proyecto alojado en diciembre de 2026. La cuenta moderadora tiene su TOTP verificado; el recorrido con cuentas reales sigue pendiente.
