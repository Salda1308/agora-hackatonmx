import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { useSession } from '../../auth/useSession'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Chip } from '../../components/ui/Chip'
import { CocoLoading } from '../../components/ui/CocoLoading'
import { EmptyState } from '../../components/ui/EmptyState'
import { describe } from '../../components/ui/describe'
import { paths } from '../../lib/router'
import { supabase } from '../../lib/supabase'
import './moderacion.css'

/**
 * Puerta MFA del equipo de moderación. Verifica membresía vía RPC y exige nivel
 * aal2 con TOTP antes de montar el panel.
 */
export function MfaModeracion({ children }: { children: ReactNode }) {
  const { session } = useSession()
  const [estado, setEstado] = useState<'cargando' | 'sin-acceso' | 'mfa' | 'listo'>('cargando')
  const [factor, setFactor] = useState<string | null>(null)
  const [qr, setQr] = useState<string | null>(null)
  const [codigo, setCodigo] = useState('')
  const [error, setError] = useState('')
  const [ocupado, setOcupado] = useState(false)

  useEffect(() => {
    let vigente = true
    async function leer() {
      if (!supabase) {
        if (vigente) setEstado('sin-acceso')
        return
      }
      const { data: miembro, error: falloAcceso } = await supabase.rpc('moderacion_acceso')
      if (falloAcceso || !miembro) {
        if (vigente) setEstado('sin-acceso')
        return
      }
      const { data: aal, error: fallo } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel()
      const { data: factores, error: falloFactores } = await supabase.auth.mfa.listFactors()
      if (!vigente) return
      if (fallo || falloFactores) {
        setEstado('sin-acceso')
        return
      }
      setFactor(factores.totp[0]?.id ?? null)
      setEstado(aal.currentLevel === 'aal2' ? 'listo' : 'mfa')
    }
    void leer().catch(() => {
      if (vigente) setEstado('sin-acceso')
    })
    return () => {
      vigente = false
    }
  }, [session?.access_token])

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
      const { data, error: falloEnroll } = await supabase.auth.mfa.enroll({
        factorType: 'totp',
        friendlyName: 'Ágora moderación',
      })
      if (falloEnroll) throw falloEnroll
      setFactor(data.id)
      setQr(data.totp.qr_code)
    } catch {
      setError('No se pudo preparar el segundo factor. Reintenta.')
    } finally {
      setOcupado(false)
    }
  }

  const verificar = async () => {
    if (!supabase || !factor || ocupado) return
    if (!/^\d{6}$/.test(codigo)) {
      setError('Escribe los 6 dígitos de tu app autenticadora.')
      return
    }
    setOcupado(true)
    setError('')
    try {
      const { error: falloVerify } = await supabase.auth.mfa.challengeAndVerify({
        factorId: factor,
        code: codigo.trim(),
      })
      if (falloVerify) throw falloVerify
      setCodigo('')
      setQr(null)
      setEstado('listo')
    } catch {
      setError('Código no válido o vencido. Usa el código actual de tu app.')
    } finally {
      setOcupado(false)
    }
  }

  if (estado === 'listo') return children

  if (estado === 'cargando') {
    return (
      <div className="mod-gate">
        <CocoLoading title="Comprobando acceso del equipo…" size={88} />
      </div>
    )
  }

  if (estado === 'sin-acceso') {
    return (
      <div className="mod-gate">
        <EmptyState
          title="Sin acceso a moderación"
          description="Esta cuenta no tiene acceso al equipo de moderación."
          action={
            <div className="wrap-row">
              <Button variant="ink" href={paths.cuenta}>Volver a mi cuenta</Button>
              <Button variant="ghost" href={paths.home}>Ir al inicio</Button>
            </div>
          }
        />
      </div>
    )
  }

  const totpAria = describe('mod-totp', 'ayuda', error || null)

  return (
    <section className="mod-gate" aria-labelledby="mod-mfa-titulo">
      <div className="mod-stack">
        <div className="mod-badges">
          <Chip tone="ink">Equipo de Ágora</Chip>
          <Chip tone="surface">Segundo factor</Chip>
        </div>
        <div>
          <h1 id="mod-mfa-titulo" className="page-title">Verificación de moderación</h1>
          <p className="page-lead">Necesitas el segundo factor de tu app autenticadora para acceder.</p>
        </div>
      </div>

      <Card className="mod-stack" padding="lg">
        {!factor ? (
          <div className="mod-form">
            <p className="mod-mfa-copy">
              Vincula una app autenticadora para generar códigos temporales de 6 dígitos al entrar al panel.
            </p>
            <Button size="lg" block disabled={ocupado} onClick={() => void preparar()}>
              {ocupado ? 'Preparando código…' : 'Configurar app autenticadora'}
            </Button>
            {error ? <p className="mod-error" role="alert">{error}</p> : null}
          </div>
        ) : null}

        {qr ? (
          <div className="mod-qr-wrap">
            <p className="mod-mfa-copy">Escanea el código con tu app autenticadora. No lo compartas.</p>
            <div className="mod-qr">
              <img src={qr} alt="Código de configuración TOTP" width={200} height={200} />
            </div>
          </div>
        ) : null}

        {factor ? (
          <form
            className="mod-form"
            noValidate
            onSubmit={(e) => {
              e.preventDefault()
              void verificar()
            }}
          >
            <div className="mod-field">
              <label htmlFor="mod-totp">Código de 6 dígitos</label>
              <input
                {...totpAria}
                value={codigo}
                onChange={(e) => {
                  setCodigo(e.target.value.replace(/\D/g, '').slice(0, 6))
                  if (error) setError('')
                }}
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                placeholder="000000"
                required
                autoFocus
                className="mod-totp-input"
              />
              <p id="mod-totp-ayuda" className="mod-field__hint">
                Ingresa el código actual que muestra tu app autenticadora.
              </p>
              {error ? <p id="mod-totp-error" className="mod-field__error" role="alert">{error}</p> : null}
            </div>
            <Button type="submit" size="lg" block disabled={ocupado || !/^\d{6}$/.test(codigo)}>
              {ocupado ? 'Verificando…' : 'Verificar'}
            </Button>
          </form>
        ) : null}
      </Card>

      <div className="mod-links">
        <a href={paths.cuenta}>Volver a mi cuenta</a>
        <a href={paths.home}>Ir al inicio</a>
      </div>
    </section>
  )
}
