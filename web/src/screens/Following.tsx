import { useEffect, useState } from 'react'
import { useSession } from '../auth/useSession'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { EmptyState } from '../components/ui/EmptyState'
import { supabase } from '../lib/supabase'
import { formatMXN } from '../features/requests/data'
import './Following.css'
interface Donacion {
 id: string; solicitud_id: string; solicitud_titulo: string; folio: string; estado: string
 monto_centavos: number; creado_en: string; pagado_en: string | null
 articulos: {nombre: string; unidades: number}[]
}
export function Following() {
 const { user, status } = useSession()
 const [lectura, setLectura] = useState<{usuario: string; filas: Donacion[]; error: boolean} | null>(null)
 const [intento,setIntento] = useState(0)
 const [actualizando,setActualizando] = useState(false)
 useEffect(() => {
  let vigente=true
  if (user && supabase) supabase.rpc('mis_donaciones').then(({data,error}) => {
   if(vigente) { setLectura({usuario:user.id,filas:error ? [] : data ?? [],error:Boolean(error)}); setActualizando(false) }
  })
  return () => { vigente=false }
 },[user,intento])
 const resultado=lectura?.usuario===user?.id ? lectura : null
 return <main className="screen"><div className="screen__body screen__body--top fol">
  <div className="fol-head">
   <h1 className="page-title">Mis donaciones</h1>
   {user && supabase ? <Button variant="outline" className="fol-refresh" disabled={actualizando} onClick={()=>{setActualizando(true);setIntento(n=>n+1)}}>{actualizando ? 'Actualizando…' : 'Actualizar'}</Button> : null}
  </div>
  {status !== 'ready' ? <p className="fol-msg">Comprobando sesión…</p> : !user ? <><p className="fol-msg">Entra para consultar tus donaciones.</p><Button href="#/entrar">Entrar</Button></>
  : !resultado ? <p className="fol-msg">Cargando donaciones…</p> : resultado.error ? <p className="fol-msg" role="alert">No se pudieron consultar tus donaciones.</p>
  : resultado.filas.length===0 ? <EmptyState pose="caja-suministros" title="Aún no hay donaciones" description="Cuando dones con esta cuenta, aparecerán aquí." action={<Button variant="ink" href="#/solicitudes">Ver solicitudes</Button>} />
  : <ul className="fol-list">{resultado.filas.map(p => <li key={p.id}><Card className="fol-item">
   <h2 className="fol-item__title">{p.solicitud_titulo}</h2><p className="fol-item__meta">Referencia {p.folio} · {p.estado} · {formatMXN(p.monto_centavos/100)}</p>
   {p.pagado_en ? <p className="fol-item__proof">Comprobante de pago confirmado: {new Date(p.pagado_en).toLocaleString('es-MX')}</p> : <p className="fol-item__proof">Este intento aún no es un comprobante de pago.</p>}
   <ul className="fol-item__items">{p.articulos.map((a,i)=><li key={i}>{a.unidades} × {a.nombre}</li>)}</ul>
   <a className="fol-item__link" href={`#/solicitudes/${p.solicitud_id}`}>Ver solicitud</a>
  </Card></li>)}</ul>}
 </div></main>
}
