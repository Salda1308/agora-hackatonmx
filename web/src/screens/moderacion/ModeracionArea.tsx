import { useEffect, useState } from 'react'
import { useSession } from '../../auth/useSession'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { supabase } from '../../lib/supabase'
import { Marco } from '../fundacion/Marco'
import { createModeracionApi, validarMotivo } from './api'
import type { AltaPendiente, ContactoAlta, CuentaBloqueada } from './api'
import { MfaModeracion } from './MfaModeracion'
import './moderacion.css'

const api=supabase?createModeracionApi(supabase):null
export default function ModeracionArea() {
 const {user,status}=useSession()
 if(status!=='ready') return <Marco><p>Comprobando sesión…</p></Marco>
 if(!user || !api) return <Marco><p>Entra con tu cuenta del equipo de Ágora.</p><Button href="#/entrar">Entrar</Button></Marco>
 return <Marco><MfaModeracion key={user.id}><Panel key={user.id}/></MfaModeracion></Marco>
}
function Panel() {
 const [altas,setAltas]=useState<AltaPendiente[]>([])
 const [bloqueados,setBloqueados]=useState<CuentaBloqueada[]>([])
 const [detalle,setDetalle]=useState<{id:string; contacto:ContactoAlta}|null>(null)
 const [revision,setRevision]=useState(0)
 const [aviso,setAviso]=useState('')
 const [ocupado,setOcupado]=useState(false)
 const [accion,setAccion]=useState<{tipo:'aprobar'|'rechazar';alta:AltaPendiente}|null>(null)
 const [motivo,setMotivo]=useState('')
 const [cuenta,setCuenta]=useState('')
 useEffect(()=>{
  let vigente=true
  setDetalle(null)
  Promise.all([api!.pendientes(),api!.bloqueados()]).then(([a,b])=>{
   if(vigente){setAltas(a);setBloqueados(b)}
  }).catch(()=>{if(vigente){setAltas([]);setBloqueados([]);setAviso('No se pudo cargar. Comprueba el acceso y la verificación en dos pasos.')}})
  return ()=>{vigente=false}
 },[revision])
 async function actuar(fn:()=>Promise<unknown>,exito:string) {
  if(ocupado)return
  setOcupado(true);setAviso('')
  try{await fn();setAviso(exito);setAccion(null);setMotivo('');setRevision(n=>n+1)}
  catch(e){setAviso(e instanceof Error?e.message:'No se pudo completar.')}
  finally{setOcupado(false)}
 }
 async function abrir(id:string) {
  if(ocupado)return
  setDetalle(null);setOcupado(true);setAviso('')
  try{setDetalle({id,contacto:await api!.contacto(id)})}
  catch(e){setAviso(e instanceof Error?e.message:'No se pudo consultar.')}
  finally{setOcupado(false)}
 }
 return <div className="mod-stack"><h1 className="page-title">Moderación</h1>
  <p>Altas y bloqueo de cuentas. Cada consulta de contacto y decisión queda registrada.</p>
  {aviso?<p role="status">{aviso}</p>:null}
  <h2>Altas pendientes</h2>
  {altas.length===0?<p>Sin altas pendientes.</p>:altas.map(a=><Card key={a.id} className="mod-stack">
   <h3>{a.org_nombre} · {a.rol==='tienda'?'Tienda':'Fundación'}</h3>
   <p>{new Date(a.creada_en).toLocaleString('es-MX')}</p><p>{a.org_descripcion}</p>
   {a.enlace?<a href={a.enlace} target="_blank" rel="noopener noreferrer">Ver enlace de verificación</a>:null}
   <Button variant="outline" disabled={ocupado} onClick={()=>void abrir(a.id)}>Abrir solicitud y consultar contacto</Button>
   {detalle?.id===a.id?<><dl className="mod-datos">
    <dt>Contacto</dt><dd>{detalle.contacto.nombre_contacto}</dd><dt>Correo</dt><dd>{detalle.contacto.correo}</dd>
    <dt>Teléfono</dt><dd>{detalle.contacto.telefono}</dd><dt>Ciudad</dt><dd>{detalle.contacto.ciudad}</dd>
    {detalle.contacto.rfc?<><dt>RFC</dt><dd>{detalle.contacto.rfc}</dd></>:null}
   </dl><div className="wrap-row">
    <Button disabled={ocupado} onClick={()=>{setAccion({tipo:'aprobar',alta:a});setMotivo('')}}>Aprobar</Button>
    <Button variant="outline" disabled={ocupado} onClick={()=>{setAccion({tipo:'rechazar',alta:a});setMotivo('')}}>Rechazar</Button>
   </div></>:null}
  </Card>)}
  {accion?<Card><form className="stack" onSubmit={e=>{
   e.preventDefault()
   if(accion.tipo==='rechazar' && validarMotivo(motivo)){setAviso(validarMotivo(motivo)!);return}
   void actuar(()=>accion.tipo==='aprobar'?api!.aprobar(accion.alta.id):api!.rechazar(accion.alta.id,motivo),
    accion.tipo==='aprobar'?(accion.alta.rol==='tienda'?'Tienda aprobada. Administración debe habilitar su cobro por separado.':'Fundación aprobada.'):'Solicitud rechazada.')
  }}><h2>{accion.tipo==='aprobar'?'Confirmar aprobación':'Motivo del rechazo'}: {accion.alta.org_nombre}</h2>
   {accion.tipo==='rechazar'?<label>Motivo (5 a 500 caracteres)<textarea value={motivo} onChange={e=>setMotivo(e.target.value)} minLength={5} maxLength={500} required/></label>
   :<p>Confirmo que revisé la evidencia y que represento al equipo de Ágora.</p>}
   <Button type="submit" disabled={ocupado}>Confirmar</Button><Button variant="ghost" onClick={()=>setAccion(null)} disabled={ocupado}>Cancelar</Button>
  </form></Card>:null}
  <h2>Bloquear una cuenta</h2>
  <form className="stack" onSubmit={e=>{e.preventDefault();if(validarMotivo(motivo)){setAviso(validarMotivo(motivo)!);return}void actuar(()=>api!.bloquear(cuenta,motivo),'Cuenta bloqueada. Se detuvo su actividad.')}}>
   <label>Identificador de cuenta<input value={cuenta} onChange={e=>setCuenta(e.target.value)} required pattern="[0-9a-fA-F-]{36}"/></label>
   <label>Motivo<textarea value={motivo} onChange={e=>setMotivo(e.target.value)} required minLength={5} maxLength={500}/></label>
   <Button type="submit" disabled={ocupado}>Confirmar bloqueo de actividad</Button>
  </form>
  <h2>Cuentas bloqueadas</h2>
  {bloqueados.map(b=><Card key={b.usuario_id}><p>{b.usuario_id}</p><p>{b.motivo}</p>
   <Button variant="outline" disabled={ocupado} onClick={()=>void actuar(()=>api!.desbloquear(b.usuario_id),'Cuenta desbloqueada.')}>Desbloquear</Button>
  </Card>)}
  <Button variant="ghost" disabled={ocupado} onClick={()=>setRevision(n=>n+1)}>Actualizar</Button>
 </div>
}
