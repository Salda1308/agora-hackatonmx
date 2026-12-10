import { encabezadosCors, ORIGENES_POR_OMISION, origenesPermitidos } from "./cors.ts";

const igual = (a: unknown, b: unknown) => {
  if (JSON.stringify(a) !== JSON.stringify(b)) {
    throw new Error(`${JSON.stringify(a)} != ${JSON.stringify(b)}`);
  }
};

Deno.test("sin variable usa los orígenes por omisión", () => {
  igual(origenesPermitidos(undefined), ORIGENES_POR_OMISION);
  igual(origenesPermitidos(" , "), ORIGENES_POR_OMISION);
});

Deno.test("la variable reemplaza la lista y quita la barra final", () => {
  igual(origenesPermitidos("https://agoramx.app/, http://x.test"), [
    "https://agoramx.app",
    "http://x.test",
  ]);
});

Deno.test("refleja solo un origen permitido", () => {
  const ok = encabezadosCors("https://agoramx.app", ORIGENES_POR_OMISION);
  igual(ok["Access-Control-Allow-Origin"], "https://agoramx.app");
  igual(ok["Vary"], "Origin");
  const ajeno = encabezadosCors("https://malo.test", ORIGENES_POR_OMISION);
  igual(ajeno["Access-Control-Allow-Origin"], undefined);
  igual(encabezadosCors(null, ORIGENES_POR_OMISION)["Access-Control-Allow-Origin"], undefined);
});
