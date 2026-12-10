// CORS limitado a los orígenes de Ágora (regla de AGO-26, paso 8 de AGO-44).
// La lista viene de AGORA_ORIGENES_PERMITIDOS (separada por comas); sin ella se
// usan las direcciones conocidas de la web y las de desarrollo local.
export const ORIGENES_POR_OMISION = [
  "https://agoramx.app",
  "https://agora-hackatonmx.onrender.com",
  "http://127.0.0.1:5173",
  "http://localhost:5173",
];

export function origenesPermitidos(valor?: string | null): string[] {
  const lista = (valor ?? "").split(",").map((o) => o.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  return lista.length ? lista : ORIGENES_POR_OMISION;
}

// Encabezados CORS para una petición: refleja el origen solo si está permitido.
// Un origen ajeno no recibe Access-Control-Allow-Origin y el navegador bloquea.
export function encabezadosCors(
  origen: string | null,
  permitidos: string[],
  metodos = "POST, OPTIONS",
): Record<string, string> {
  const base: Record<string, string> = {
    "Access-Control-Allow-Headers":
      "authorization, apikey, content-type, x-client-info",
    "Access-Control-Allow-Methods": metodos,
    "Vary": "Origin",
  };
  if (origen && permitidos.includes(origen)) {
    base["Access-Control-Allow-Origin"] = origen;
  }
  return base;
}
