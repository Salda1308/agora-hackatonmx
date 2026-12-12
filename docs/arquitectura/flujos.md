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
pago, y un disparador (`pagos_crear_pedido`) crea el pedido en **preparando**; el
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
    T->>DB: marcar_pedido_listo(pedido)
    alt La solicitud ya está cerrada
        DB->>DB: pedidos.estado "preparando" → "listo"
    else La solicitud sigue publicada
        DB-->>T: Error (lo impone exigir_solicitud_cerrada_para_listo)
    end
```

Resultado: pedido **listo** (cuando la solicitud está cerrada). La función es
`public.marcar_pedido_listo`; el bloqueo mientras la solicitud sigue publicada
lo pone el disparador `exigir_solicitud_cerrada_para_listo`
(`20261210100000_ciclo_solicitud.sql`).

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

    F->>DB: recogidas_de_mi_fundacion() (ve el código del pedido listo)
    F->>T: Presenta el código
    T->>DB: confirmar_recogida(pedido, código)
    alt Código correcto
        DB->>DB: pedidos.estado "listo" → "entregado" (recogido_en, recogido_por)
        DB->>DB: solicitud_articulos.unidades_entregadas suma las del pedido
    else Código incorrecto
        DB->>DB: privado.intentos_recogida suma un intento (bloqueada_en al 5.º)
    end
```

Resultado: pedido **entregado**. No se toman fotos de entrega. El estado
`recogido` ya no lo escribe ninguna función.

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
- Tienda que cobra y no entrega: moderación invalida su cuenta; la devolución es
  entre la persona y la tienda. Ágora no responde por ese dinero.

Lo que sigue abierto (cada punto con sus opciones; ninguna está decidida):

- **Programación del vencimiento:** quién y cada cuánto ejecuta
  `cerrar_solicitudes_vencidas()`. No hay cron en el repo, y mientras nadie la
  ejecute una solicitud sigue `publicada` pasada su fecha límite. Opciones:
  1. `pg_cron` en Supabase que llama a la función de forma periódica.
  2. Una función programada externa que la llama con `service_role`.
  3. Que moderación la ejecute a mano en su revisión diaria.
- **Canalización de una devolución** (cobro erróneo, falta de entrega, solicitud
  cancelada), sin prometer que alguien responde. *Por confirmar con asesoría
  legal.* Opciones:
  1. El correo de contacto del proyecto, con moderación anotando el caso en
     `acciones_moderacion` (canal de contacto visible, AGO-25 D9).
  2. El flujo de PQR (AGO-82), cuando exista.
  3. Solo entre la persona y la tienda, sin canal de Ágora.

## Qué pasa cuando algo falla

No hay alertas automáticas: lo que no ve el donante en pantalla lo ve moderación
en su revisión diaria o con `privado.pagos_sin_conciliar()` (alertas A1 a A8 de
`arquitectura-objetivo.md`). Los registros de funciones del plan Free duran 1 día.

| Recorrido | Qué falla | Estado que queda | Quién lo ve | Cuánto tarda en notarse | Quién lo atiende |
|---|---|---|---|---|---|
| 1 Donar | Cuenta inhabilitada, solicitud no disponible, monto fuera del tope, demasiados intentos o pagos en curso | Sin pago | El donante | Al instante (errores 422, 429 o 404) | El donante corrige y reintenta; la tienda completa su cuenta |
| 1 Donar | pey rechaza el cobro | Pago `fallido` | El donante | Al instante (502 `PEY_RECHAZO_COBRO`) | El donante reintenta; no hay cargo |
| 1 Donar | pey no responde | Pago `creado` (incierto) | El donante (202 `COBRO_INCIERTO`) y moderación | Donante al instante; moderación pasados 15 min (`creado_antiguo`) o en la revisión diaria | Conciliación; no reintentar en automático |
| 2 Aviso | Firma inválida | Nada (401) | Solo los registros de la función | Hasta la siguiente revisión; los registros duran 1 día | Revisar la configuración del webhook |
| 2 Aviso | El aviso no llega | Pago `creado`, sin pedido | Moderación (alertas A1, A2, A3) | Pasados 15 min en `pagos_sin_conciliar`; en la revisión diaria | Conciliación: reenvío del aviso o consulta manual |
| 2 Aviso | El aviso llega dos veces | Pago `pagado` sin cambios | Nadie; no hace falta | No aplica | Automático: 200 sin volver a contar |
| 2 Aviso | Pago desconocido para el aviso | Sin efecto (200) | Solo los registros de la función | Hasta la siguiente revisión; los registros duran 1 día | Se registra; revisión manual si se repite |
| 2 Aviso | Monto, moneda o correlación no cuadran | Pago `creado` + anomalía | Moderación (alerta A4) | Al instante en `pagos_sin_conciliar`; en la revisión diaria | Revisión manual; no se financia |
| 3 Preparar | La tienda no prepara | Pedido `preparando` | Nadie por alerta; no hay una definida | Sin plazo definido: cuando alguien reclama o moderación revisa pedidos | Moderación contacta a la tienda |
| 4 Recoger | La fundación no recoge | Pedido `listo` | Moderación (alerta A7) | En la revisión diaria | Moderación contacta a la fundación |
| 4 Recoger | Código incorrecto 5 veces | Pedido `listo`, bloqueado | La tienda (respuesta `bloqueada`) y moderación (alerta A7) | La tienda al instante; moderación en la revisión diaria | El equipo destraba a mano con SQL (`service_role`) |
| 5 Ciclo | Tienda cobra y no entrega | Pedido sin cerrar; dinero con la tienda | La fundación o el donante, al reclamar | Sin plazo definido; no hay alerta | Moderación suspende la tienda; devolución entre persona y tienda |
| 5 Ciclo | Fecha límite vencida sin alcanzar la meta | Solicitud `cerrada` (vencimiento); la tienda entrega lo pagado | Nadie hasta que se ejecute la función | Depende de la programación (punto abierto arriba); sin ella, la solicitud sigue `publicada` | `cerrar_solicitudes_vencidas()` (requiere que el backend lo ejecute) |
| 5 Ciclo | Cancelación de una solicitud con pagos | Solicitud `cancelada` (moderación); sin reembolso | Moderación, que la inicia | Al instante | Solo moderación, con motivo y registro |
