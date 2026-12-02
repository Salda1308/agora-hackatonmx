import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { useSession } from '../../auth/useSession'
import { Button } from '../../components/ui/Button'
import { supabase } from '../../lib/supabase'

export function MfaModeracion({ children }: { children: ReactNode }) {
  const { session } = useSession()
  const [estado,setEstado] = useState<'cargando'|'sin-acceso'|'mfa'|'listo'>('cargando')
  const [factor,setFactor] = useState<string | null>(null)
  const [qr,setQr] = useState<string | null>(null)
  const [codigo,setCodigo] = useState('')
  const [error,setError] = useState('')
  const [ocupado,setOcupado] = useState(false)
  useEffect(() => {
    let vigente=true
    async function leer() {
      if(!supabase) return
      const {data:miembro,error}=await supabase.rpc('moderacion_acceso')
      if(error || !miembro) { if(vigente)setEstado('sin-acceso'); return }
      const {data:aal,error:fallo}=await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
      const {data:factores,error:falloFactores}=await supabase.auth.mfa.listFactors()
      if(!vigente)return
      if(fallo || falloFactores) {setEstado('sin-acceso');return}
      setFactor(factores.totp[0]?.id ?? null)
      setEstado(aal.currentLevel==='aal2'?'listo':'mfa')
    }
    void leer().catch(()=> {if(vigente)setEstado('sin-acceso')})
    return ()=>{vigente=false}
  },[session?.access_token])
  const preparar=async()=>{
    if(!supabase || ocupado)return
    setOcupado(true);setError('')
    try {
      const {data:factores,error:fallo}=await supabase.auth.mfa.listFactors()
      if(fallo)throw fallo
      for(const f of factores.all.filter(f=>f.factor_type==='totp' && f.status==='unverified')) {
        const {error}=await supabase.auth.mfa.unenroll({factorId:f.id});if(error)throw error
      }
      const {data,error}=await supabase.auth.mfa.enroll({factorType:'totp',friendlyName:'Ágora moderación'})
      if(error)throw error
      setFactor(data.id);setQr(data.totp.qr_code)
    } catch {setError('No se pudo preparar el segundo factor. Reintenta.')} finally {setOcupado(false)}
  }
  const verificar=async()=>{
    if(!supabase || !factor || ocupado)return
    setOcupado(true);setError('')
    try {
      const {error}=await supabase.auth.mfa.challengeAndVerify({factorId:factor,code:codigo.trim()})
      if(error)throw error
      setCodigo('');setQr(null);setEstado('listo')
    } catch {setError('Código no válido o vencido. Usa el código actual de tu app.')} finally {setOcupado(false)}
  }
  if(estado==='listo')return children
  if(estado==='cargando')return <p>Comprobando acceso del equipo…</p>
  if(estado==='sin-acceso')return <p role="alert">Esta cuenta no tiene acceso a moderación.</p>
  return <section className="stack"><h1>Verificación de moderación</h1>
    <p>Necesitas el segundo factor de tu app autenticadora para acceder.</p>
    {!factor ? <Button disabled={ocupado} onClick={()=>void preparar()}>Configurar app autenticadora</Button> : null}
    {qr ? <><p>Escanea el código con tu app. No lo compartas.</p><img src={qr} alt="Código de configuración TOTP" width={220} height={220}/></> : null}
    {factor ? <form onSubmit={e=>{e.preventDefault();void verificar()}}>
      <label htmlFor="mod-totp">Código de 6 dígitos</label>
      <input id="mod-totp" value={codigo} onChange={e=>setCodigo(e.target.value)} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required/>
      <Button type="submit" disabled={ocupado || !/^\d{6}$/.test(codigo)}>Verificar</Button>
    </form> : null}
    {error ? <p role="alert">{error}</p> : null}
  </section>
}
