# Subida de imágenes sanitizadas (T17)

`POST /functions/v1/t17-imagen` recibe un JPEG de hasta 5 MiB con sesión de
Supabase en `Authorization` y `Content-Type: image/jpeg`. Exige un perfil de
tienda o fundación con organización verificada, no suspendida y fuera de la
categoría de colectivos de búsqueda. Elimina los segmentos de metadata del JPEG
y los bytes posteriores al fin de la imagen antes de guardar en el bucket
`publicaciones`. Devuelve `{ "path": "<organizacion>/<uuid>.jpg" }`.

## Configuración

- `SUPABASE_URL` y `SUPABASE_ANON_KEY`: las provee el runtime para comprobar
  sesión, perfil y organización con los permisos de la persona.
- `SUPABASE_SERVICE_ROLE_KEY`: la provee el runtime para guardar únicamente la
  imagen ya sanitizada. Nunca se devuelve al cliente.
- `AGORA_ORIGENES_PERMITIDOS`: orígenes de navegador permitidos, separados por
  comas. El helper compartido recorta espacios y barras finales. Si no hay
  entradas, usa `https://agoramx.app`, `https://agora-hackatonmx.onrender.com`,
  `http://127.0.0.1:5173` y `http://localhost:5173`. Una lista configurada
  reemplaza esos valores.

Solo los orígenes de esa lista reciben `Access-Control-Allow-Origin` con su
propio origen, tanto en éxito como en error. Un origen ajeno o ausente no lo
recibe. Todas las respuestas llevan `Vary: Origin`. `OPTIONS` responde 204 sin
sesión ni llamadas externas y anuncia `POST, OPTIONS`. CORS no sustituye las
comprobaciones de sesión y organización.

## Verificación local

Esta carpeta no define tareas Deno. Ejecutar desde aquí:

```sh
npx -y deno@2 test
npx -y deno@2 check index.ts handler.ts jpeg.ts handler_test.ts
```

Las pruebas usan respuestas HTTP y credenciales ficticias, sin red ni variables
reales. Cubren preflight, sesión ausente, métodos, errores externos y una subida
sanitizada para orígenes permitidos, ajenos y sin encabezado de origen.
