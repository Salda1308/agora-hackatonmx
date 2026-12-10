import { useEffect, useRef, useState } from 'react'
import { Coco } from '../components/ui/Coco'
import { Button } from '../components/ui/Button'
import { DemoRoles } from './SessionMenu'
import { SampleBadge } from '../components/ui/Chip'
import { registroPaths } from './registro-routes'
import { roleNavigation } from './roles'
import type { Role } from './roles'
import { useSession } from './useSession'
import { paths } from '../lib/router'
import './session.css'

export function SessionControls() {
  const { user, loading, status, error, demoEnabled, authEnabled, signInDemo, retry } = useSession()
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const details = useRef<HTMLDetailsElement>(null)
  const summary = useRef<HTMLElement>(null)
  const [abierto, setAbierto] = useState(false)
  // Escape o tocar fuera cierran el panel (flotante en escritorio) y devuelven el foco al resumen.
  useEffect(() => {
    if (!abierto) return
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (details.current) details.current.open = false
      summary.current?.focus()
    }
    const alTocar = (e: PointerEvent) => {
      if (details.current && e.target instanceof Node && !details.current.contains(e.target)) details.current.open = false
    }
    document.addEventListener('keydown', alTeclear)
    document.addEventListener('pointerdown', alTocar)
    return () => {
      document.removeEventListener('keydown', alTeclear)
      document.removeEventListener('pointerdown', alTocar)
    }
  }, [abierto])
  // Con sesión, el control vive en la barra de navegación (SessionMenu). Aquí solo queda el error de sesión.
  if (user) return error || status === 'error' ? <aside className="session-controls" aria-label="Sesión">
    <div className="session-controls__error" role="alert">
      <p>{error}</p>
      {status === 'error' ? <Button variant="outline" disabled={loading}
        onClick={() => { void retry() }}>Reintentar sesión</Button> : null}
    </div>
  </aside> : null

  if (!demoEnabled && !authEnabled && status !== 'error') return null

  if (!demoEnabled && status === 'ready') return <nav className="public-nav" aria-label="Navegación principal">
    <a className="public-nav__brand" href={paths.home} aria-label="Ágora, inicio"><Coco size={36} variant="portrait" />ágora<span>.</span></a>
    <div className="public-nav__links"><a href={paths.home}>Inicio</a><a href={paths.comoFunciona}>Cómo funciona</a><a className="public-nav__login" href={registroPaths.entrar}>Iniciar sesión</a></div>
  </nav>

  function cerrar() {
    if (details.current) details.current.open = false
  }

  async function entrarComo(nextRole: Role) {
    setBusy(true)
    setActionError(null)
    try {
      await signInDemo(nextRole)
      window.location.hash = `#${roleNavigation[nextRole][0].path}`
      if (details.current) details.current.open = false
      summary.current?.focus()
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'No se pudo cambiar la sesión.')
    } finally { setBusy(false) }
  }

  return (
    <aside className="session-controls" aria-label="Sesión">
      <details ref={details} onToggle={(e) => setAbierto(e.currentTarget.open)}>
        <summary ref={summary} className="session-controls__summary">
          <span className="session-controls__label">{demoEnabled ? 'Acceso de demostración' : 'Tu cuenta'}</span>
          <strong className="session-controls__value">{loading ? 'Cargando…' : demoEnabled ? 'Visitante' : 'Entrar'}</strong>
        </summary>
        <div className="session-controls__panel" aria-busy={busy || loading}>
          {demoEnabled ? <>
            <Coco size={72} pose="saludando" animation="greet" />
            <SampleBadge />
            <p className="session-muted">Elige un rol para probar Ágora con una cuenta de ejemplo.</p>
            <DemoRoles className="session-controls__roles" disabled={loading || busy}
              onSelect={(next) => { void entrarComo(next) }} />
          </> : null}
          {authEnabled ? (
            <div className="session-controls__account" role="group" aria-label="Tu cuenta">
              <p className="session-muted">¿Fundación o tienda? Entra con tu cuenta o solicita tu alta.</p>
              <div className="session-controls__roles">
                <Button variant="outline" href={registroPaths.entrar} onClick={cerrar}>Entrar</Button>
                <Button variant="outline" href={registroPaths.crearCuenta} onClick={cerrar}>Crear cuenta</Button>
              </div>
            </div>
          ) : null}
        </div>
      </details>
      {error || actionError ? <div className="session-controls__error" role="alert">
        <p>{actionError ?? error}</p>
        {status === 'error' ? <Button variant="outline" disabled={busy || loading}
          onClick={() => { setActionError(null); void retry() }}>Reintentar sesión</Button> : null}
      </div> : null}
    </aside>
  )
}
