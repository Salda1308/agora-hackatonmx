import { crearHandler } from "./handler.ts";

function assert(valor: unknown): asserts valor {
  if (!valor) throw new Error("Falló una comprobación");
}

const PERMITIDO = "https://tienda.example";
const AJENO = "https://ajeno.example";
const ORG = "11111111-1111-4111-8111-111111111111";
// JPEG mínimo ficticio con APP1 para comprobar que la subida sigue sanitizada.
const JPEG = new Uint8Array([
  0xff,
  0xd8,
  0xff,
  0xe1,
  0x00,
  0x04,
  0x41,
  0x42,
  0xff,
  0xda,
  0x00,
  0x02,
  0x01,
  0x02,
  0xff,
  0xd9,
]);

function entorno(opciones: { falloEn?: string; lanzar?: boolean } = {}) {
  const llamadas: string[] = [];
  const variables: Record<string, string> = {
    AGORA_ORIGENES_PERMITIDOS: ` ${PERMITIDO}/, https://otra.example `,
    SUPABASE_URL: "http://supabase.example",
    SUPABASE_ANON_KEY: "anonima-ficticia",
    SUPABASE_SERVICE_ROLE_KEY: "servicio-ficticio",
  };
  let subida: Uint8Array | undefined;
  const fetcher: typeof fetch = async (input, init) => {
    const url = String(input);
    llamadas.push(url);
    if (opciones.lanzar) throw new Error("fallo ficticio");
    if (opciones.falloEn && url.includes(opciones.falloEn)) {
      return new Response(null, { status: 500 });
    }
    if (url.endsWith("/auth/v1/user")) {
      return Response.json({ id: "usuario-ficticio" });
    }
    if (url.includes("/perfiles?")) {
      return Response.json([{ organizacion_id: ORG, rol: "tienda" }]);
    }
    if (url.includes("/organizaciones?")) return Response.json([{ id: ORG }]);
    assert(url.includes("/storage/v1/object/publicaciones/"));
    subida = new Uint8Array(await new Response(init?.body).arrayBuffer());
    return new Response(null, { status: 200 });
  };
  return {
    handler: crearHandler({ env: (nombre) => variables[nombre], fetcher }),
    llamadas,
    subida: () => subida,
  };
}

function peticion(origin: string | null, method = "POST", sesion = true) {
  const headers = new Headers({ "content-type": "image/jpeg" });
  if (origin) headers.set("origin", origin);
  if (sesion) headers.set("authorization", "Bearer sesion-ficticia");
  return new Request("http://localhost/t17-imagen", {
    method,
    headers,
    body: method === "POST" ? JPEG : undefined,
  });
}

function comprobarCors(response: Response, origin: string | null) {
  assert(
    response.headers.get("access-control-allow-origin") ===
      (origin === PERMITIDO ? origin : null),
  );
  assert(response.headers.get("vary") === "Origin");
  assert(
    response.headers.get("access-control-allow-methods") === "POST, OPTIONS",
  );
  assert(
    response.headers.get("access-control-allow-headers") ===
      "authorization, apikey, content-type, x-client-info",
  );
}

Deno.test("CORS: OPTIONS responde 204 sin autenticación ni llamadas externas", async () => {
  const e = entorno();
  for (const origin of [PERMITIDO, AJENO, null]) {
    const response = await e.handler(peticion(origin, "OPTIONS", false));
    assert(response.status === 204);
    assert(await response.text() === "");
    comprobarCors(response, origin);
  }
  assert(e.llamadas.length === 0);
});

Deno.test("CORS: métodos y sesión conservan los encabezados por origen", async () => {
  const e = entorno();
  for (const origin of [PERMITIDO, AJENO, null]) {
    for (const [method, status] of [["GET", 405], ["POST", 401]] as const) {
      const response = await e.handler(peticion(origin, method, false));
      assert(response.status === status);
      comprobarCors(response, origin);
    }
  }
  assert(e.llamadas.length === 0);
});

Deno.test("CORS: subida sanitizada refleja solo el origen permitido", async () => {
  for (const origin of [PERMITIDO, AJENO, null]) {
    const e = entorno();
    const response = await e.handler(peticion(origin));
    assert(response.status === 200);
    comprobarCors(response, origin);
    const { path } = await response.json();
    assert(path.startsWith(`${ORG}/`) && path.endsWith(".jpg"));
    assert(e.llamadas.length === 4);
    assert(
      JSON.stringify(Array.from(e.subida()!)) === JSON.stringify([
        0xff,
        0xd8,
        0xff,
        0xda,
        0x00,
        0x02,
        0x01,
        0x02,
        0xff,
        0xd9,
      ]),
    );
  }
});

Deno.test("CORS: errores de servicios externos conservan los encabezados", async () => {
  for (const origin of [PERMITIDO, AJENO]) {
    for (
      const [falloEn, status] of [
        ["/auth/v1/user", 401],
        ["/perfiles?", 403],
        ["/organizaciones?", 403],
        ["/storage/", 502],
      ] as const
    ) {
      const e = entorno({ falloEn });
      const response = await e.handler(peticion(origin));
      assert(response.status === status);
      comprobarCors(response, origin);
    }
    const e = entorno({ lanzar: true });
    const response = await e.handler(peticion(origin));
    assert(response.status === 500);
    comprobarCors(response, origin);
  }
});

Deno.test("CORS: sin configuración usa los orígenes conocidos de Ágora", async () => {
  const handler = crearHandler({ env: () => undefined });
  const origin = "https://agoramx.app";
  const response = await handler(peticion(origin, "OPTIONS", false));
  assert(response.status === 204);
  assert(response.headers.get("access-control-allow-origin") === origin);
});
