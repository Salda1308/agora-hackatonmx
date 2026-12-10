import { useEffect, useId, useRef, useState } from 'react'
import { Button } from '../components/ui/Button'
import { demoAccounts } from './demo'
import { roleLabels, roleNavigation } from './roles'
import type { Role } from './roles'
import { useSession } from './useSession'
import './session.css'

interface DemoRolesProps {
  className: string
  activeEmail?: string
  disabled: boolean
  onSelect: (role: Role) => void
}

/** Selector de roles demo: lo comparten el acceso sin usuario y el menú de la barra. */
export function DemoRoles({ className, activeEmail, disabled, onSelect }: DemoRolesProps) {
  return (
    <div className={className} role="group" aria-label="Entrar con un rol demo">
      {demoAccounts.map((account) => (
        <Button key={account.role} variant={activeEmail === account.email ? 'ink' : 'outline'}
          aria-pressed={activeEmail === account.email} disabled={disabled}
          onClick={() => { onSelect(account.role) }}>{account.label}</Button>
      ))}
    </div>
  )
}

function IconSession() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="9" />
      <circle cx="12" cy="10" r="3" />
      <path d="M6.5 18.2c1.2-2.3 3-3.2 5.5-3.2s4.3.9 5.5 3.2" />
    </svg>
  )
}

interface SessionMenuProps {
  role: Role
  /** Equipo de moderación: se muestra "Equipo Ágora" en lugar del rol de perfil. */
  moderador: boolean
}

/**
 * Menú de sesión de la barra de navegación (Tu sesión). Disparador de contraste y panel con
 * Mi cuenta, Cerrar sesión y, en demostración, el selector de rol. Escritorio: panel hacia abajo;
 * móvil (barra inferior): panel hacia arriba. Escape y tocar fuera cierran; Escape devuelve el foco.
 */
export function SessionMenu({ role, moderador }: SessionMenuProps) {
  const { user, loading, demoEnabled, signInDemo, signOut } = useSession()
  const [abierto, setAbierto] = useState(false)
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const raiz = useRef<HTMLDivElement>(null)
  const disparador = useRef<HTMLButtonElement>(null)
  const panelId = useId()
  const titulo = moderador ? 'Equipo Ágora' : roleLabels[role]

  useEffect(() => {
    if (!abierto) return
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setAbierto(false)
      disparador.current?.focus()
    }
    const alTocar = (e: PointerEvent) => {
      if (raiz.current && e.target instanceof Node && !raiz.current.contains(e.target)) setAbierto(false)
    }
    document.addEventListener('keydown', alTeclear)
    document.addEventListener('pointerdown', alTocar)
    return () => {
      document.removeEventListener('keydown', alTeclear)
      document.removeEventListener('pointerdown', alTocar)
    }
  }, [abierto])

  function cerrar() { setAbierto(false) }

  async function cambiar(nextRole?: Role) {
    setBusy(true)
    setActionError(null)
    try {
      if (nextRole) await signInDemo(nextRole)
      else await signOut()
      window.location.hash = nextRole ? `#${roleNavigation[nextRole][0].path}` : '#/'
      setAbierto(false)
      disparador.current?.focus()
    } catch (cause) {
      setActionError(cause instanceof Error ? cause.message : 'No se pudo cambiar la sesión.')
    } finally { setBusy(false) }
  }

  return (
    <div className="session-menu" ref={raiz}
      onBlur={(e) => { if (abierto && e.relatedTarget instanceof Node && !e.currentTarget.contains(e.relatedTarget)) setAbierto(false) }}>
      <button ref={disparador} type="button" className="session-menu__trigger" aria-expanded={abierto}
        aria-controls={abierto ? panelId : undefined} onClick={() => { setAbierto((actual) => !actual) }}>
        <IconSession />
        <span className="session-menu__trigger-label">Tu sesión</span>
        <span className="session-menu__chevron" aria-hidden="true" />
      </button>
      {abierto ? (
        <div id={panelId} className="session-menu__panel" role="group" aria-label="Tu sesión" aria-busy={busy || loading}>
          <p className="session-menu__heading">
            <span className="session-menu__eyebrow">Tu sesión</span>
            <strong className="session-menu__role">{loading ? 'Cargando…' : titulo}</strong>
          </p>
          <Button variant="outline" href="#/cuenta" onClick={cerrar}>Mi cuenta</Button>
          {demoEnabled ? <>
            <p className="session-muted">Cambia de rol para probar Ágora con una cuenta de ejemplo.</p>
            <DemoRoles className="session-menu__roles" activeEmail={user?.email} disabled={loading || busy}
              onSelect={(next) => { void cambiar(next) }} />
          </> : null}
          <Button variant="ghost" disabled={busy || loading} onClick={() => { void cambiar() }}>Cerrar sesión</Button>
          {actionError ? <p className="session-menu__error" role="alert">{actionError}</p> : null}
        </div>
      ) : null}
    </div>
  )
}
