import { encabezadosCors, origenesPermitidos } from "../_shared/cors.ts";
import { Almacen, ErrorCobro, Reserva, validarEntrada } from "./domain.ts";
import { Configuracion, crearEnPey, ErrorPey, validarUrl } from "./pey.ts";

const HEADERS = {
  "Cache-Control": "no-store",
  "Content-Type": "application/json; charset=utf-8",
};

// Lista cerrada: nunca registrar la entrada, la respuesta de Pey ni excepciones.
function registrarCobro(
  reserva: Reserva,
  resultado: "creado" | "rechazado" | "incierto",
) {
  console.log(JSON.stringify({
    evento: "crear-cobro",
    resultado,
    pagoId: reserva.id,
    solicitudId: reserva.solicitudId,
    tiendaId: reserva.tiendaId,
    numRef: String(reserva.numRef),
    metodo: reserva.metodo,
    montoCentavos: reserva.montoCentavos,
    moneda: "MXN",
  }));
}

async function leerJson(req: Request): Promise<unknown> {
  if (
    !req.headers.get("content-type")?.toLowerCase().startsWith(
      "application/json",
    )
  ) {
    throw new ErrorCobro(415, "CONTENIDO_INVALIDO", "Usa application/json.");
  }
  const reader = req.body?.getReader();
  if (!reader) {
    throw new ErrorCobro(400, "JSON_INVALIDO", "Envía un objeto JSON válido.");
  }
  const chunks: Uint8Array[] = [];
  let bytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    bytes += value.length;
    if (bytes > 16384) {
      await reader.cancel();
      throw new ErrorCobro(
        413,
        "PETICION_DEMASIADO_GRANDE",
        "La petición excede el tamaño permitido.",
      );
    }
    chunks.push(value);
  }
  const joined = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.length;
  }
  try {
    return JSON.parse(new TextDecoder().decode(joined));
  } catch {
    throw new ErrorCobro(400, "JSON_INVALIDO", "Envía un objeto JSON válido.");
  }
}

// IP del cliente según el proxy de la plataforma. Es de mejor esfuerzo: un
// cliente puede anteponer valores a x-forwarded-for, por eso se prefieren las
// cabeceras que fija el proxy. Sin IP no se aplica el límite por origen.
export function ipDe(req: Request): string | null {
  const ip = req.headers.get("cf-connecting-ip") ??
    req.headers.get("x-real-ip") ??
    req.headers.get("x-forwarded-for")?.split(",")[0];
  const limpia = ip?.trim().slice(0, 64);
  return limpia ? limpia : null;
}

// HMAC de la IP: la tabla de conteo nunca guarda la dirección en claro.
export function crearClaveOrigen(secreto: string) {
  const llave = crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secreto),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return async (req: Request): Promise<string | null> => {
    const ip = ipDe(req);
    if (!ip) return null;
    const firma = await crypto.subtle.sign(
      "HMAC",
      await llave,
      new TextEncoder().encode(`crear-cobro:${ip}`),
    );
    return Array.from(
      new Uint8Array(firma),
      (b) => b.toString(16).padStart(2, "0"),
    ).join("");
  };
}

export function crearHandler(
  almacen: Almacen,
  config: Configuracion,
  fetcher: typeof fetch = fetch,
  emitirSeguimiento?: (pagoId: string) => Promise<string>,
  claveOrigen?: (req: Request) => Promise<string | null>,
  autenticar?: (req: Request) => Promise<string>,
  permitidos: string[] = origenesPermitidos(),
) {
  return async (req: Request): Promise<Response> => {
    const headers = {
      ...HEADERS,
      ...encabezadosCors(req.headers.get("origin"), permitidos),
    };
    const responder = (body: unknown, status: number) =>
      new Response(JSON.stringify(body), { status, headers });
    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers });
    }
    if (req.method !== "POST") {
      return responder({ error: { codigo: "METODO_NO_PERMITIDO" } }, 405);
    }
    let reserva: Reserva | undefined;
    try {
      if (!autenticar) {
        throw new ErrorCobro(
          401,
          "SESION_REQUERIDA",
          "Inicia sesión para donar.",
        );
      }
      const donanteId = await autenticar(req);
      const origen = (await claveOrigen?.(req)) ?? undefined;
      const entrada = validarEntrada(await leerJson(req));
      if (entrada.metodo === "link") {
        validarUrl(config.successUrl);
        validarUrl(config.backUrl);
      }
      reserva = await almacen.reservar(
        entrada,
        (ref) => {
          config.cuenta(ref, entrada.metodo);
        },
        origen,
        donanteId,
      );
      const resumen = {
        pagoId: reserva.id,
        ...(emitirSeguimiento
          ? { seguimientoToken: await emitirSeguimiento(reserva.id) }
          : {}),
        numRef: String(reserva.numRef),
        metodo: reserva.metodo,
        montoCentavos: reserva.montoCentavos,
        moneda: "MXN",
      };
      let definitivo = false;
      try {
        const resultado = await crearEnPey(
          reserva,
          entrada,
          config.cuenta(reserva.credencialRef, entrada.metodo),
          config,
          fetcher,
        );
        await almacen.guardarResultado(reserva, resultado);
        registrarCobro(reserva, "creado");
        return responder({ ...resumen, estado: "creado", ...resultado }, 201);
      } catch (error) {
        definitivo = error instanceof ErrorPey && error.definitivo;
        try {
          await almacen.marcarIntento(
            reserva,
            definitivo ? "rechazado" : "incierto",
          );
        } catch {
          // Si no se puede liberar la reserva, tratarla también como incierta.
          definitivo = false;
        }
      }
      registrarCobro(reserva, definitivo ? "rechazado" : "incierto");
      return responder({
        ...resumen,
        estado: definitivo ? "fallido" : "creado",
        error: {
          codigo: definitivo ? "PEY_RECHAZO_COBRO" : "COBRO_INCIERTO",
          mensaje: definitivo
            ? "Pey rechazó el cobro."
            : "El cobro requiere conciliación. Conserva pagoId y no repitas el intento automáticamente.",
        },
      }, definitivo ? 502 : 202);
    } catch (error) {
      if (reserva) registrarCobro(reserva, "incierto");
      if (error instanceof ErrorCobro) {
        return responder({
          error: { codigo: error.codigo, mensaje: error.message },
        }, error.status);
      }
      // Nunca imprimir excepciones SQL, cuerpos, secretos ni el teléfono del push.
      return responder({
        error: {
          codigo: "COBRO_NO_DISPONIBLE",
          mensaje: "El servicio de cobro no está disponible.",
        },
      }, 503);
    }
  };
}
