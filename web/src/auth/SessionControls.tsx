import { useEffect, useRef, useState } from 'react'
import { Coco } from '../components/ui/Coco'
import { Button } from '../components/ui/Button'
import { SampleBadge } from '../components/ui/Chip'
import { demoAccounts } from './demo'
import { rutaModeracion, tieneAccesoModeracion } from './moderacion'
import { registroPaths } from './registro-routes'
import { roleLabels, roleNavigation } from './roles'
import type { Role } from './roles'
import { useSession } from './useSession'
import { paths } from '../lib/router'
import './session.css'

export function SessionControls() {
  const { user, role, loading, status, error, demoEnabled, authEnabled, signInDemo, signOut, retry } = useSession()
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [moderadorId, setModeradorId] = useState<string | null>(null)
  const details = useRef<HTMLDetailsElement>(null)
  const summary = useRef<HTMLElement>(null)
  const [abierto, setAbierto] = useState(false)
  const userId = user?.id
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
  useEffect(() => {
    let vigente = true
    if (!userId || status !== 'ready' || demoEnabled) return
    void tieneAccesoModeracion().then((acceso) => {
      if (vigente) setModeradorId(acceso ? userId : null)
    })
    return () => { vigente = false }
  }, [userId, status, demoEnabled])
  if (!demoEnabled && !authEnabled && !user && status !== 'error') return null

  if (!demoEnabled && !user && status === 'ready') return <nav className="public-nav" aria-label="Navegación principal">
    <a className="public-nav__brand" href={paths.home} aria-label="Ágora, inicio"><Coco size={36} variant="portrait" />ágora<span>.</span></a>
    <div className="public-nav__links"><a href={paths.home}>Inicio</a><a className="public-nav__login" href={registroPaths.entrar}>Iniciar sesión</a></div>
  </nav>

  function cerrar() {
    if (details.current) details.current.open = false
  }

  async function changeAccount(nextRole?: Role) {
    setBusy(true)
    setActionError(null)
    try {
      if (nextRole) await signInDemo(nextRole)
      else await signOut()
      window.location.hash = nextRole ? `#${roleNavigation[nextRole][0].path}` : '#/'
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
          <span className="session-controls__label">{demoEnabled ? 'Acceso de demostración' : user ? 'Tu sesión' : 'Tu cuenta'}</span>
          <strong className="session-controls__value">{loading ? 'Cargando…' : user && moderadorId === userId && !demoEnabled ? 'Equipo Ágora' : user && role ? roleLabels[role] : demoEnabled ? 'Visitante' : 'Entrar'}</strong>
        </summary>
        <div className="session-controls__panel" aria-busy={busy || loading}>
          {demoEnabled ? <>
            <Coco size={72} pose="saludando" animation="greet" />
            <SampleBadge />
            <p className="session-muted">Elige un rol para probar Ágora con una cuenta de ejemplo.</p>
            <div className="session-controls__roles" role="group" aria-label="Entrar con un rol demo">
              {demoAccounts.map((account) => (
                <Button key={account.role} variant={user?.email === account.email ? 'ink' : 'outline'}
                  aria-pressed={user?.email === account.email} disabled={loading || busy}
                  onClick={() => { void changeAccount(account.role) }}>{account.label}</Button>
              ))}
            </div>
          </> : null}
          {authEnabled && !user ? (
            <div className="session-controls__account" role="group" aria-label="Tu cuenta">
              <p className="session-muted">¿Fundación o tienda? Entra con tu cuenta o solicita tu alta.</p>
              <div className="session-controls__roles">
                <Button variant="outline" href={registroPaths.entrar} onClick={cerrar}>Entrar</Button>
                <Button variant="outline" href={registroPaths.crearCuenta} onClick={cerrar}>Crear cuenta</Button>
              </div>
            </div>
          ) : null}
          {user && status === 'ready' ? <Button variant="outline" href="#/cuenta" onClick={cerrar}>Mi cuenta</Button> : null}
          {user && moderadorId === userId && !demoEnabled ? <Button variant="outline" href={rutaModeracion} onClick={cerrar}>Moderación</Button> : null}
          {user ? <Button variant="ghost" disabled={busy || loading}
            onClick={() => { void changeAccount() }}>Cerrar sesión</Button> : null}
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
