import { useState } from 'react'
import { useSession } from '../../auth/useSession'
import { Button } from '../../components/ui/Button'
import { supabase } from '../../lib/supabase'

/** La segunda confirmación la valida también la función de base. */
export function BajaCuenta() {
  const { signOut, user } = useSession()
  const [abierta, setAbierta] = useState(false)
  const [confirmacion, setConfirmacion] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (!user || user.email?.endsWith('@demo.agora.test')) return null

  async function confirmar() {
    if (!supabase || enviando || confirmacion !== 'ELIMINAR') return
    setEnviando(true)
    setError(null)
    try {
      const { error: bajaError } = await supabase.rpc('dar_de_baja_mi_cuenta', {
        p_confirmacion: confirmacion,
      })
      if (bajaError) throw bajaError
      await signOut()
      window.location.hash = '#/cuenta'
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No pudimos cerrar la cuenta. Inténtalo de nuevo.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <section className="cta-section" aria-label="Baja de cuenta">
      <h2 className="section-title">Baja de cuenta</h2>
      <p className="cta-muted">La baja inhabilita tu acceso y oculta tu nombre público y comentarios. Quita tu foto de perfil antes de continuar; si ya diste de baja la cuenta, pide su retirada por el canal ARCO. Conservamos pagos, pedidos y registros necesarios para auditoría. Si tu organización tiene operaciones abiertas, te pediremos terminarlas o contactar al equipo. No puedes deshacer la baja desde esta pantalla.</p>
      {!abierta ? <Button variant="outline" onClick={() => setAbierta(true)}>Eliminar mi cuenta</Button> : (
        <div className="cta-level">
          <p>Para confirmar, escribe <strong>ELIMINAR</strong>. Este es el segundo paso.</p>
          <label htmlFor="baja-confirmacion">Confirmación</label>
          <input id="baja-confirmacion" autoComplete="off" value={confirmacion}
            onChange={(event) => setConfirmacion(event.target.value)} disabled={enviando} />
          {error ? <p className="cta-error" role="alert">{error}</p> : null}
          <div className="wrap-row">
            <Button variant="ink" disabled={confirmacion !== 'ELIMINAR' || enviando}
              onClick={() => void confirmar()}>{enviando ? 'Procesando…' : 'Confirmar baja'}</Button>
            <Button variant="ghost" disabled={enviando} onClick={() => { setAbierta(false); setConfirmacion(''); setError(null) }}>Cancelar</Button>
          </div>
        </div>
      )}
    </section>
  )
}
