<img src="assets/icon.svg" width="64" height="64" alt="">

# Ágora

Red de apoyo por unidades para organizaciones en México. Una fundación publica lo que necesita eligiendo artículos del catálogo de una tienda, a precio fijo por unidad. Cualquier persona paga unidades con CoDi directo a la tienda y la barra de avance se llena en vivo. La tienda prepara el pedido, la fundación muestra un código y la tienda lo teclea para confirmar la recogida.

Proyecto de Heylin Daniela Hernandez Perez y David Santiago Aldana Gonzalez, creado para Cursor Hackatón México 2026.

> **Demo con datos de ejemplo.** Las organizaciones, tiendas, catálogos, solicitudes, jornadas y publicaciones son ficticios y la interfaz los marca como "ejemplo". Lo único real es el cobro CoDi y su webhook.

**En vivo:** https://agora-hackatonmx.onrender.com/

## Qué hace

- **Solicitudes por unidades.** La fundación elige artículos del catálogo de una tienda aliada. Cada unidad tiene un precio congelado, y el servidor calcula el monto, nunca el cliente.
- **Pago con CoDi** mediante la API de pey: QR, notificación al celular o enlace de pago. El pago se confirma con el webhook firmado y con una consulta a pey, y emite un comprobante con folio.
- **Barra de avance en vivo** con Supabase Realtime.
- **Entrega con código.** La tienda prepara el pedido, lo marca listo y la fundación recoge con un código que la tienda teclea.
- **Roles.** Donante, fundación y tienda. Las altas de fundaciones y tiendas las revisa el equipo desde un panel de moderación con verificación en dos pasos.
- **Comunidad.** Publicaciones de las organizaciones con me gusta y comentarios, y jornadas de voluntariado con cupos.
- **Seguridad y privacidad.** Reglas de acceso por fila en la base, hCaptcha en los formularios de acceso, imágenes sin metadatos y baja de cuenta.

## Tecnología

- **Web:** Vite, React y TypeScript, mobile-first, con tema claro y oscuro. Diseño en [`web/DESIGN.md`](web/DESIGN.md).
- **Backend:** Supabase (Postgres, Auth, Storage, Realtime y Edge Functions de Deno).
- **Pagos:** CoDi con la API de pey.
- **Hosting:** Render (sitio estático) y Supabase.

## Cómo probarlo

1. Abre la web en el celular o en la computadora.
2. Entra a una solicitud de ejemplo marcada con $0.01 por unidad, elige unidades y paga con CoDi. Es un cobro real de un centavo.
3. Cuando pey confirma el pago, la barra de la solicitud sube sola y aparece el comprobante.
4. Para ver los paneles de fundación y tienda, inicia sesión en `#/entrar` con una cuenta de demostración (abajo). El inicio de sesión pide resolver el captcha.

### Cuentas de demostración

| Rol | Correo | Perfil |
|---|---|---|
| Fundación | `fundacion@demo.agora.test` | Casa de la Abuela (ejemplo) |
| Tienda | `tienda@demo.agora.test` | Despensa del Barrio (ejemplo) |
| Donante | `comprador@demo.agora.test` | Donante sin organización |

La contraseña de las tres es pública y solo sirve para la demo: `Agora-demo-2026!`. Un disparador en la base impide cambiarles la contraseña o el correo. No uses estas cuentas con datos reales.

Si alguien logra cambiarlas, se restablecen con la llave `service_role`, que nunca se guarda en el repositorio:

```bash
SUPABASE_URL=https://<ref>.supabase.co SUPABASE_SERVICE_ROLE_KEY=<llave> node scripts/restablecer-cuentas-demo.mjs
```

## Ejecutarlo en local

Requiere Node 20+ y Docker.

```bash
npm install
npm --prefix web install
npx supabase start                          # aplica supabase/migrations y supabase/seed.sql
cp web/.env.example web/.env.local          # pon la llave pública que imprime `npx supabase status`
npm run web
```

El seed crea las tres cuentas de demostración y datos de ejemplo. `npx supabase db reset` rehace la base local desde cero.

## Pruebas

```bash
npx supabase test db                                  # reglas de acceso y flujos en SQL (pgTAP)
npm --prefix web run build && npm --prefix web run lint
node --test web/tests/auth/*.test.ts
cd supabase/functions/crear-cobro && deno task test   # igual en pey-webhook y estado-pago
```

Las pruebas de integración de las funciones (`deno task test:db`) necesitan `AGORA_TEST_DATABASE_URL` apuntando a un stack local. Ver el README de cada función.

## Configuración

Las credenciales van en variables de entorno o en secretos del backend, nunca en el repositorio. Ver `.env.example` y `web/.env.example`.

**Web** (se incrustan al construir, así que cambiarlas exige un nuevo despliegue):

| Variable | Qué es |
|---|---|
| `VITE_SUPABASE_URL` | URL de la API de Supabase |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Llave pública de Supabase |
| `VITE_CAPTCHA_SITE_KEY` | Llave pública (sitekey) de hCaptcha. Sin ella los formularios de entrar y crear cuenta quedan cerrados |
| `VITE_DEMO_AUTH_ENABLED` | `true` muestra botones de acceso por rol; apagado por defecto. Solo sirve con Supabase local o con el host de `VITE_DEMO_AUTH_HOST`, y solo si Auth no tiene captcha |
| `VITE_DEMO_AUTH_HOST` | Host exacto (HTTPS) del Supabase de la demo, por ejemplo `<ref>.supabase.co` |

**Funciones y Auth:**

| Variable | Dónde | Qué es |
|---|---|---|
| `PEY_WEBHOOK_SECRET` | `pey-webhook` | Secreto `whsec_` del webhook en el portal de pey |
| `AGORA_SEGUIMIENTO_SECRET` | `crear-cobro` y `estado-pago` | El mismo valor aleatorio en ambas (mínimo 32 caracteres); firma los tokens del comprobante |
| `PEY_SUCCESS_URL`, `PEY_BACK_URL` | `crear-cobro` | URLs HTTPS de regreso para el enlace de pago |
| `PEY_MAXIMO_CENTAVOS` | `crear-cobro` | Límite por cobro en centavos; por defecto 1 ($0.01) |
| `AGORA_ORIGENES_PERMITIDOS` | funciones | Orígenes de la web que pueden llamar a las funciones |
| Secreto por tienda | `crear-cobro` y `pey-webhook` | JSON con la API key de pey de la tienda; `tiendas_cobro.credencial_ref` guarda solo su nombre |
| Secreto de hCaptcha | Auth de Supabase | Debe ser de la misma cuenta de hCaptcha que `VITE_CAPTCHA_SITE_KEY`; si no, el inicio de sesión falla con `captcha_failed (sitekey-secret-mismatch)` |

## Estructura

```
web/                    aplicación web (Vite, React, TypeScript)
supabase/migrations/    modelo de datos, políticas por fila y funciones SQL
supabase/functions/     crear-cobro, pey-webhook, estado-pago y t17-imagen (Edge Functions)
supabase/tests/         pruebas pgTAP
supabase/seed.sql       cuentas y datos de ejemplo para el entorno local
supabase/datos-ejemplo/ datos de ejemplo e imágenes para un proyecto alojado
scripts/                utilidades, como restablecer las cuentas de demostración
docs/                   arquitectura y guías del piloto
```

## Documentación

- [`PRODUCT.md`](PRODUCT.md): producto, personas y principios.
- [`docs/arquitectura/`](docs/arquitectura/): arquitectura objetivo, modelo de datos, flujos, entornos y claves, retención e inventario.
- [`docs/piloto/`](docs/piloto/): guías para fundaciones y tiendas, demo, carta y acuerdo de uso.
- [`supabase/MODERACION.md`](supabase/MODERACION.md) y [`supabase/VERIFICACION-ALTAS.md`](supabase/VERIFICACION-ALTAS.md): panel de moderación y criterios para aprobar altas.
- [`supabase/MONITOREO.md`](supabase/MONITOREO.md): conciliación de pagos y respaldo manual.

## Cómo funciona el pago

| Pieza | Qué hace | Dónde |
|---|---|---|
| Cobro por QR | `POST /codi/qr`; la web dibuja el QR desde `qrString` | `crear-cobro` |
| Cobro por notificación | `POST /codi/pn` al celular del pagador; el teléfono no se guarda ni se registra | `crear-cobro` |
| Enlace de pago | `POST /payment-link/create`; en la cuenta de prueba solo admite CoDi | `crear-cobro` |
| Webhook firmado | Valida la firma Standard Webhooks; una firma inválida responde 401 | `pey-webhook` |
| Confirmación | Nunca confía solo en el webhook: consulta `GET /transaction/:id` y exige `PAID`, MXN, método y monto exactos | `pey-webhook` |
| Idempotencia | El mismo evento repetido produce un solo efecto | `pey-webhook` |
| Comprobante | Folio `AGORA-0000000`, artículos, unidades, monto, método, fecha y `transactionId`; se consulta con un token firmado de 7 días | `pey-webhook`, `estado-pago` |

Los datos bancarios del pagador que trae el webhook (CLABE, banco, clave de rastreo) se descartan. Cada tienda cobra con su propia credencial de pey, guardada como secreto del backend; la base solo guarda el nombre del secreto.

El cliente nunca escribe pagos, contadores de unidades, pedidos ni campos de moderación (`verificada`, `suspendida`, `retirada`): lo hace el backend con `service_role`. Las tablas nuevas de `public` reciben todos los privilegios por defecto, así que cada migración nueva debe quitarlos y dar solo los necesarios, como en `20261114120100_politicas_acceso.sql`.

## Estado del proyecto

**Real:** el cobro CoDi con la API de producción de pey, el webhook firmado con confirmación e idempotencia, el comprobante, la barra en vivo, las reglas de acceso por fila, los paneles de tienda y fundación, el registro con confirmación de correo, hCaptcha y entrada con Google, y la revisión de altas con verificación en dos pasos.

**Simulado:** los datos de ejemplo, las cuentas de demostración y la tienda de prueba, que cobra a una CLABE pre-autorizada y no es un negocio real. La constancia de jornada es de ejemplo y no tiene valor oficial.

**Pendiente:** una tienda y una fundación reales con la entrega grabada, pruebas en celular real y revisión de accesibilidad, dominio y correo propios, y la constancia de horas de voluntarios.
