import assert from 'node:assert/strict'
import {test} from 'node:test'
import {createCuentaApi} from '../../src/auth/cuenta.ts'
import {parseHash} from '../../src/lib/router.ts'
test('recuperación y restablecimiento tienen rutas propias',()=>{
 assert.deepEqual(parseHash('#/recuperar'),{name:'recuperar'})
 assert.deepEqual(parseHash('#/restablecer'),{name:'restablecer'})
})
test('registro y recuperación envían el captcha al servidor',async()=>{
 const llamadas: unknown[]=[]
 const client={auth:{
  signUp:async(input:unknown)=>{llamadas.push(input);return {data:{session:null},error:null}},
  resetPasswordForEmail:async(...input:unknown[])=>{llamadas.push(input);return {error:null}},
  updateUser:async(input:unknown)=>{llamadas.push(input);return {error:null}},
 }} as unknown as Parameters<typeof createCuentaApi>[0]
 const api=createCuentaApi(client)
 await api.crearCuenta(' Ana@Ejemplo.test ','una-clave-de-prueba','https://ejemplo.test/','captcha-registro')
 await api.recuperar(' Ana@Ejemplo.test ','https://ejemplo.test/','captcha-recuperar')
 await api.cambiarContrasena('nueva-clave-de-prueba')
 assert.deepEqual(llamadas,[
  {email:'ana@ejemplo.test',password:'una-clave-de-prueba',options:{emailRedirectTo:'https://ejemplo.test/',captchaToken:'captcha-registro'}},
  ['ana@ejemplo.test',{redirectTo:'https://ejemplo.test/',captchaToken:'captcha-recuperar'}],
  {password:'nueva-clave-de-prueba'},
 ])
})
test('recuperación no revela si el correo tiene cuenta',async()=>{
 const client={auth:{resetPasswordForEmail:async()=>({error:{code:'user_not_found'}})}} as unknown as Parameters<typeof createCuentaApi>[0]
 await createCuentaApi(client).recuperar('ausente@ejemplo.test','https://ejemplo.test/','captcha')
})
