# Recorridos del dinero y la entrega en Ágora

Cómo viaja el dinero desde que alguien dona hasta que la fundación recibe lo
pagado, y qué pasa cuando algo falla. Versión del 2026-12-10, escrita contra el
código vigente (funciones de pago en `supabase/functions/` y migraciones de
`supabase/migrations/`). Tras AGO-75 la entrega no tiene repartidor ni fotos de
entrega: la fundación recoge directamente en la tienda con un código.

Esta es la parte pública. No incluye detalles internos de seguridad ni los
riesgos abiertos, que se siguen en el tablero del equipo. Lo legal dice "por
confirmar con asesoría legal"; este documento no es asesoría legal.

## Estados

- **Pago** (`pago_estado`): `creado`, `pagado`, `fallido`, `expirado`.
- **Pedido** (`pedido_estado`): `preparando`, `listo`, `recogido`, `entregado`.
- **Solicitud** (`solicitud_estado`): `borrador`, `publicada`, `cerrada`, `cancelada`.

En el flujo actual un pedido pasa de `preparando` a `listo` y luego directo a
`entregado`; `recogido` quedó del flujo anterior con repartidor y ya no se usa.
Un pago `creado` no se libera solo por tiempo.

Una solicitud se publica con una **fecha límite** (futura, máximo 20 días). Se
cierra sola cuando se pagan todas las unidades (motivo `meta`) o cuando vence su
fecha sin alcanzarla (motivo `vencimiento`). La tienda solo puede marcar un pedido
`listo` cuando su solicitud ya está `cerrada` (recorrido 5).

## 1. Donar con sesión

Donar exige una cuenta con correo confirmado. La persona elige unidades y método
de cobro (QR, aviso al celular o enlace), y la plataforma reserva esas unidades y
pide el cobro a pey.

```mermaid
sequenceDiagram
    autonumber
    actor D as Donante (con sesión)
    participant W as Web
    participant CC as crear-cobro
    participant DB as Base de datos
    participant P as pey

    D->>W: Elige unidades y método
    W->>CC: Solicita el cobro (con su sesión)
    CC->>DB: Verifica cuenta donante activa y límites de abuso
    alt Cuenta inhabilitada o no es donante
        CC-->>W: Error (cuenta inhabilitada)
    else Demasiados intentos o pagos en curso
        CC-->>W: Error (reintentar más tarde)
    else Solicitud no disponible o monto fuera del tope
        CC-->>W: Error (solicitud/monto)
    else Todo en orden
        CC->>DB: Reserva las unidades 15 minutos y crea el pago ("creado")
        CC->>P: Pide el cobro con la cuenta de la tienda
        P-->>CC: Datos de pago (QR / aviso / enlace)
        CC-->>W: Pago creado y seguimiento
    end
    W-->>D: Muestra el cobro y consulta el estado
```

El pago nace **creado** y la reserva de unidades dura 15 minutos: si no se paga,
las unidades vuelven a quedar disponibles. Las unidades se cuentan como pagadas
solo cuando pey confirma (recorrido 2).

Fallos posibles al crear el cobro: cuenta inhabilitada o que no es donante
(`CUENTA_INHABILITADA`), solicitud que no admite pagos (`SOLICITUD_NO_DISPONIBLE`),
monto fuera del tope del servidor (`MONTO_FUERA_DE_LIMITE`, el tope lo fija
`PEY_MAXIMO_CENTAVOS`), demasiados intentos por cuenta o IP (`DEMASIADOS_INTENTOS`)
y demasiados pagos en curso de la misma solicitud (`DEMASIADOS_PAGOS_PENDIENTES`).

## 2. Aviso de pago (confirmación)

Cuando el cobro se paga, pey avisa a la plataforma. El aviso está firmado y la
plataforma confirma el pago consultando a pey antes de darlo por bueno. El
proceso es idempotente: **si el mismo aviso llega dos veces, el webhook responde
200 sin volver a consultar a pey ni contar el pago otra vez**.

```mermaid
sequenceDiagram
    autonumber
    participant P as pey
    participant WH as pey-webhook
    participant DB as Base de datos

    P->>WH: Aviso de pago (firmado)
    alt Firma inválida
        WH-->>P: 401 (no se procesa)
    else Firma válida
        WH->>DB: Busca el pago del aviso
        alt Pago desconocido
            WH-->>P: 200 (se registra, no financia)
        else Pago ya confirmado con este mismo aviso
            WH-->>P: 200 (duplicado, sin consultar a pey)
        else Pago por confirmar
            WH->>P: Consulta la transacción
            alt Pagada y todo cuadra
                WH->>DB: Suma unidades pagadas y marca el pago "pagado" (guarda el folio en el comprobante)
                Note over DB: Un disparador crea el pedido ("preparando")
                WH-->>P: 200 (ok)
            else Aún pendiente o error temporal
                WH-->>P: 503 (pey reintenta, el pago sigue "creado")
            else Monto, moneda o correlación no cuadran
                WH->>DB: Anota la anomalía, no financia
                WH-->>P: 200 (ok)
            end
        end
    end
```

Resultado cuando confirma: pago **pagado**, folio guardado en el comprobante del
pago, y un disparador (`pagos_crear_pedido`) crea el pedido en **preparando** — el
webhook no crea el pedido directamente. Si la tienda está suspendida, el pago se
confirma pero no se crea pedido (lo revisa moderación). El cuerpo de la respuesta
a pey es siempre un texto corto (`ok`/`retry`), no el folio.

## 3. La tienda prepara y marca listo

La tienda ve sus pedidos y, cuando termina de preparar uno, lo marca listo. Solo
puede marcarlo listo si la solicitud ya está **cerrada** (porque se alcanzó la
meta o venció su fecha límite; ver recorrido 5): con la meta entrega todo, al
vencer entrega solo lo pagado.

```mermaid
sequenceDiagram
    autonumber
    actor T as Tienda
    participant DB as Base de datos
    T->>DB: Marca el pedido como listo
    alt La solicitud ya está cerrada
        DB->>DB: Pedido "preparando" → "listo"
    else La solicitud sigue publicada
        DB-->>T: Error (aún no cumple meta ni venció)
    end
```

Resultado: pedido **listo** (cuando la solicitud está cerrada).

## 4. La fundación recoge con el código y la tienda cierra la entrega

La fundación ve un código de recogida para cada pedido listo. Lo presenta en la
tienda; la tienda teclea el código para cerrar la entrega. Un código incorrecto
cuenta como intento y, a los cinco intentos, la recogida se bloquea. Para
destrabarla no hay una función: el equipo lo hace a mano con SQL
(`service_role`), borrando la fila de `privado.intentos_recogida` del pedido.

```mermaid
sequenceDiagram
    autonumber
    actor F as Fundación
    actor T as Tienda
    participant DB as Base de datos

    F->>DB: Consulta el código de su pedido listo
    F->>T: Presenta el código
    T->>DB: Confirma la recogida con el código
    alt Código correcto
        DB->>DB: Pedido "listo" → "entregado"
        DB->>DB: Suma las unidades entregadas
    else Código incorrecto
        DB->>DB: Cuenta el intento (bloquea en el 5.º)
    end
```

Resultado: pedido **entregado**. No se toman fotos de entrega.

## 5. Ciclo de la solicitud: cierre, vencimiento y cancelación

Una solicitud publicada se cierra sola de dos maneras (migración
`20261210100000_ciclo_solicitud.sql`):

- **Meta cumplida:** al pagarse la última unidad, un disparador cierra la
  solicitud con motivo `meta`.
- **Vencimiento:** el backend ejecuta `cerrar_solicitudes_vencidas()` de forma
  periódica; cierra con motivo `vencimiento` las publicadas cuya fecha límite ya
  pasó. **Esta entrega no instala un cron**: si hay uno configurado fuera del
  repo (p. ej. en Supabase), debe quedar documentado por quien lo instale.

La tienda solo marca `listo` tras el cierre (recorrido 3): con la meta entrega
todo, al vencer entrega solo lo pagado.

Cancelación:

- **La fundación** cancela con `cancelar_solicitud`, pero **solo si no hay pagos,
  reservas ni pedidos**. Con cualquier pago, la función falla.
- **Moderación** cancela con pagos mediante `cancelar_solicitud_moderacion`
  (solo `service_role`), con motivo obligatorio y registro en
  `acciones_moderacion`. La tienda entrega lo ya pagado; **sin reembolsos**
  (AGO-25 D9).

Una solicitud `cerrada` o `cancelada` no se reabre (lo impone un disparador).

```mermaid
sequenceDiagram
    autonumber
    participant DB as Base de datos
    actor BK as Backend periódico
    actor F as Fundación
    actor M as Moderación

    alt Se paga la última unidad
        DB->>DB: Solicitud "publicada" → "cerrada" (meta)
    else Vence la fecha límite
        BK->>DB: cerrar_solicitudes_vencidas()
        DB->>DB: Solicitud "publicada" → "cerrada" (vencimiento)
    else La fundación cancela sin pagos
        F->>DB: cancelar_solicitud
        DB->>DB: Solicitud → "cancelada" (fundacion)
    else Moderación cancela con pagos
        M->>DB: cancelar_solicitud_moderacion (motivo + registro)
        DB->>DB: Solicitud → "cancelada" (moderacion)
        Note over DB: La tienda entrega lo pagado, sin reembolso
    end
```

Política decidida, ya en el código:

- Al vencer o cancelar con pagos, la tienda entrega lo ya pagado (recorridos 3 y
  4); no se devuelve dinero por la plataforma.
- La fundación no puede cancelar una solicitud con pagos: eso queda en manos de
  moderación, con motivo y actor registrados.
- Nada se borra: las solicitudes se cierran o cancelan con fecha y motivo.

Lo que sigue abierto:

- **Programación del vencimiento:** quién y cada cuánto ejecuta
  `cerrar_solicitudes_vencidas()`. No hay cron en el repo.
- **Canalización de una devolución** (cobro erróneo, falta de entrega, solicitud
  cancelada), sin prometer que alguien responde. *Por confirmar con asesoría
  legal.*
- **Tienda que cobra y no entrega:** moderación invalida su cuenta; la devolución
  es entre la persona y la tienda. Ágora no responde por ese dinero.

## Qué pasa cuando algo falla

| Recorrido | Qué falla | Estado que queda | Quién lo atiende |
|---|---|---|---|
| 1 Donar | Cuenta inhabilitada, solicitud no disponible, monto fuera del tope, demasiados intentos o pagos en curso | Sin pago | El donante corrige y reintenta; la tienda completa su cuenta |
| 1 Donar | pey rechaza el cobro | Pago `fallido` | El donante reintenta; no hay cargo |
| 1 Donar | pey no responde | Pago `creado` (incierto) | Conciliación; no reintentar en automático |
| 2 Aviso | Firma inválida | Nada (401) | Revisar la configuración del webhook |
| 2 Aviso | El aviso no llega | Pago `creado`, sin pedido | Conciliación: reenvío del aviso o consulta manual |
| 2 Aviso | El aviso llega dos veces | Pago `pagado` sin cambios | Automático: 200 sin volver a contar |
| 2 Aviso | Pago desconocido para el aviso | Sin efecto (200) | Se registra; revisión manual si se repite |
| 2 Aviso | Monto, moneda o correlación no cuadran | Pago `creado` + anomalía | Revisión manual; no se financia |
| 3 Preparar | La tienda no prepara | Pedido `preparando` | Moderación contacta a la tienda |
| 4 Recoger | La fundación no recoge | Pedido `listo` | Moderación contacta a la fundación |
| 4 Recoger | Código incorrecto 5 veces | Pedido `listo`, bloqueado | El equipo destraba a mano con SQL (`service_role`) |
| 5 Ciclo | Tienda cobra y no entrega | Pedido sin cerrar; dinero con la tienda | Moderación suspende la tienda; devolución entre persona y tienda |
| 5 Ciclo | Fecha límite vencida sin alcanzar la meta | Solicitud `cerrada` (vencimiento); la tienda entrega lo pagado | `cerrar_solicitudes_vencidas()` (requiere que el backend lo ejecute) |
| 5 Ciclo | Cancelación de una solicitud con pagos | Solicitud `cancelada` (moderación); sin reembolso | Solo moderación, con motivo y registro |
