import { autenticarDonante } from "./auth.ts";
import { crearHandler } from "./handler.ts";
import type { Almacen } from "./domain.ts";
import { assert, igual } from "./test_helpers.ts";
Deno.test("Auth rechaza anónimo, token inválido y correo sin confirmar", async () => {
 for (const [authorization, status, body] of [
  ["",200,{}], ["Bearer falso",401,{}], ["Bearer valido",200,{id:"77000000-0000-0000-0000-000000000001"}],
 ] as const) {
  let fallo=false;
  const auth=autenticarDonante("http://localhost","publica", (()=>Promise.resolve(new Response(JSON.stringify(body),{status}))) as typeof fetch);
  try { await auth(new Request("http://localhost",{headers:{authorization}})); } catch { fallo=true; }
  assert(fallo);
 }
});
Deno.test("Auth usa UUID verificado por servidor", async () => {
 const id="77000000-0000-0000-0000-000000000001";
 const auth=autenticarDonante("http://localhost","publica", ((url: string,init: RequestInit)=>{
  igual(url,"http://localhost/auth/v1/user");
  igual((init.headers as Record<string,string>).authorization,"Bearer valido");
  return Promise.resolve(new Response(JSON.stringify({id,email_confirmed_at:"2026-12-02"})));
 }) as typeof fetch);
 igual(await auth(new Request("http://localhost",{headers:{authorization:"Bearer valido"}})),id);
});
Deno.test("Handler cerrado sin autenticador no reserva ni llama a pey", async () => {
 let llamadas=0;
 const almacen={reservar(){llamadas++;}} as unknown as Almacen;
 const config={cuenta:()=>({apiKey:"test",useLinkedAccount:true}),maximoCentavos:1,successUrl:"",backUrl:""};
 const response=await crearHandler(almacen,config)(new Request("http://localhost",{method:"POST"}));
 igual(response.status,401); igual(llamadas,0);
});
