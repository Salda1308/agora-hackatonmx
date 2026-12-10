# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
- Fundaciones y organizaciones en México que publican lo que necesitan (donaciones en especie y jornadas de voluntariado).
- Donantes y voluntarios que pagan unidades con CoDi o se inscriben a una jornada.
- Tiendas que mantienen un catálogo con precio fijo por unidad, preparan pedidos y confirman la recogida.
- Equipo de moderación que aprueba altas, bloquea cuentas y revisa reincidencias.

## Product Purpose
Que una necesidad llegue completa a la fundación: la fundación elige artículos del catálogo de una tienda, cualquiera paga unidades con CoDi directo a la tienda y la barra de avance se llena en vivo. La fundación muestra un código y la tienda lo teclea para confirmar la recogida.

## Positioning
El dinero va directo a la tienda y el pedido se confirma con un código de recogida, sin intermediar fondos.

## Operating Context
Móvil primero, con escritorio. Cada cuenta ve solo las pantallas de su rol. La moderación exige segundo factor (TOTP) y usa un tema oscuro propio. Backend en Supabase (RLS, Auth, Storage); sitio estático en Render.

## Capabilities and Constraints
- Roles de perfil: donante, fundación, tienda; moderador es un equipo aparte.
- Cobro real de CoDi limitado a $0.01 por intento en la demo; el resto de los datos son de ejemplo.
- Catálogo sin categorías ni fotos por artículo.
- La seguridad real vive en la base de datos; los guardias de la web son de experiencia de uso.

## Brand Commitments
Nombre Ágora y mascota Coco; tokens existentes en `web/src/styles/tokens.css` (crema, rojo, amarillo, tinta, Nunito). Español de México.

## Evidence on Hand
`README.md` describe el flujo y qué es real o simulado. Las organizaciones, tiendas y solicitudes de ejemplo son ficticias; no inventar testimonios ni cifras de impacto.

## Product Principles
- Cada rol ve solo lo que necesita para su tarea.
- El estado de una solicitud y de un pedido siempre es visible y verdadero.
- Pasos cortos dentro de la página en lugar de ventanas emergentes.
- Lo simulado se marca como ejemplo.

## Accessibility & Inclusion
Contraste AA, objetivos táctiles de 48 px mínimo y uso con teclado.
