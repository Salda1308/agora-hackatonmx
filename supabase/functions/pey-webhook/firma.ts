// Standard Webhooks: HMAC-SHA256 sobre "id.timestamp.body", la llave es la
// parte base64 del secreto whsec_ y el header trae entradas "v1,<base64>".

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

function bytesToBase64(bytes: ArrayBuffer): string {
  return btoa(String.fromCharCode(...new Uint8Array(bytes)));
}

function timingSafeEqual(a: string, b: string): boolean {
  // Siempre recorre los 44 caracteres del HMAC esperado, incluso si la firma
  // recibida tiene otra longitud. No termina al encontrar una diferencia.
  let diff = a.length ^ b.length;
  for (let i = 0; i < b.length; i++) {
    diff |= (a.charCodeAt(i) || 0) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function leerSecretos(lista?: string, anterior?: string): string[] {
  return [
    ...new Set(
      [...(lista ?? "").split(","), anterior ?? ""]
        .map((secreto) => secreto.trim()).filter(Boolean),
    ),
  ];
}

export async function firmar(
  secret: string,
  id: string,
  timestamp: string,
  body: string,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    base64ToBytes(secret.replace(/^whsec_/, "")),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(`${id}.${timestamp}.${body}`),
  );
  return bytesToBase64(mac);
}

export async function verificarFirma(
  secretos: string | readonly string[],
  headers: Headers,
  body: string,
  ahoraSegundos: number,
): Promise<"valida" | "invalida" | "sin_headers"> {
  const id = headers.get("webhook-id");
  const timestamp = headers.get("webhook-timestamp");
  const signatures = headers.get("webhook-signature");
  if (!id || !timestamp || !signatures) return "sin_headers";
  if (!/^[0-9]{1,12}$/.test(timestamp)) return "invalida";
  if (Math.abs(ahoraSegundos - Number(timestamp)) > 300) return "invalida";

  const recibidas = signatures.split(" ").filter((s) => s.startsWith("v1,"))
    .map((s) => s.slice(3));
  let coincidencias = 0;
  for (const secreto of typeof secretos === "string" ? [secretos] : secretos) {
    let expected: string;
    try {
      expected = await firmar(secreto, id, timestamp, body);
    } catch {
      // Una clave mal configurada no impide validar las demás ni se registra.
      continue;
    }
    for (const sig of recibidas) {
      coincidencias |= Number(timingSafeEqual(sig, expected));
    }
  }
  return coincidencias ? "valida" : "invalida";
}
