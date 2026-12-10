# Crear cobro por solicitud (T03)

Edge Function `POST /functions/v1/crear-cobro`. El cliente elige unidades; el
servidor calcula centavos con el precio congelado de `solicitud_articulos`. No
cambia el esquema, las políticas, el webhook ni la web.

## Petición y respuesta para T05

```json
{
  "solicitudId": "<uuid>",
  "metodo": "qr",
  "articulos": [{ "solicitudArticuloId": "<uuid>", "unidades": 1 }]
}
```

Métodos: `qr`, `push`, `link`. Solo `push` exige `phoneNumber`, cadena de diez
dígitos. El teléfono se usa en el POST a pey y no se guarda, registra ni
devuelve. Se permiten entre uno y diez artículos distintos por intento, con
unidades enteras positivas. Cualquier campo extra se rechaza, incluidos
`amount`, precios, `numRef`, `metadata`, cuenta bancaria y URLs de retorno.

Respuesta HTTP 201, común a las tres vías:

```json
{
  "pagoId": "<uuid>",
  "numRef": "123",
  "metodo": "qr",
  "montoCentavos": 1,
  "moneda": "MXN",
  "estado": "creado",
  "id": "<id pey>",
  "qrString": "<payload>",
  "qrImage": "<PNG base64 o null>"
}
```

Campos adicionales según la vía:

| Método | Campos                                                       |
| ------ | ------------------------------------------------------------ |
| `qr`   | `id` (codiQrId), `qrString`, `qrImage`                       |
| `push` | `transactionId`, `codiId`                                    |
| `link` | `id` (paymentLinkId), `url` (checkout HTTPS de app.mipey.mx) |

Pey puede devolver `qrImage: null` aun con `generateImage: true`. En ese caso el
cliente debe dibujar el QR a partir de `qrString`, sin crear otro cobro. El
estado `creado` nunca significa pagado. La redirección de checkout tampoco
confirma el pago: esa confirmación pertenece a T04.

Errores `{ "error": { "codigo": "…", "mensaje": "…" } }`:

| HTTP      | Significado                                                               |
| --------- | ------------------------------------------------------------------------- |
| 400       | JSON/campos inválidos, UUID repetido o artículo ajeno a la solicitud      |
| 404       | Solicitud no publicada o actores no disponibles/verificados               |
| 409       | Unidades ya pagadas o reservadas por otro intento                         |
| 413 / 415 | Cuerpo mayor a 16 KiB / tipo distinto de JSON                             |
| 422       | Total calculado superior al límite del servidor                           |
| 429       | `DEMASIADOS_PAGOS_PENDIENTES` o `DEMASIADOS_INTENTOS` (límites de T20)    |
| 503       | Cuenta/configuración incompleta o DB no disponible                        |
| 502       | Pey rechazó explícitamente la petición; pago `fallido` y reserva liberada |
| 202       | Creación incierta: conservar `pagoId`, no repetir automáticamente         |

502 y 202 incluyen además los campos comunes de la respuesta y el error
`PEY_RECHAZO_COBRO` o `COBRO_INCIERTO`. HTTP 202 conserva `estado: "creado"` y
la reserva. Un timeout, un error 5xx, un rechazo no reconocido, JSON inválido o
un fallo al persistir la respuesta **pueden ocurrir después de crear el cobro**.
No hay reintentos de POST ni garantía de idempotencia ante peticiones repetidas
del cliente. Deshabilitar el botón mientras se envía y conservar `pagoId`.

## Configuración del servidor

- `AGORA_ORIGENES_PERMITIDOS`: orígenes web separados por comas, sin rutas.
  Ejemplo: `https://agoramx.app,http://localhost:5173`. Sin configurar usa la
  lista de `../_shared/cors.ts`: `https://agoramx.app`,
  `https://agora-hackatonmx.onrender.com`, `http://127.0.0.1:5173` y
  `http://localhost:5173`. Refleja únicamente un origen permitido, añade
  `Vary: Origin` y responde OPTIONS con 204. Los demás orígenes no reciben
  `Access-Control-Allow-Origin`. CORS no sustituye la sesión del donante.
- `SUPABASE_DB_URL`: conexión PostgreSQL proporcionada por Supabase al runtime;
  para el pool transaccional se desactivan prepared statements. La cuenta de
  conexión debe poder asumir el rol `service_role` (la conexión predeterminada
  de Supabase puede hacerlo). La reserva lee `tiendas_cobro` con ese rol.
- `PEY_MAXIMO_CENTAVOS`: entero 1..100000000, **predeterminado 1 ($0.01)**. Si
  los artículos suman más, rechaza; nunca ajusta artificialmente el importe.
- `PEY_SUCCESS_URL`, `PEY_BACK_URL`: URLs HTTPS de la aplicación, obligatorias
  para `link`. Son configuración fija, no entradas del donante.
- `tiendas_cobro.credencial_ref`: nombre de un secreto del runtime. Por ejemplo,
  `PEY_TIENDA_DEMO`, cuyo valor es JSON, con **valores reales solo en
  secretos**:

```json
{ "apiKey": "<secreto pey de esta tienda>", "useLinkedAccount": true }
```

`useLinkedAccount: true` declara que la API key pertenece a la tienda y que su
cuenta vinculada es el destino correcto. Es necesario para payment links, porque
`/payment-link/create` no admite `bankAccountId`. Para QR/push se puede usar
alternativamente `{ "apiKey": "<secreto>", "bankAccountId": "<ULID>" }`. Ambas
declaraciones a la vez se rechazan para evitar dos destinos posibles. No existe
fallback a una API key global ni a una cuenta recibida del cliente. La relación
de credencial y cuenta debe configurarla el operador tras verificar la cuenta de
la tienda en pey. El esquema guarda solo los últimos cuatro dígitos de CLABE; no
hace falta agregar una columna con la CLABE completa.

El flujo de donante es autenticado. Para habilitarlo al desplegar, Supabase necesita
validar la sesión en Auth mediante el access token recibido. Si el despliegue usa
`--no-verify-jwt` por compatibilidad con las llaves nuevas, la comprobación del
handler sigue siendo obligatoria y rechaza tokens ausentes o inválidos. CORS permite
las llamadas desde web. La función exige una cuenta donante confirmada y activa;
los límites de abuso están en la sección de T20. **Este ticket entrega código
local; no despliega ni crea cobros reales.**

## Persistencia y contrato para T04

1. En una transacción SQL toma bloqueo de solicitud y de los artículos, verifica
   organizaciones, disponibilidad y configuración, calcula el total y escribe
   `pagos` + `pago_articulos`. La secuencia existente asigna `num_ref` único.
2. Tras COMMIT, realiza una sola llamada a pey. No mantiene bloqueos durante la
   llamada HTTP. Metadata plana: `pago_id`, `solicitud_id`, `tienda_id`,
   `num_ref`, `concept` y `articulo_N = "<solicitud_articulo_id>:<unidades>"`.
   Cumple el límite de 50 campos y 500 caracteres de pey sin truncar el detalle.
3. Guarda únicamente identificadores de la respuesta, no cuerpos completos,
   teléfono, CLABE, token, datos del pagador, imagen ni payload del QR.

`pagos.metadata` contiene `version: 1`, `concept`,
`articulos: [{ solicitudArticuloId, unidades }]` y `pey`:

- QR: `{ estado: "creado", codiQrId, expiration_seconds: 600 }`.
- Push: `{ estado: "creado", codiId, transactionId, expiration_seconds: 600 }`;
  también `pagos.pey_transaccion_id`.
- Link: `{ estado: "creado", paymentLinkId, expiration_seconds: null }`;
  `clientReferenceId` en pey es `pagos.id`. No tiene `numRef` ni `concept` como
  parámetros propios: se envían como metadata.
- Antes de recibir respuesta: `pey.estado = "reservado"`.
- Respuesta incierta: `pey.estado = "incierto"`.
- Rechazo definitivo: `pey.estado = "rechazado"`, `pagos.estado = "fallido"`.

Correlacionar por `pago_id` de metadata / `externalMetadata`, `numRef`,
`clientReferenceId` o identificador pey según el evento. El webhook puede llegar
antes de guardar los identificadores; `pago_id` y el detalle ya existen. Al
guardar el resultado la función conserva `estado`, `pagado_en`, una transacción
ya asignada y las demás claves de metadata del webhook.

Un pago `creado` reserva unidades solo durante 15 minutos desde `creado_en`
(T20; ver la sección de límites de abuso). Pasado ese plazo deja de reservar,
pero **su estado no cambia**: sigue en `creado` y el webhook aún puede
confirmarlo. El link no tiene vencimiento documentado y un push puede quedar
PENDING incluso después de que el banco muestre "pagado"; por eso nada lo marca
como `expirado` sin evidencia de pey.

Para confirmar un pago, T04 debe actualizar pago y contadores de artículos **en
una sola transacción**, tomando los artículos en orden de id, antes del pago.
Así la reserva observa los contadores y estados de forma coherente y se evitan
bloqueos circulares. Este ticket no confirma ni incrementa unidades.

Cada intento con reserva emite una línea JSON en `console.log`, con
`evento: "crear-cobro"`, `resultado` (`creado`, `rechazado` o `incierto`),
`pagoId`, `solicitudId`, `tiendaId`, `numRef`, `metodo`, `montoCentavos` y
`moneda`. Es una lista cerrada: no registra `phoneNumber`, teléfono, datos
bancarios, credenciales, tokens de seguimiento, cuerpos de Pey ni excepciones.
Un fallo al guardar el resultado o marcar el intento se registra como incierto.
No existe un pago que registrar si la petición falla antes de reservar.
Consulta y seguimiento manual: [MONITOREO.md](../../MONITOREO.md).

## Verificación local (sin API de pey)

Desde esta carpeta, con Deno 2:

```sh
npx -y deno@2 task check
npx -y deno@2 task test
AGORA_TEST_DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:54322/postgres npx -y deno@2 task test:db
```

La prueba DB requiere el stack local de T02 con ambas migraciones aplicadas.
Crea fixtures de ejemplo identificados por UUID y los elimina al terminar;
consume algunos valores de secuencia. No instala migraciones ni modifica RLS. El
permiso de red se limita a Postgres local y el transporte pey es simulado. Las
pruebas unitarias se ejecutan sin permiso de red.

Las pruebas reales de $0.01 por cada vía quedan pendientes: necesitan
autorización del despliegue y confirmación del usuario antes de **cada** POST a
pey. Para push, solicitar el número mediante `request_secret`, sin guardarlo ni
registrarlo.

## Seguimiento del donante (T05, autorizado 2026-11-14)

Las respuestas 201, 202 y 502 que contienen `pagoId` incluyen ahora
`seguimientoToken`. Es un token HMAC-SHA256 ligado a ese pago, válido 7 días.
Requiere `AGORA_SEGUIMIENTO_SECRET` (al menos 32 caracteres aleatorios) tanto en
`crear-cobro` como en `estado-pago`; sin él el runtime falla cerrado antes de
aceptar cobros. No se envía a pey ni se guarda en metadata. No ponerlo en URLs,
logs ni analítica. La web conserva el intento solo en sessionStorage de la
pestaña, sin teléfono. Cambiar el secreto invalida todos los tokens anteriores.
Ver `../estado-pago/README.md` para consulta pública sin relajar RLS.

## Límites de abuso (T20, hallazgo A1 de T13)

- **Reserva con caducidad**: solo los pagos `creado` con `creado_en` de los
  últimos 15 minutos (`RESERVA_MINUTOS` en `store.ts`) descuentan unidades. El
  QR y el push de pey caducan a los 600 segundos; los 5 minutos extra cubren
  latencia del banco.
- **Pago tardío**: un pago viejo nunca se borra ni se marca `expirado`. Si pey
  lo confirma después, `pey-webhook` lo trata igual que a cualquier `creado`:
  - si aún caben sus unidades, queda `pagado` y suma a la barra como siempre;
  - si mientras tanto otro donante pagó esas unidades, el webhook no lo
    sobrevende: deja el pago en `creado` y anota la anomalía `excede_cantidad`
    en `pagos.metadata.anomalias` con el `transactionId` y el monto. El dinero
    ya llegó a la tienda; el equipo lo concilia a mano (reembolso o asignación a
    otro artículo). No se pierde el registro.
- **Tope por solicitud**: máximo 3 pagos `creado` recientes a la vez por
  solicitud (`MAX_PENDIENTES_POR_SOLICITUD`); el cuarto recibe 429
  `DEMASIADOS_PAGOS_PENDIENTES`. Los `fallido` y los viejos no cuentan.
- **Tope por origen**: 20 intentos por ventana de 10 minutos
  (`MAX_COBROS_POR_ORIGEN`, `VENTANA_ORIGEN_SEGUNDOS`); el siguiente recibe 429
  `DEMASIADOS_INTENTOS`. Cuentan también los intentos rechazados. La clave es un
  HMAC-SHA256 de la IP con `AGORA_SEGUIMIENTO_SECRET`; la IP no se guarda. Se
  toma de `cf-connecting-ip`, `x-real-ip` o el primer valor de
  `x-forwarded-for`, así que es de mejor esfuerzo: quien controle esas cabeceras
  puede rotarla. Sin IP no se aplica este tope (los otros dos sí). El conteo
  vive en `privado.limites_cobro` (migración
  `20261114203000_limites_abuso.sql`), solo para `service_role`; las filas de
  más de una hora se borran en cada intento.
- La función depende de esa tabla: **aplicar la migración antes de desplegar**
  esta versión, o cada cobro con IP responderá 503.
- Mantener `PEY_MAXIMO_CENTAVOS` bajo en la demo sigue siendo la tercera
  barrera.

## Cuenta obligatoria, AGO-75

Enviar `Authorization: Bearer <access_token>` de la persona que dona. El handler verifica el token contra Auth y toma el UUID de la respuesta verificada. No acepta el titular en el cuerpo. La base comprueba que sea donante, tenga correo confirmado y no esté bloqueado, incluso al insertar el pago.

`pagos.donante_id` guarda esa identidad. Las organizaciones no leen esa columna ni metadata. Cada cuenta tiene un máximo de 20 intentos de cobro por ventana de 10 minutos, además del límite por origen ya existente. Cambiar de IP o no enviar cabeceras de origen no evita el conteo de cuenta.

Aplicar las migraciones de AGO-75 antes de actualizar esta función. No se modifica el webhook ni la lógica de meta o generación de pedidos. Los pagos históricos sin titular conservan su estado y pueden seguir recibiendo actualizaciones del proveedor.
