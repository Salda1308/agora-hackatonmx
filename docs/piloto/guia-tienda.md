# Guía rápida para tiendas

Esta guía resume en una página cómo operar Ágora como tienda aliada durante el piloto: alta, habilitación de cobro con pey, catálogo, preparación y cierre de entrega con código.

## 1. Crear cuenta y solicitar el alta

1. Entra a **Crear cuenta** (`#/crear-cuenta`) con un correo real y permanente (o usa **Continuar con Google**).
2. Si te registraste con correo y contraseña, abre el enlace de confirmación en tu buzón.
3. En cuanto confirmes tu cuenta, Ágora te preguntará **¿Qué quieres ser?**: elige **Tienda**.
   - Importante: si eliges **Solo quiero donar**, esa cuenta queda fija como donante y después no puede cambiarse a tienda.
4. Llena el formulario (`#/registro/tienda`) con el nombre de la tienda, ciudad, RFC, nombre de contacto, teléfono a 10 dígitos y sitio o red social (opcional).
5. El equipo de Ágora revisa los datos manualmente antes de aprobar tu cuenta. Puedes consultar el estado en `#/registro`.

## 2. Habilitar el cobro con CoDi (pey)

Aprobar el alta **no** activa los cobros todavía. La cuenta de cobro se configura en un paso aparte con el equipo:

1. Se realiza una **sesión en vivo sin grabación** con la persona autorizada de la tienda y el equipo de Ágora.
2. La tienda genera una **clave API dedicada solo para Ágora** en su portal de pey y su secreto de webhook (`whsec_`). Nunca se envían claves por chat, correo ni capturas de pantalla.
3. Se verifican titular, RFC, últimos 4 dígitos de la CLABE (sin guardar la CLABE completa) y CoDi activo.
4. Antes de publicar solicitudes reales, el equipo hace una **prueba real de $0.01** con CoDi (sin reembolso, porque pey no tiene devoluciones) y la tienda confirma que el centavo entró a su cuenta.
5. Si en cualquier momento la tienda decide retirarse, se inhabilita sin borrar el historial y la tienda revoca su clave dedicada desde su portal de pey.

## 3. Cargar el catálogo con precios reales

1. Entra a **Catálogo** (`#/tienda/catalogo`).
2. Agrega los artículos manualmente o súbelos con archivo CSV indicando nombre, unidad y precio fijo por unidad (en pesos mexicanos).
3. Solo los artículos activos del catálogo pueden elegirse en las solicitudes de las fundaciones.

## 4. Preparar pedidos y confirmar la recogida

1. Entra a **Pedidos** (`#/tienda`) para ver las solicitudes con unidades pagadas.
2. Prepara únicamente las unidades del pedido pagado una vez que la solicitud cierre (por meta cumplida o fecha límite).
3. Cuando el pedido esté listo para entregarse, márcalo como **Listo** en tu panel. Eso genera el código de recogida visible para la fundación.
4. Cuando llegue la fundación, **teclea el código de recogida** que te muestre en tu pantalla de recogida. Al confirmarlo, la entrega queda cerrada.
   - No hay repartidor ni foto de entrega.

## Dudas frecuentes y soporte

- **¿Ágora guarda el dinero?** No. Cada pago por CoDi entra directo a la cuenta de la tienda a través de pey.
- **¿Hay reembolsos desde la plataforma?** No. Los pagos confirmados por CoDi no tienen reembolso en Ágora.
- **¿Si algo falla?** Avisa por el canal de soporte acordado para el piloto indicando el paso y el mensaje en pantalla. Nunca compartas contraseñas, API keys ni datos bancarios por chat.
