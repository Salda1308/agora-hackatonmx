# Cuentas y acceso

El rol de operación sale de `public.perfiles`: donante, fundación o tienda. Moderación se obtiene exclusivamente de la lista privada y exige MFA TOTP con `aal2` en la base. Nunca usar metadata editable para conceder permisos.

La cuenta confirma su correo antes de donar o inscribirse. El rol donante se crea al confirmar; fundación y tienda solicitan alta en `#/registro`. El equipo revisa cada solicitud y no puede aprobar la propia. Un perfil donante no necesita organización.

Rutas: `#/entrar`, `#/crear-cuenta`, `#/registro`, `#/registro/fundacion`, `#/registro/tienda`, `#/recuperar`, `#/restablecer` y `#/moderacion`. Las rutas del rol retirado no existen.

Entrar y Crear cuenta ofrecen "Continuar con Google" (`signInWithOAuth`, regreso a la raíz de la app). Google entrega el correo confirmado, así que la cuenta nace como donante con nombre "Donante" (no se usa el nombre de Google para no chocar con la regla de nombres del equipo); fundación y tienda se piden después en `#/registro`. Al volver, la app lleva a `#/entrar`, que decide panel, cuenta o moderación. En el alojado se activa el proveedor Google en Auth con el cliente OAuth y la URI de redirección `https://<ref>.supabase.co/auth/v1/callback`; en local queda apagado.

Los formularios de Auth usan hCaptcha. Configurar `VITE_CAPTCHA_SITE_KEY` pública en el build y el secreto solo en Auth o en el proceso local de Supabase. Sin sitekey los formularios quedan cerrados con un aviso. Al 7 de diciembre de 2026, hCaptcha está activo en el alojado y Render tiene la sitekey; no se configuró SMTP propio. Mantener los atajos demo desactivados porque no completan captcha; las cuentas demo locales se prueban con el captcha local desactivado o mediante el formulario normal con un captcha de prueba.

El enlace de recuperación devuelve una sesión temporal de Auth y abre el formulario para guardar una contraseña nueva. Tras guardarla se cierra la sesión. Los mensajes no revelan si el correo está registrado.

El estado de sesión se limpia durante un cambio de cuenta. Los intentos de cobro en el navegador se separan por cuenta; el historial de donaciones se consulta en servidor con la sesión titular. Los bloqueos se aplican en base incluso si el navegador conserva un JWT anterior.

Mi cuenta concentra las solicitudes de alta, el nombre visible y la foto personal opcional. El nombre se guarda en `perfiles.nombre_visible`; la foto se convierte a JPEG en el navegador y se guarda en el bucket privado `avatares`, bajo la ruta exclusiva de la cuenta. Solo la persona titular puede leer, reemplazar o quitar su foto. La pertenencia al equipo sigue en `privado.moderadores`, nunca en datos editables.

Mi cuenta ofrece baja lógica con dos pasos: abrir la sección y escribir `ELIMINAR`. La base impide operar con un JWT anterior a la baja. Antes de la baja se debe quitar la foto opcional; después, la retirada de una foto almacenada se solicita por el canal ARCO. Cuentas del equipo y cuentas demo se gestionan fuera de ese flujo. Una organización con operaciones abiertas debe terminarlas o escribir al canal ARCO.

Procedimientos, configuración de retorno y límites de la verificación local: [MODERACION.md](../../../supabase/MODERACION.md).
