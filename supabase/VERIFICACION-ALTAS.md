# Criterios de alta y acceso del equipo

Decisiones AGO-26 confirmadas por el control el 2 de diciembre de 2026.

El equipo de Ágora revisa las altas. La fundación no revisa ni aprueba otras cuentas. Administración mantiene una lista cerrada de una o dos cuentas en `privado.moderadores`; no se obtiene acceso por el rol del perfil ni por metadata de Auth. Ninguna persona puede aprobar ni rechazar su propia solicitud.

Antes de abrir el panel, cada moderador confirma su correo y configura TOTP con una app autenticadora. La base exige `aal2` en cada llamada. Una sesión con contraseña solamente no sirve, aunque esa cuenta esté en la lista.

| Alta | Evidencia mínima | Rechazar cuando |
| --- | --- | --- |
| Fundación | Nombre y categoría, descripción de al menos 40 caracteres, enlace HTTPS verificable que corresponda a su actividad y ciudad. Al abrir la solicitud, contacto y teléfono para confirmar quién representa a la organización. | Enlace falso o que no corresponde, representación no verificable, datos contradictorios, duplicado o actividad ajena al fin declarado. |
| Tienda | Nombre del negocio, ciudad y RFC con formato válido. Confirmar por el contacto que representa al negocio y que prepara pedidos para recogida. Contrastar el RFC y la existencia del establecimiento por un medio independiente. | No existe el negocio, no se acredita representación, RFC contradictorio o duplicado, o no acepta preparar y confirmar recogidas. |

No pedir documentos de identidad, datos bancarios, fotografías de personas ni contraseñas para decidir el alta. No guardar documentos de solicitantes en el repositorio. Si la evidencia pública no basta, rechazar con el dato concreto que falta y permitir corregir dentro de los límites de envío.

Objetivo operativo propuesto: revisar en dos días hábiles. Es una meta de trabajo del equipo, no una garantía de respuesta automática. El grupo debe confirmar este plazo antes del piloto.

La lista inicial no muestra contactos. Abrir el detalle consulta solo esa solicitud y agrega un evento con la cuenta revisora. Aprobar requiere confirmar la revisión; rechazar exige un motivo de 5 a 500 caracteres. Ambas decisiones guardan el UUID de quien actuó en un registro que solo admite agregar. Se anuncia el resultado en el panel y en el estado de la solicitud de la persona; no se promete un correo automático de aprobación.

Aprobar una tienda no habilita pey ni configura credenciales. Administración hace ese paso aparte siguiendo `MODERACION.md`.

Bloquear una cuenta corta nuevas donaciones, inscripciones, publicaciones y operaciones, incluso con un JWT previo al bloqueo. No borra pagos ni revierte donaciones ya procesadas. El equipo no puede bloquear ni desbloquear otra cuenta moderadora desde este panel.

Fuentes oficiales consultadas el 2 de diciembre de 2026:

- https://supabase.com/pricing: Basic Multi-Factor Auth incluido en Free; MFA por teléfono es otra prestación.
- https://supabase.com/docs/guides/auth/auth-mfa: TOTP, niveles de garantía y comprobación de `aal` en base.
- https://supabase.com/docs/guides/auth/auth-captcha: hCaptcha y Turnstile para registro, acceso y recuperación, sin requisito de plan pagado. Activación con proveedor y secreto en Auth; nunca en el cliente.

Pendiente humano: revisar estos criterios con el grupo y confirmar el plazo operativo y los nombres de una o dos personas del equipo. La implementación no inventa ni agrega cuentas moderadoras reales.
