# Conciliación y respaldo manual

## Revisión de pagos (AGO-47 A)

La función `privado.pagos_sin_conciliar(p_minutos integer default 30)` es de
solo lectura y permite ejecutar únicamente a `service_role` (además del
propietario administrativo). `anon` y `authenticated` reciben 42501.
`privado` está fuera de `api.schemas` en `config.toml`, que expone solo
`public` y `graphql_public`. No agregar este esquema a los esquemas expuestos
del proyecto alojado. No existe una RPC pública para esta consulta.

En el SQL editor del proyecto alojado, una persona operadora con acceso
administrativo puede ejecutar este bloque. El editor conecta como administrador;
`SET LOCAL ROLE` limita la consulta a los permisos del servicio sin pegar una
API key, token ni contraseña en el editor:

```sql
begin read only;
set local role service_role;
select * from privado.pagos_sin_conciliar()
order by creado_en, tipo, pago_id, pedido_id;
rollback;
```

Para otro umbral, usar por ejemplo `privado.pagos_sin_conciliar(60)`. Debe ser
un entero positivo. **Los 30 minutos por omisión están pendientes de confirmar
con el usuario.** El umbral afecta solo a `creado_antiguo`; las anomalías
aparecen de inmediato. Un registro puede producir varias filas, una por tipo
de caso. La salida contiene identificadores, estado, fechas, centavos y un
motivo conocido, sin teléfono, datos bancarios, identidad del donante ni
metadata libre.

| Tipo de caso | Qué hacer |
| --- | --- |
| `creado_antiguo` | Buscar `pago_id`, `num_ref` y la transacción en los registros de crear-cobro y del webhook. Revisar el estado en Pey usando la cuenta de la tienda correspondiente. Un PENDING no confirma ni rechaza. No repetir el POST, liberar unidades ni marcar expirado solo por antigüedad. |
| `pago_pagado_sin_pedido` | Revisar la confirmación y si `metadata.pedido_omitido` indica tienda suspendida. Coordinar con la tienda; antes de recuperar el pedido verificar unidades y que no exista otro para ese pago. No volver a cobrar. |
| `pedido_sin_pago_pagado` | Detener preparación o recogida y comprobar el vínculo `pedidos.pago_id`. Incluye vínculo nulo, pago fallido, expirado o todavía creado. No cambiar un pago a pagado por la mera existencia del pedido. |
| `anomalia_webhook` | Revisar el `motivo` y el registro del webhook. `excede_cantidad` es un pago confirmado por Pey que no cupo: acordar reembolso o reasignación con la tienda. Para monto, moneda, método o correlación distintos, verificar la transacción antes de actuar. `otro` exige revisión del registro original por una persona operadora. |
| `pago_sin_detalle` | Revisar el intento y los artículos antes de confirmar. No generar un pedido vacío. |
| `pago_detalle_inconsistente` | Comparar el importe con precio congelado por unidades y verificar que todos los artículos pertenezcan a la solicitud. Corregir solo con evidencia y revisión del equipo. |
| `pago_tienda_inconsistente` | Contrastar la tienda del pago y la de la solicitud. Verificar el destino en Pey antes de asignar dinero o preparar un pedido. |
| `pago_pagado_sin_transaccion` | Recuperar la referencia verificable de Pey. Un estado local sin transacción no acredita conciliación externa. |
| `pedido_sin_detalle` | Detener preparación y recuperar el detalle del pago confirmado, sin duplicar pedido ni unidades. |
| `pedido_datos_inconsistentes` | Revisar solicitud y tienda tanto del pedido como de su pago. Detener su entrega mientras no coincidan. |
| `pedido_detalle_inconsistente` | Contrastar artículos y cantidades entre pago y pedido. Verificar también que los artículos pertenezcan a la solicitud del pedido. |

Un pago pagado con transacción, detalle correcto y pedido asociado coherente no
aparece. Las anomalías persistidas por el webhook son históricas: no se borran
automáticamente al cambiar de estado. Documentar su resolución con los ids y
la evidencia en el canal interno de operación; una anomalía histórica puede
seguir apareciendo aunque el caso ya se haya atendido.

Esta consulta no llama a Pey. Detecta pagos pagados sin pedido a partir de la
confirmación local y los casos que el webhook pudo guardar en
`metadata.anomalias`. Una transacción que solo existe en Pey, un webhook sin
pago correlacionado o un evento que nunca llegó requieren contrastar el portal
de Pey y los logs. Una consulta vacía no prueba que todo Pey esté conciliado.
Los motivos se limitan a una lista conocida; no se devuelve texto arbitrario de
metadata. No hay alertas automáticas en este bloque.

## D2: respaldo manual, sin respaldo programado

No hay respaldo programado, retención automatizada ni recuperación a un punto
en el tiempo acreditada para Ágora. Este es un límite declarado. La persona
operadora decide cuándo hacer y comprobar una copia manual.

Un dump contiene datos personales: correos, teléfonos de solicitudes de alta,
contactos, hashes de acceso de Auth e historial de pagos. Guardarlo fuera del
repositorio, con permisos restrictivos y cifrado; conservar la clave en un
gestor de contraseñas separado. No subir SQL ni archivos descifrados a Git,
chats o incidencias. Los dumps no contienen los archivos binarios de Storage,
los secretos de Edge Functions ni su configuración externa; estos requieren
su propio procedimiento de recuperación.

### Crear una copia local

Los siguientes comandos usan el stack local por omisión de Supabase CLI 3.5.0.
No usan el proyecto vinculado ni una conexión alojada. Ejecutar desde la raíz
del checkout en Bash; requieren Docker, `psql`, Python 3 y OpenSSL con PBKDF2.
La base debe estar sin escrituras durante los dos dumps para que esquema y
datos correspondan al mismo estado.

```bash
set -euo pipefail
umask 077
respaldo_agora=$(mktemp -d /tmp/agora-respaldo.XXXXXX)
psql -X -At -h 127.0.0.1 -p 54322 -U postgres -d postgres \
  -c 'select count(*) from public.pagos' > "$respaldo_agora/antes.txt"
npx supabase db dump --file "$respaldo_agora/esquema.sql"
npx supabase db dump --data-only --use-copy --file "$respaldo_agora/datos.sql"
tar -C "$respaldo_agora" -czf - esquema.sql datos.sql antes.txt |
  openssl enc -aes-256-cbc -salt -pbkdf2 -iter 200000 \
    -out "$respaldo_agora/respaldo.tgz.enc"
# OpenSSL solicita la contraseña sin incluirla en los comandos.
test -s "$respaldo_agora/respaldo.tgz.enc"
rm "$respaldo_agora/esquema.sql" "$respaldo_agora/datos.sql"
```

Mover la copia cifrada a la ubicación de respaldos fuera del repo. Registrar
fecha, versión de PostgreSQL, `npx supabase --version` y revisión del código.
No guardar cambios de esquema sin sus migraciones en esa revisión. El dump de
esquema conserva funciones, políticas y privilegios propios; Supabase excluye
las definiciones administradas de Auth y Storage. La copia de datos incluye
sus registros permitidos por el CLI, además de `public` y `privado`.

### Restaurar en la misma base local

Este procedimiento sustituye datos locales. Usar la misma revisión de
migraciones de la copia y mantener detenidas las escrituras. La restauración
del esquema se hace con `db reset --no-seed`; el SQL de esquema se conserva
como respaldo y para cotejo. No reproducir su DDL sobre objetos ya existentes.
**El ensayo completo con `db reset` está bloqueado por el fallo anterior de
AGO-75 descrito abajo. No se acredita como probado.**

```bash
set -euo pipefail
umask 077
# Sustituir por la ruta del directorio que contiene respaldo.tgz.enc.
respaldo_agora=/ruta/fuera/del/repo
recuperacion_agora=$(mktemp -d /tmp/agora-recuperacion.XXXXXX)
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 \
  -in "$respaldo_agora/respaldo.tgz.enc" \
  -out "$recuperacion_agora/respaldo.tgz"
tar -xzf "$recuperacion_agora/respaldo.tgz" -C "$recuperacion_agora"
npx supabase db reset --no-seed
```

Si reset falla, detenerse. Cuando termine correctamente, limpiar solo las
tablas incluidas en el dump evita duplicar los registros que insertan las
migraciones. Generar el SQL de limpieza a partir de las sentencias COPY,
incluidas las tablas de auditoría, con triggers suspendidos solo durante la
restauración administrativa local:

```bash
python3 - "$recuperacion_agora" <<'PY'
from pathlib import Path
import re, sys
p = Path(sys.argv[1])
datos = (p / 'datos.sql').read_text()
tablas = re.findall(r'^COPY ("(?:public|privado|auth|storage)"\."[a-z_]+") ', datos, re.M)
assert tablas and len(tablas) == len(set(tablas))
(p / 'vaciar.sql').write_text(
    'set session_replication_role = replica;\ntruncate table ' +
    ', '.join(tablas) + ' restart identity cascade;\n' +
    'set session_replication_role = origin;\n')
PY
psql -X -v ON_ERROR_STOP=1 -1 -h 127.0.0.1 -p 54322 -U postgres -d postgres \
  -f "$recuperacion_agora/vaciar.sql" -f "$recuperacion_agora/datos.sql"
psql -X -At -h 127.0.0.1 -p 54322 -U postgres -d postgres \
  -c 'select count(*) from public.pagos' > "$recuperacion_agora/despues.txt"
cmp "$recuperacion_agora/antes.txt" "$recuperacion_agora/despues.txt"
npx supabase test db
```

La importación usa una transacción y detiene errores. Al terminar la conexión,
`session_replication_role` vuelve a su valor normal. Comparar también datos
críticos, permisos, secuencias y accesos antes de reabrir escrituras. Borrar la
copia descifrada tras validar. No interpretar solo el conteo de pagos como una
prueba completa de recuperación. No se ejecutaron estos pasos en el alojado.

## Evidencia local del 2026-12-10

- `npx supabase start`: salida 1 al aplicar
  `20261202090000_recogida_fundacion.sql`:
  `ERROR: Retira el bucket entregas con la API de Storage antes de aplicar AGO-75 (SQLSTATE P0001)`.
  El CLI detuvo los contenedores. No se modificó esa migración.
- `npx supabase db reset`: salida 1,
  `ResetLocalDbNotRunningError`, `supabase start is not running.`
- `npx supabase test db`: salida 1, `DbConnectError`,
  `dial error (connect ECONNREFUSED 127.0.0.1:54322)`.
- `python3 scripts/probar-db-local.py --keep`: salida 0,
  `conciliacion.test.sql: 27 pasan`, `Total: 483 aserciones.`
  Este verificador ya existente usa un clúster PostgreSQL aislado y simula
  únicamente en su bootstrap el retiro previo del bucket. No acredita el stack
  completo de Supabase. Logs en
  `/var/folders/h0/psphw0yd7pz748z3tj0p3ypm0000gn/T/ago75-db-nz78fmt5`.
- En crear-cobro, `npx -y deno@2 task test`: salida 0,
  `ok | 15 passed | 0 failed`.
- En crear-cobro, `npx -y deno@2 task check`: salida 0,
  `Check index.ts`, `Check handler_test.ts`, `Check integration_test.ts`.
- Integración adicional contra ese clúster local, desde crear-cobro:
  `AGORA_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:59286/ago75 npx -y deno@2 task test:db --allow-net=127.0.0.1:59286`:
  salida 0, `ok | 1 passed (13 steps) | 0 failed`.

### Dump, cifrado y recuperación de datos en el clúster aislado

Para no dejar sin ensayo la copia manual, se hizo una prueba parcial adicional
en **la misma base aislada local** (`ago75`, puerto 59286). Esto no sustituye el
ensayo pendiente después de un `supabase db reset` exitoso. El CLI hace el dump
en Docker: `127.0.0.1` desde su contenedor dio `Connection refused`; por eso se
usó `host.docker.internal`, que apunta exclusivamente a esta máquina. El flag
`--remote` de CLI 3.5 acepta aquí una URL PostgreSQL explícita local, sin usar
el proyecto vinculado ni consultar un proyecto alojado.

Comandos exactos del dump exitoso (con candado):

```bash
respaldo_b3=/tmp/agora-ago44-b3-respaldo.fPr2ZM
psql -X -At -h 127.0.0.1 -p 59286 -U postgres -d ago75 \
  -c 'select count(*) from public.pagos' > "$respaldo_b3/antes.txt"
npx supabase db dump \
  --remote=postgresql://postgres@host.docker.internal:59286/ago75 \
  --file "$respaldo_b3/esquema.sql"
npx supabase db dump \
  --remote=postgresql://postgres@host.docker.internal:59286/ago75 \
  --data-only --use-copy --file "$respaldo_b3/datos.sql"
```

Ambos salieron 0. Archivos: esquema 171155 bytes y datos 22883 bytes.
`pg_dump` avisó de referencias circulares en `solicitudes`; el dump de datos
activa `session_replication_role = replica`, necesario para recuperar la
instantánea sin disparar confirmaciones, pedidos ni auditoría nuevos.

Se cifró y descifró fuera del repo con estos comandos, bajo `umask 077` y con
una clave efímera generada solo para datos de ejemplo de este ensayo:

```bash
openssl rand -hex 32 > "$respaldo_b3/clave-local"
tar -C "$respaldo_b3" -czf "$respaldo_b3/respaldo.tgz" esquema.sql datos.sql antes.txt
openssl enc -aes-256-cbc -salt -pbkdf2 -iter 200000 \
  -in "$respaldo_b3/respaldo.tgz" -out "$respaldo_b3/respaldo.tgz.enc" \
  -pass "file:$respaldo_b3/clave-local"
mkdir "$respaldo_b3/recuperado"
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 \
  -in "$respaldo_b3/respaldo.tgz.enc" -out "$respaldo_b3/recuperado.tgz" \
  -pass "file:$respaldo_b3/clave-local"
tar -xzf "$respaldo_b3/recuperado.tgz" -C "$respaldo_b3/recuperado"
cmp "$respaldo_b3/esquema.sql" "$respaldo_b3/recuperado/esquema.sql"
cmp "$respaldo_b3/datos.sql" "$respaldo_b3/recuperado/datos.sql"
```

Resultado: `cifrado_descifrado_cmp=ok`. En un respaldo operativo se usa una
contraseña custodiada por separado, sin archivo de clave junto a la copia.

El clúster aislado usa PostgreSQL 16; el `pg_dump` del CLI incluyó la opción de
PostgreSQL 17 `SET transaction_timeout = 0;`. Se retiró solo esa sentencia en
la copia de trabajo para importar en 16. El stack configurado de Supabase usa
PostgreSQL 17 y no necesita esa adaptación. Estos fueron los comandos exactos
de preparación e importación parcial, con el mismo candado:

```bash
python3 - <<'PY'
from pathlib import Path
import re
p = Path('/tmp/agora-ago44-b3-respaldo.fPr2ZM')
datos = (p / 'recuperado/datos.sql').read_text()
tablas = re.findall(r'^COPY ("[a-z_]+"\."[a-z_]+") ', datos, re.M)
assert tablas and len(tablas) == len(set(tablas))
(p / 'vaciar.sql').write_text(
    'set session_replication_role = replica;\ntruncate table ' +
    ', '.join(tablas) + ' restart identity cascade;\n' +
    'set session_replication_role = origin;\n')
(p / 'recuperado/datos-pg16.sql').write_text(
    re.sub(r'^SET transaction_timeout = 0;\n', '', datos, flags=re.M))
PY
psql -X -v ON_ERROR_STOP=1 -1 -h 127.0.0.1 -p 59286 -U postgres -d ago75 \
  -f "$respaldo_b3/vaciar.sql" > "$respaldo_b3/vaciar.log" 2>&1
psql -X -At -h 127.0.0.1 -p 59286 -U postgres -d ago75 \
  -c 'select count(*) from public.pagos' > "$respaldo_b3/vacio.txt"
psql -X -v ON_ERROR_STOP=1 -1 -h 127.0.0.1 -p 59286 -U postgres -d ago75 \
  -f "$respaldo_b3/recuperado/datos-pg16.sql" > "$respaldo_b3/restaurar.log" 2>&1
psql -X -At -h 127.0.0.1 -p 59286 -U postgres -d ago75 \
  -c 'select count(*) from public.pagos' > "$respaldo_b3/despues.txt"
cmp "$respaldo_b3/antes.txt" "$respaldo_b3/despues.txt"
```

Resultado exacto: `tablas_de_COPY=31`, `antes=5`, `vacio=0`, `despues=5`,
`restauracion_y_conteo=ok`. El esquema permaneció aplicado por el verificador;
no se ensayó su recreación desde el dump. Sigue pendiente repetir la secuencia
completa sobre el stack Supabase tras corregir el arranque ajeno a B3.

Una revisión posterior a la restauración confirmó de nuevo
`conciliacion.test.sql: 27 pasan tras restaurar`. Durante ese cierre aparecieron
archivos de otro bloque en el checkout compartido. Su prueba nueva
`endurecimiento.test.sql`, línea 30, falló al insertar un pago pagado sin
`pagado_en`: `new row for relation "pagos" violates check constraint "pagos_pagado_check"`.
No se modificó esa prueba ni su migración. El resultado de 483 aserciones
corresponde al conjunto de archivos anterior a esa incorporación concurrente.

Al cerrar se detuvo el clúster aislado y se eliminaron los SQL descifrados,
los archivos tar sin cifrar y la clave efímera. Solo se conserva la copia
cifrada de ejemplo y los conteos y logs del ensayo fuera del repositorio;
la clave de este ensayo desechable no se conserva como respaldo operativo.
