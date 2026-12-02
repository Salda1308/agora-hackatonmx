import { useEffect, useState } from 'react'
import { useSession } from '../auth/useSession'
import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { supabase } from '../lib/supabase'
import { formatMXN } from '../features/requests/data'
interface Donacion {
 id: string; solicitud_id: string; solicitud_titulo: string; folio: string; estado: string
 monto_centavos: number; creado_en: string; pagado_en: string | null
 articulos: {nombre: string; unidades: number}[]
}
export function Following() {
 const { user, status } = useSession()
 const [lectura, setLectura] = useState<{usuario: string; filas: Donacion[]; error: boolean} | null>(null)
 const [intento,setIntento] = useState(0)
 useEffect(() => {
  let vigente=true
  if (user && supabase) supabase.rpc('mis_donaciones').then(({data,error}) => {
   if(vigente) setLectura({usuario:user.id,filas:error ? [] : data ?? [],error:Boolean(error)})
  })
  return () => { vigente=false }
 },[user?.id,intento])
 const resultado=lectura?.usuario===user?.id ? lectura : null
 return <main className="screen"><div className="screen__body screen__body--top">
  <h1 className="page-title">Mis donaciones</h1>
  {status !== 'ready' ? <p>Comprobando sesión…</p> : !user ? <><p>Entra para consultar tus donaciones.</p><Button href="#/entrar">Entrar</Button></>
  : !resultado ? <p>Cargando donaciones…</p> : resultado.error ? <p role="alert">No se pudieron consultar tus donaciones.</p>
  : resultado.filas.length===0 ? <p>Aún no tienes donaciones asociadas a esta cuenta.</p>
  : resultado.filas.map(p => <Card key={p.id}>
   <h2>{p.solicitud_titulo}</h2><p>Referencia {p.folio} · {p.estado} · {formatMXN(p.monto_centavos/100)}</p>
   {p.pagado_en ? <p>Comprobante de pago confirmado: {new Date(p.pagado_en).toLocaleString('es-MX')}</p> : <p>Este intento aún no es un comprobante de pago.</p>}
   <ul>{p.articulos.map((a,i)=><li key={i}>{a.unidades} × {a.nombre}</li>)}</ul>
   <a href={`#/solicitud/${p.solicitud_id}`}>Ver solicitud</a>
  </Card>)}
  {user ? <Button variant="ghost" onClick={()=>setIntento(n=>n+1)}>Actualizar</Button> : null}
 </div></main>
}
