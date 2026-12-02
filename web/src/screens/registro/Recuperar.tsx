import { useState } from 'react'
import { Captcha } from '../../auth/Captcha'
import { validarContrasena,validarCorreo } from '../../auth/alta-validacion'
import { urlDeRegreso } from '../../auth/cuenta'
import { useSession } from '../../auth/useSession'
import { Button } from '../../components/ui/Button'
import { Marco } from '../fundacion/Marco'
import { cuenta } from './datos'
export function Recuperar({restablecer}:{restablecer:boolean}) {
 const {user,signOut}=useSession()
 const [correo,setCorreo]=useState('')
 const [clave,setClave]=useState('')
 const [confirmacion,setConfirmacion]=useState('')
 const [captcha,setCaptcha]=useState('')
 const [revision,setRevision]=useState(0)
 const [aviso,setAviso]=useState('')
 const [ocupado,setOcupado]=useState(false)
 const [listo,setListo]=useState(false)
 return <Marco><h1 className="page-title">{restablecer?'Restablecer contraseña':'Recuperar contraseña'}</h1>
  {listo?<p role="status">{restablecer?'Contraseña guardada. Vuelve a entrar.':'Si el correo tiene cuenta, recibirá un enlace. Revisa spam y espera unos minutos.'}</p>:restablecer && !user?
  <p>Necesitas abrir un enlace de recuperación vigente. Solicita uno nuevo.</p>:
  <form className="reg-form" onSubmit={e=>{
   e.preventDefault();if(ocupado)return
   const error=restablecer?validarContrasena(clave) ?? (clave===confirmacion?null:'Las contraseñas no coinciden.'):validarCorreo(correo)
   if(error){setAviso(error);return}
   if(!restablecer && !captcha){setAviso('Completa la verificación antiabuso.');return}
   setOcupado(true);setAviso('')
   void (async()=>{
    try{
     if(restablecer){await cuenta.cambiarContrasena(clave);setClave('');setConfirmacion('');await signOut()}
     else await cuenta.recuperar(correo,urlDeRegreso(window.location),captcha)
     setListo(true)
    }catch(e){setAviso(e instanceof Error?e.message:'No se pudo completar.')}
    finally{setOcupado(false);setCaptcha('');setRevision(n=>n+1)}
   })()
  }}>
   {restablecer?<><label>Nueva contraseña<input type="password" autoComplete="new-password" value={clave} onChange={e=>setClave(e.target.value)} minLength={10} required/></label>
   <label>Repetir contraseña<input type="password" autoComplete="new-password" value={confirmacion} onChange={e=>setConfirmacion(e.target.value)} minLength={10} required/></label></>
   :<><label>Correo<input type="email" autoComplete="email" value={correo} onChange={e=>setCorreo(e.target.value)} required/></label><Captcha key={revision} onToken={setCaptcha}/></>}
   <Button type="submit" disabled={ocupado || (!restablecer && !captcha)}>{restablecer?'Guardar contraseña':'Enviar enlace'}</Button>
  </form>}
  {aviso?<p role="alert">{aviso}</p>:null}
  <a href="#/recuperar">Solicitar otro enlace</a><Button variant="outline" href="#/entrar">Volver a entrar</Button>
 </Marco>
}
