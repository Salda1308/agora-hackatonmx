# Plazos de conservación de datos personales

Cuánto tiempo conserva Ágora cada dato personal, dónde vive y qué pasa al final.
Versión del 2026-12-10, escrita contra el modelo de datos de `main`
(`supabase/migrations/`). Describe lo que el código hace hoy; lo que todavía no se
automatiza se marca como **propuesta**.

Los plazos legales son una propuesta del piloto. **Todo plazo con efecto legal
queda por confirmar con asesoría legal.** Este documento no es asesoría legal.

## Dos reglas, no una

Ágora distingue entre datos que **se inhabilitan** (se conservan para auditar) y
archivos que **sí se borran** (porque son el dato en sí y ocupan espacio). Ver
`supabase/MODERACION.md` y `docs/arquitectura/modelo-datos.md`.

### Se inhabilita (se conserva, nunca se borra)

Cuentas, perfiles, solicitudes, publicaciones, pagos, pedidos, inscripciones y los
registros de auditoría (`acciones_moderacion`). Las cuentas autenticadas ya no
pueden borrar estas filas (migración `20261210110000_inhabilitar_no_borrar.sql`:
se revocó el DELETE sobre `publicaciones`, `publicacion_medios` y `jornadas`).

### Se borra de verdad

- **Archivos de fotos**: son el dato personal y ocupan Storage. La fila se
  inhabilita primero (deja de servirse) y el archivo se borra después, a mano, por
  `service_role`, registrando la acción en `acciones_moderacion`.
- **Huella de la IP** (`privado.limites_cobro`): se purga sola a la hora.

## Plazos de borrado de los archivos de fotos

De `docs/arquitectura/modelo-datos.md` y `supabase/MODERACION.md`. Por confirmar
con la revisión legal (AGO-45).

| Foto | Cuándo se borra el archivo |
|---|---|
| Portada de una solicitud ya entregada | 1 semana después de entregado el pedido |
| Retirada por falta de consentimiento o por un reporte | 30 días después de retirarla |
| Inhabilitada por otro motivo | 12 meses después |

El borrado del archivo es manual (no hay proceso automático): se hace desde el
panel de Storage o la API de `service_role`, con el procedimiento de
`supabase/MODERACION.md`. Las URLs firmadas ya entregadas caducan en una hora.

## Qué pasa con cada dato personal

| Dato personal | Dónde vive | Para qué | Qué ocurre hoy | Motivo del plazo |
|---|---|---|---|---|
| Correo de la cuenta | Autenticación | Crear y autenticar la cuenta, confirmar el correo | **Se conserva.** La baja (`dar_de_baja_mi_cuenta`) bloquea la cuenta (`banned_until`) pero el correo permanece en `auth.users`. Retirarlo es una acción manual por el canal ARCO. | Mientras exista la cuenta; borrarlo rompe la autenticación y el vínculo con pagos y auditoría. |
| Nombre visible | Perfil | Identificar a la persona y mostrarla como autora de comentarios | Se retira (queda nulo) al dar de baja. | Sin motivo para conservarlo tras la baja. |
| Foto de perfil (sin metadatos) | Storage privado `avatares` | Mostrar la foto de la cuenta | La baja desde la web no la borra: queda para revisión y retirada por el canal ARCO. | Retiro manual hoy; no hay borrado automático. |
| Nombre de contacto, teléfono, ciudad, RFC, enlace del alta | Solicitudes de alta | Verificar a la organización o persona antes de publicar; evitar fraude y duplicados | Al dar de baja se seudonimizan ("Cuenta dada de baja" / "No disponible"). **Propuesta**: altas rechazadas hasta 12 meses; hoy no hay un proceso que las seudonimice solo por antigüedad. | Propuesta de 12 meses (AGO-45 D2), por confirmar con la revisión legal. |
| Nombre y medio de contacto de voluntario | Inscripciones a jornadas | Reservar cupo y avisar a la persona de la jornada | Al dar de baja se seudonimizan y las futuras se rechazan. **Propuesta**: hasta 12 meses tras la jornada; hoy no hay borrado por antigüedad. | Propuesta de 12 meses (AGO-45 D2), por confirmar con la revisión legal. |
| Titular de cobro, RFC, últimos 4 de CLABE | Cuenta de cobro de la tienda | Habilitar el cobro a la tienda y cumplir con pey | Se conserva, inhabilitado al suspender la organización, para auditoría de pagos. | Conservar para auditoría de pagos (AGO-45 D3). |
| Vínculo del donante al pago | Pagos | Dar seguimiento al pago y al pedido | Se conserva ligado al identificador; el pago no guarda nombre, correo ni datos bancarios. | Conservar pagos y recibos (AGO-45 D3). |
| Comprobante de pago | Pagos | Dar prueba del pago a la persona | Se conserva con el pago. | Conservar pagos y recibos (AGO-45 D3). |
| Comentarios, "me gusta", reportes, bloqueos | Feed social | Participar en el feed; moderación y prevenir abuso | Se conservan; la baja oculta los comentarios. El bloqueo por abuso se mantiene. | Mantener el bloqueo por abuso (AGO-45 D4). |
| Registro de acciones de moderación y de baja | Auditoría | Registro de auditoría del equipo | Se conserva (nunca se borra). | Es la evidencia de lo que hizo moderación; borrarla la anula. |
| Huella (no reversible) de la IP | Límites de cobro | Limitar el abuso en la creación de cobros | Se purga sola a la hora. | Solo hace falta dentro de la ventana de límite. |
| Imágenes de publicaciones (sin metadatos) | Storage privado `publicaciones` | Mostrar las publicaciones de organizaciones verificadas | Mientras la publicación esté activa; el archivo se borra según los plazos de arriba. | Plazos de la tabla de fotos (por confirmar con la revisión legal). |

## Canal ARCO

Las solicitudes de acceso, rectificación, cancelación y oposición se atienden por
el correo del aviso: **agorappmx@gmail.com** (`web/public/privacidad.html`,
secciones 1 y 7). El procedimiento operativo está en `supabase/MODERACION.md`.

## Relación con el aviso de privacidad

La sección 6 del aviso (`web/public/privacidad.html`) resume estos plazos para
las personas. Donde el aviso dice "hasta 12 meses" para altas rechazadas e
inscripciones, esta tabla aclara que ese plazo es una propuesta: hoy la
seudonimización ocurre al dar de baja, no por antigüedad automática.

## Datos de demostración

Las filas marcadas como ejemplo y las cuentas con correo `@demo.agora.test` no
corresponden a personas reales.

## Propuesta y pendiente

- Un proceso que seudonimice altas rechazadas e inscripciones por antigüedad (hoy
  solo ocurre al dar de baja la cuenta).
- Las peticiones, quejas y reclamaciones (PQR) entran a esta tabla cuando esa
  función exista.
- Validación de todos los plazos con asesoría legal.
