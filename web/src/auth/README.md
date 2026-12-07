# Cuentas y acceso

El rol de operación sale de `public.perfiles`: donante, fundación o tienda. Moderación se obtiene exclusivamente de la lista privada y exige MFA TOTP con `aal2` en la base. Nunca usar metadata editable para conceder permisos.

La cuenta confirma su correo antes de donar o inscribirse. El rol donante se crea al confirmar; fundación y tienda solicitan alta en `#/registro`. El equipo revisa cada solicitud y no puede aprobar la propia. Un perfil donante no necesita organización.

Rutas: `#/entrar`, `#/crear-cuenta`, `#/registro`, `#/registro/fundacion`, `#/registro/tienda`, `#/recuperar`, `#/restablecer` y `#/moderacion`. Las rutas del rol retirado no existen.

Los formularios de Auth usan hCaptcha. Configurar `VITE_CAPTCHA_SITE_KEY` pública en el build y el secreto solo en Auth o en el proceso local de Supabase. Sin sitekey los formularios quedan cerrados con un aviso. Al 7 de diciembre de 2026, hCaptcha está activo en el alojado y Render tiene la sitekey; no se configuró SMTP propio. Mantener los atajos demo desactivados porque no completan captcha; las cuentas demo locales se prueban con el captcha local desactivado o mediante el formulario normal con un captcha de prueba.

El enlace de recuperación devuelve una sesión temporal de Auth y abre el formulario para guardar una contraseña nueva. Tras guardarla se cierra la sesión. Los mensajes no revelan si el correo está registrado.

El estado de sesión se limpia durante un cambio de cuenta. Los intentos de cobro en el navegador se separan por cuenta; el historial de donaciones se consulta en servidor con la sesión titular. Los bloqueos se aplican en base incluso si el navegador conserva un JWT anterior.

Mi cuenta ofrece baja lógica con dos pasos: abrir la sección y escribir `ELIMINAR`. La base impide operar con un JWT anterior a la baja. Cuentas del equipo y cuentas demo se gestionan fuera de ese flujo. Una organización con operaciones abiertas debe terminarlas o escribir al canal ARCO.

Procedimientos, configuración de retorno y límites de la verificación local: [MODERACION.md](../../../supabase/MODERACION.md).
