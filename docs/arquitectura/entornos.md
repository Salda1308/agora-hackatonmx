# Entornos, claves, respaldos e incidentes

Este documento describe dónde corre Ágora, qué claves existen, cómo se rotan y qué hacer cuando algo falla. Complementa a [inventario.md](inventario.md) (qué hay) y a [arquitectura-objetivo.md](arquitectura-objetivo.md) (qué decidimos). Los procedimientos paso a paso del panel alojado viven en el equipo, fuera del repositorio.

Solo se describen entornos que existen. No hay entorno de pruebas separado: las pruebas corren contra una base local (`npx supabase start`).

## 1. Local

- Web: Vite en `web/`, con `npm run web` (puerto 5173).
- Base y funciones: `npx supabase start` levanta Postgres, Auth y Storage en la máquina del desarrollador.
- Funciones Edge: se sirven desde el mismo `supabase start`. Las variables de las funciones se leen del entorno local de Supabase (por confirmar la ruta exacta del archivo local de secretos de funciones, que no se documenta aquí para no guiar a copiar valores).
- Variables de la web: `web/.env.local`, copiado de `web/.env.example`. Ese archivo nunca se sube al repositorio.
- Pruebas: `npx supabase test db` y `python3 scripts/probar-db-local.py` (ver [supabase/MODERACION.md](../../supabase/MODERACION.md)). Las pruebas que usan `AGORA_TEST_*` no deben apuntar al alojado.

Regla: ningún valor real se escribe en el repositorio, en la documentación ni en mensajes. Solo se escriben nombres.

## 2. Alojado

- Base de datos y Auth: un solo proyecto de Supabase, plan Free. No hay copia de prueba ni de respaldo automático (límite declarado, ver sección 5).
- Funciones Edge: `crear-cobro`, `estado-pago`, `pey-webhook` y `t17-imagen`. Las tres primeras se despliegan sin verificación de JWT (`--no-verify-jwt`) porque autentican por su cuenta. `t17-imagen` usa la verificación normal (por confirmar en el panel).
- Esquemas: `public` (datos de la app) y `privado` (moderadores y tablas internas). `privado` no se expone por la API.
- Storage: buckets `publicaciones` y `entregas`. El acceso S3 de Storage permanece desactivado.
- Auth: captcha hCaptcha activo, MFA TOTP activo, contraseña mínima de 10 caracteres, confirmación de correo activa, cambio seguro de contraseña activo. Site URL y URLs de redirección apuntan a la URL de Render mientras no exista el dominio.
- Correo: SMTP de Gmail como puente provisional (D13 en [arquitectura-objetivo.md](arquitectura-objetivo.md)). La contraseña de aplicación vive solo en el panel de Auth.
- Pausa del proyecto: en el plan Free, Supabase pausa el proyecto tras 7 días sin actividad (por confirmar si la reactivación y los tiempos siguen vigentes). Por eso existe la visita periódica (D1).

## 3. Render

- Sirve la web estática (`web/`). URL actual: `https://agora-hackatonmx.onrender.com/`.
- Dominio objetivo: `agoramx.app`. Santiago administra el DNS. Al cambiar de dominio, Site URL, URLs de redirección, `AGORA_ORIGENES_PERMITIDOS` y la URL de éxito y regreso de pey cambian en el mismo paso (ver `procedimiento-alojado.md` del equipo).
- Variables de Render: son las `VITE_*` de la web. Como Vite las incrusta en el build, cambiar una variable exige un nuevo despliegue.
- Plan: Render gratuito. Los límites del plan y el comportamiento de suspensión por inactividad son por confirmar.
- No hay `render.yaml` en el repositorio (ver [inventario.md](inventario.md)). La configuración del servicio (tipo, rama, comando de build) se confirma en el panel de Render.

## 4. Claves y secretos

Esta tabla lista nombres. Los valores nunca se documentan, nunca se copian a un chat y nunca se escriben en el repositorio.

Columnas: nombre, dónde vive, quién lo usa, cómo se rota, qué se rompe al rotar.

| Nombre | Dónde vive | Quién lo usa | Cómo se rota | Qué se rompe al rotar |
|---|---|---|---|---|
| `SUPABASE_DB_URL` | Secretos de funciones (panel de Supabase) | `crear-cobro`, `estado-pago`, `pey-webhook` | Cambiar la contraseña de la base en el panel y actualizar el secreto de funciones | Las funciones no consultan la base hasta actualizarlo |
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Panel de Supabase (API) | `crear-cobro` | Se rotan en el panel de Supabase; la clave anon se usa como publishable | Las llamadas de `crear-cobro` fallan hasta actualizar el secreto |
| `PEY_WEBHOOK_SECRET` | Secretos de funciones | `pey-webhook` (firma de un solo secreto) | Agregar el secreto nuevo a `PEY_WEBHOOK_SECRETS`, cambiarlo en pey, luego quitar el anterior | Los avisos de pey se rechazan con 401 si no coinciden |
| `PEY_WEBHOOK_SECRETS` | Secretos de funciones (lista separada por comas) | `pey-webhook`, que lo combina con `PEY_WEBHOOK_SECRET` y elimina duplicados (`pey-webhook/firma.ts`) | Ver `PEY_WEBHOOK_SECRET`. Cada tienda con su propia clave de pey necesita su secreto en esta lista | Avisos de esa tienda rechazados; pagos se quedan sin confirmar (alerta A1 o A2) |
| `AGORA_SEGUIMIENTO_SECRET` | Secretos de funciones; el mismo valor en `crear-cobro` y `estado-pago` (mínimo 32 caracteres) | `crear-cobro`, `estado-pago` | Cambiarlo en ambas funciones en el mismo paso | Los enlaces de seguimiento emitidos antes dejan de validar (por confirmar si caducan de otro modo) |
| `AGORA_ORIGENES_PERMITIDOS` | Secretos de funciones (lista separada por comas) | Funciones que usan CORS (`_shared/cors.ts`); si no existe, aplica la lista por omisión del código | Cambiarla cuando cambie el dominio; no es secreta pero se administra igual | Un origen no listado recibe error de CORS en el navegador |
| `PEY_TIENDA_<SLUG>` (una por tienda) | Secretos de funciones. Su nombre queda en `tiendas_cobro.credencial_ref` | `crear-cobro` y `pey-webhook` leen la clave de la tienda. Valor JSON con `apiKey` y `useLinkedAccount` o `bankAccountId` (nunca ambos) | Procedimiento `rotar_cobro` en [supabase/MODERACION.md](../../supabase/MODERACION.md) | Los cobros de esa tienda fallan (502 `PEY_RECHAZO_COBRO` o 503 `CONFIGURACION_INCOMPLETA`) |
| `PEY_MAXIMO_CENTAVOS` | Secretos de funciones | `crear-cobro` | Cambio de configuración, no de clave. Valor decidido: 20000 (por confirmar la moneda y el tope en la decisión de producto) | Un valor distinto cambia el monto máximo aceptado |
| `PEY_SUCCESS_URL`, `PEY_BACK_URL` | Secretos de funciones | `crear-cobro` | Se cambian al mover el dominio | El pagador regresa a una URL incorrecta |
| `AGORA_CAPTCHA_SECRET` | Panel de Auth (hCaptcha) | Auth, vía `config.toml` (`auth.captcha`) | Rotar en hCaptcha y en el panel de Auth | Registro e inicio de sesión fallan hasta actualizar |
| Contraseña de aplicación de Gmail | Panel de Auth, sección SMTP | Auth (envío de correo de confirmación y recuperación) | Generar una nueva en la cuenta de Gmail y cambiarla en el panel | Los correos de Auth dejan de enviarse |
| `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY` | Render (variables del build) | Web | Se rotan en Supabase y se vuelve a desplegar Render | La web no conecta hasta el nuevo despliegue |
| `VITE_CAPTCHA_SITE_KEY` | Render (variable del build) | Web | Igual que la anterior | El captcha no se muestra hasta el nuevo despliegue |
| `VITE_DEMO_AUTH_ENABLED`, `VITE_DEMO_AUTH_HOST` | Variables del build | Web (cuentas de demostración) | Cambio de configuración | Sin acceso a las cuentas de demostración |
| `SUPABASE_SERVICE_ROLE_KEY` | Solo en la máquina del operador que corre scripts (`scripts/restablecer-cuentas-demo.mjs`, `supabase/datos-ejemplo/subir-imagenes.mjs`) | Scripts de operación. Nunca en la web ni en Render | Rotar en el panel de Supabase y actualizar la máquina del operador | Los scripts fallan. Esta clave salta RLS: no debe estar en el navegador |
| Claves S3 de Storage | Panel de Supabase | No usadas en el alojado (acceso S3 desactivado) | No aplica mientras esté desactivado | No aplica |
| `OPENAI_API_KEY` | Referenciada en `supabase/config.toml` (Studio) | Por confirmar si Ágora la usa | Por confirmar | Por confirmar |
| `AGORA_TEST_*`, `R1_*`, `T17_*`, `T18_*`, `T05_*`, `PLAYWRIGHT_*`, `D7_FIXTURE_PORT` | Entorno local del desarrollador | Solo pruebas | No aplica | No aplica. Nunca apuntan al alojado |

Modelo de credenciales de cobro: en el código, cada tienda tiene su propia clave de pey (una por tienda, en su propio secreto). El modelo de plataforma de pey (si la cuenta que cobra es de Ágora o de la tienda, y quién recibe los fondos) es distinto y debe confirmarse con asesoría legal y con pey antes del piloto. Hasta entonces, cualquier texto público sobre cómo se cobra es por confirmar.

Regla de rotación: las claves se rotan por evento (sospecha de fuga, salida de una persona con acceso, cambio de tienda o cambio de dominio). Además, un recordatorio mensual revisa que todas sigan vigentes (ver sección 5 y `supabase/MODERACION.md`).

## 5. Respaldos y monitoreo

- Respaldos: no hay respaldo automático en el plan Free. Este es un límite declarado (D2). El respaldo manual (volcado y restauración) está en `supabase/MONITOREO.md`. La restauración se probó solo en local; probarla contra el alojado no es parte del alcance actual (por confirmar).
- Visita a Supabase: cada 2 o 3 días (D1), para que el proyecto no quede pausado por inactividad. Se registra en el recordatorio del equipo.
- Revisión diaria de alertas A1 a A8 (D4 y D5), con la severidad de [arquitectura-objetivo.md](arquitectura-objetivo.md) sección 6. Las alertas Crítica y Alta se atienden el mismo día.
- Recordatorio mensual: revisar la tabla de claves (sección 4), confirmar que cada nombre sigue existiendo y que ninguna clave de un empleado que ya no está sigue activa.
- Correo provisional: Gmail tiene un límite diario de envíos (por confirmar la cifra oficial). Si los correos de confirmación se retrasan o se marcan como spam, se atiende como incidente. Cuando Supabase liste un proveedor de correo compatible con el dominio `agoramx.app`, se migra a él (D13).

## 6. Incidentes (apartado F)

Los escenarios y quién responde están en el documento del equipo `incidentes.md` (no versionado). Resumen de lo que este documento fija:

- Webhook caído (A2): el moderador detecta con A1 y A2. Si se acumulan cobros atascados en un día, deja de publicar solicitudes con cobro (D12). No hay reembolsos por la plataforma (D9): el pagador se atiende por el canal de contacto visible de la tienda o de Ágora.
- Pagos sin conciliar (A1 o A3): se consulta con la consulta de pagos sin conciliar (migración `20261210150000_pagos_sin_conciliar.sql`) y se concilia con la tienda.
- Fuga de un secreto: se rota el secreto afectado (sección 4) y se registra en `acciones_moderacion`.
- Cobro erróneo, tienda que no entrega o solicitud cancelada con pagos: se atiende según el procedimiento de moderación.
- Cada incidente deja constancia en `acciones_moderacion`, que es de solo agregar (migración `20261202110000`: no permite UPDATE, DELETE ni TRUNCATE).

Un pago queda marcado como atascado tras 15 minutos en estado `creado` (decisión del 2026-12-10); el umbral se puede cambiar en cada consulta.
