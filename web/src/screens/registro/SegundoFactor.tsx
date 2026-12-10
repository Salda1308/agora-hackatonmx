import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { useSession } from '../../auth/useSession'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { CocoLoading } from '../../components/ui/CocoLoading'
import { supabase } from '../../lib/supabase'
import { Campo } from './comun'
import { Marco } from '../fundacion/Marco'
import './registro.css'

/**
 * Segundo paso del acceso del equipo de moderación. Se muestra antes de entrar a cualquier
 * pantalla: con TOTP ya vinculado pide el código; si no, primero vincula la app autenticadora.
 */
export default function SegundoFactor({ onListo }: { onListo: () => void }) {
  const { signOut } = useSession()
  const [cargando, setCargando] = useState(true)
  const [factor, setFactor] = useState<string | null>(null)
  const [qr, setQr] = useState<string | null>(null)
  const [secreto, setSecreto] = useState<string | null>(null)
  const [codigo, setCodigo] = useState('')
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)

  useEffect(() => {
    let vigente = true
    async function leer() {
      if (!supabase) throw new Error('sin cliente')
      const { data, error: fallo } = await supabase.auth.mfa.listFactors()
      if (fallo) throw fallo
      if (!vigente) return
      setFactor(data.totp[0]?.id ?? null)
      setCargando(false)
    }
    void leer().catch(() => {
      if (!vigente) return
      setError('No pudimos comprobar tu segundo factor. Reintenta.')
      setCargando(false)
    })
    return () => { vigente = false }
  }, [])

  const preparar = async () => {
    if (!supabase || ocupado) return
    setOcupado(true)
    setError('')
    try {
      const { data: factores, error: fallo } = await supabase.auth.mfa.listFactors()
      if (fallo) throw fallo
      for (const f of factores.all.filter((item) => item.factor_type === 'totp' && item.status === 'unverified')) {
        const { error: falloBaja } = await supabase.auth.mfa.unenroll({ factorId: f.id })
        if (falloBaja) throw falloBaja
      }
      const { data, error: falloEnroll } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'Ágora moderación' })
      if (falloEnroll) throw falloEnroll
      setFactor(data.id)
      setQr(data.totp.qr_code)
      setSecreto(data.totp.secret)
    } catch {
      setError('No se pudo preparar el segundo factor. Reintenta.')
    } finally {
      setOcupado(false)
    }
  }

  const verificar = async (e: FormEvent) => {
    e.preventDefault()
    if (!supabase || !factor || ocupado) return
    if (!/^\d{6}$/.test(codigo)) {
      setError('Escribe los 6 dígitos de tu app autenticadora.')
      return
    }
    setOcupado(true)
    setError('')
    try {
      const { error: fallo } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor, code: codigo })
      if (fallo) throw fallo
      setCodigo('')
      onListo()
    } catch {
      setError('Código no válido o vencido. Usa el código actual de tu app.')
    } finally {
      setOcupado(false)
    }
  }

  const salir = () => { void signOut().then(() => { window.location.hash = '#/' }).catch(() => {}) }

  return (
    <Marco>
      <div className="reg-dual reg-dual--entrar">
        <h1 className="visually-hidden">Verificación en dos pasos de Ágora</h1>
        <section className="reg-dual__pane reg-dual__pane--entrar" aria-label="Verificación en dos pasos">
          {cargando ? <CocoLoading title="Comprobando tu acceso…" size={88} /> : (
            <Card>
              <div className="reg-auth__form-head">
                <span>Paso 2 de 2</span>
                <h2>Verificación en dos pasos</h2>
                <p>{factor && !qr ? 'Ingresa el código de 6 dígitos de tu app autenticadora.' : 'Tu cuenta del equipo necesita una app autenticadora.'}</p>
              </div>
              {!factor ? (
                <div className="reg-form">
                  <p className="reg-field__hint">Vincula una app autenticadora para generar códigos temporales cada vez que entres.</p>
                  {error ? <p className="reg-error" role="alert">{error}</p> : null}
                  <Button variant="ink" size="lg" block disabled={ocupado} onClick={() => void preparar()}>
                    {ocupado ? 'Preparando…' : 'Configurar app autenticadora'}
                  </Button>
                </div>
              ) : (
                <form className="reg-form" noValidate onSubmit={(e) => void verificar(e)} aria-busy={ocupado}>
                  {qr ? (
                    <div className="reg-totp-qr">
                      <p className="reg-field__hint">Escanea el código con tu app autenticadora. No lo compartas.</p>
                      <img src={qr} alt="Código de configuración TOTP" width={176} height={176} />
                      {secreto ? <p className="reg-field__hint">Si usas este mismo teléfono, agrega la cuenta a mano con esta clave: <code>{secreto}</code></p> : null}
                    </div>
                  ) : null}
                  <Campo etiqueta="Código de 6 dígitos" error={error || undefined}>
                    {(props) => <input {...props} className="reg-totp-input" value={codigo} inputMode="numeric"
                      autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} placeholder="000000" autoFocus required
                      onChange={(ev) => { setCodigo(ev.target.value.replace(/\D/g, '').slice(0, 6)); if (error) setError('') }} />}
                  </Campo>
                  <Button type="submit" variant="ink" size="lg" block disabled={ocupado || !/^\d{6}$/.test(codigo)}>
                    {ocupado ? 'Verificando…' : 'Verificar y entrar'}
                  </Button>
                </form>
              )}
              <button type="button" className="reg-forgot" onClick={salir}>Cerrar sesión y usar otra cuenta</button>
            </Card>
          )}
        </section>
        <aside className="reg-dual__overlay">
          <div className="reg-dual__msg reg-dual__msg--entrar">
            <span className="reg-auth__eyebrow">Equipo Ágora</span>
            <p className="page-title" role="presentation">Un paso más</p>
            <p className="page-lead">Tu contraseña ya está bien. Confirma que eres tú con el código de tu app para entrar.</p>
          </div>
        </aside>
      </div>
    </Marco>
  )
}
