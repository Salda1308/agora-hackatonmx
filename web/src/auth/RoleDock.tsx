import { useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import { Dock } from '../components/ui/Dock'
import type { DockItem } from '../components/ui/Dock'
import { IconBookmark, IconBox, IconCheck, IconHeart, IconHome, IconList, IconPlus, IconSearch, IconUser } from '../components/ui/icons'
import { dockNavigation, roleLabels } from './roles'
import type { Role } from './roles'
import { tieneAccesoModeracion } from './moderacion'
import { SessionMenu } from './SessionMenu'
import { useSession } from './useSession'
import type { Route } from '../lib/router'

const icons: Record<string, ReactNode> = {
  home: <IconHome />, directory: <IconList />, jornadas: <IconHeart />, following: <IconBookmark />,
  solicitudes: <IconList />, publicar: <IconPlus />, organizacion: <IconHome />,
  pedidos: <IconBox />, catalogo: <IconList />, moderacion: <IconCheck />, cuenta: <IconUser />,
}

interface Resuelto { userId: string; role: Role; moderador: boolean }

/**
 * Rol y equipo de moderación de la sesión, sin parpadeo: mientras el estado se recarga
 * (eventos de Auth) o se consulta moderación, se conserva lo último resuelto del mismo usuario.
 */
function useDockSession(): Resuelto | null {
  const { status, user, role, demoEnabled } = useSession()
  const userId = user?.id
  const [moderadorDe, setModeradorDe] = useState<{ userId: string; acceso: boolean } | null>(null)
  const [ultimo, setUltimo] = useState<Resuelto | null>(null)
  useEffect(() => {
    let vigente = true
    // Igual que SessionControls: la sesión demo no tiene equipo de moderación.
    if (!userId || status !== 'ready' || demoEnabled) return
    void tieneAccesoModeracion().then((acceso) => { if (vigente) setModeradorDe({ userId, acceso }) })
    return () => { vigente = false }
  }, [userId, status, demoEnabled])
  const moderador = demoEnabled ? false : moderadorDe && moderadorDe.userId === userId ? moderadorDe.acceso : null
  const listo = userId && status === 'ready' && role && moderador !== null ? { userId, role, moderador } : null
  if (listo && (ultimo?.userId !== listo.userId || ultimo.role !== listo.role || ultimo.moderador !== listo.moderador)) setUltimo(listo)
  return listo ?? (ultimo && ultimo.userId === userId ? ultimo : null)
}

function claveActiva(route: Route, role: Role, moderador: boolean): string {
  if (route.name === 'cuenta') return 'cuenta'
  if (moderador) return route.name === 'moderacion' && route.vista !== 'resumen' ? route.vista : 'moderacion'
  if (role === 'fundacion' || role === 'tienda') {
    if (route.name === 'role' && route.role === role) return route.page
    if (route.name === 'fundacion') return 'solicitudes'
    return route.name === 'fundacion-publicar' ? 'publicar' : route.name
  }
  if (route.name === 'request') return 'directory'
  return ['jornada', 'folio'].includes(route.name) ? 'jornadas' : route.name
}

/** Única barra de navegación de la sesión: sus entradas dependen solo del rol y de moderación. */
export function RoleDock({ route }: { route: Route }) {
  const sesion = useDockSession()
  if (!sesion) return null
  const { role, moderador } = sesion
  const entries: DockItem[] = dockNavigation(role, moderador).map((entry) => ({
    key: entry.id, label: entry.label, href: `#${entry.path}`, icon: icons[entry.id],
  }))
  // Solo Publicar crea una acción; el resto son destinos normales, como en D3.
  const action = !moderador && role === 'fundacion' ? entries.find((entry) => entry.key === 'publicar') : undefined
  const items = entries.filter((entry) => entry !== action)
  // D10: en escritorio, búsqueda y CTA solo para quien dona.
  const dona = !moderador && (role === 'donante' || role === 'comprador')
  const actions = dona ? <>
    <a className="ui-icon-button" href="#/solicitudes" aria-label="Buscar causas"><IconSearch /></a>
    <a className="ui-dock__cta" href="#/solicitudes">Donar <span className="ui-dock__cta-arrow" aria-hidden="true">→</span></a>
  </> : undefined
  return <Dock activeKey={claveActiva(route, role, moderador)} start={items.slice(0, action ? 1 : 2)} end={items.slice(action ? 1 : 2)}
    action={action} actions={actions} session={<SessionMenu role={role} moderador={moderador} />}
    label={`Navegación de ${moderador ? 'moderación' : roleLabels[role].toLowerCase()}`} />
}
