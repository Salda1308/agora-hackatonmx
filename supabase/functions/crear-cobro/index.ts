import { autenticarDonante } from "./auth.ts";
import { origenesPermitidos } from "../_shared/cors.ts";
import { seguimiento } from "../_shared/seguimiento.ts";
import { crearClaveOrigen, crearHandler } from "./handler.ts";
import { leerCuenta } from "./pey.ts";
import { conectar, crearAlmacen } from "./store.ts";

// SUPABASE_DB_URL lo proporciona el runtime. Una conexión SQL permite reservar
// pagos y pago_articulos atómicamente sin agregar RPCs ni cambiar políticas.
const sql = conectar(Deno.env.get("SUPABASE_DB_URL") ?? "");
const limite = Number(Deno.env.get("PEY_MAXIMO_CENTAVOS") ?? "1");
if (!Number.isSafeInteger(limite) || limite < 1 || limite > 100000000) {
  throw new Error(
    "PEY_MAXIMO_CENTAVOS debe ser un entero entre 1 y 100000000.",
  );
}

const secreto = Deno.env.get("AGORA_SEGUIMIENTO_SECRET") ?? "";
const tokens = seguimiento(secreto);

Deno.serve(crearHandler(
  crearAlmacen(sql, limite),
  {
    cuenta: (ref, metodo) => leerCuenta(Deno.env.get, ref, metodo),
    maximoCentavos: limite,
    successUrl: Deno.env.get("PEY_SUCCESS_URL") ?? "",
    backUrl: Deno.env.get("PEY_BACK_URL") ?? "",
  },
  fetch,
  tokens.emitir,
  crearClaveOrigen(secreto),
  autenticarDonante(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_ANON_KEY") ?? "",
  ),
  origenesPermitidos(Deno.env.get("AGORA_ORIGENES_PERMITIDOS")),
));
