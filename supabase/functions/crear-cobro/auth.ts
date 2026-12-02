import { ErrorCobro } from "./domain.ts";

// Valida la sesión con Auth, nunca con un UUID o un JWT decodificado por el cliente.
export function autenticarDonante(url: string, apikey: string, fetcher: typeof fetch = fetch) {
  return async (req: Request): Promise<string> => {
    const authorization = req.headers.get("authorization") ?? "";
    if (!/^Bearer \S+$/i.test(authorization)) {
      throw new ErrorCobro(401, "SESION_REQUERIDA", "Inicia sesión y confirma tu correo para donar.");
    }
    const response = await fetcher(`${url}/auth/v1/user`, {
      headers: { authorization, apikey },
    });
    if (!response.ok) {
      throw new ErrorCobro(401, "SESION_INVALIDA", "Vuelve a entrar a tu cuenta.");
    }
    const user = await response.json();
    if (typeof user.id !== "string" || !/^[0-9a-f-]{36}$/i.test(user.id) || !user.email_confirmed_at) {
      throw new ErrorCobro(403, "CORREO_SIN_CONFIRMAR", "Confirma tu correo para donar.");
    }
    return user.id;
  };
}
