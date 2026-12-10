import type { ReactNode } from 'react'
import { Dock } from '../components/ui/Dock'
import type { DockItem } from '../components/ui/Dock'
import { IconBookmark, IconBox, IconCheck, IconHeart, IconHome, IconList, IconPlus, IconUser } from '../components/ui/icons'
import { inicioDe } from './acceso-por-rol'
import { dockNavigation, roleLabels } from './roles'
import type { Role } from './roles'
import { SessionMenu } from './SessionMenu'
import type { Resuelto } from './useDockSession'
import type { Route } from '../lib/router'

const icons: Record<string, ReactNode> = {
  home: <IconHome />, directory: <IconList />, jornadas: <IconHeart />, following: <IconBookmark />,
  panel: <IconHome />, tiendas: <IconBox />, publicar: <IconPlus />,
  pedidos: <IconBox />, catalogo: <IconList />, moderacion: <IconCheck />, cuenta: <IconUser />,
}

function claveActiva(route: Route, role: Role, moderador: boolean): string {
  if (route.name === 'cuenta') return 'cuenta'
  if (moderador) return route.name === 'moderacion' && route.vista !== 'resumen' ? route.vista : 'moderacion'
  if (role === 'fundacion' || role === 'tienda') {
    if (route.name === 'role' && route.role === role) return route.page
    if (route.name === 'fundacion') return 'panel'
    return ['fundacion-publicar', 'fundacion-donacion', 'fundacion-voluntariado', 'fundacion-novedad'].includes(route.name) ? 'publicar' : route.name
  }
  if (route.name === 'request') return 'directory'
  return ['jornada', 'folio'].includes(route.name) ? 'jornadas' : route.name
}

/** Única barra de navegación de la sesión: sus entradas dependen solo del rol y de moderación. */
export function RoleDock({ route, sesion }: { route: Route; sesion: Resuelto | null }) {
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
    <a className="ui-dock__cta" href="#/solicitudes">Donar <span className="ui-dock__cta-arrow" aria-hidden="true">→</span></a>
  </> : undefined
  return <Dock activeKey={claveActiva(route, role, moderador)} start={items.slice(0, action ? 1 : 2)} end={items.slice(action ? 1 : 2)}
    action={action} actions={actions} session={<SessionMenu role={role} moderador={moderador} />}
    homeHref={`#${inicioDe(role, moderador)}`} label={`Navegación de ${moderador ? 'moderación' : roleLabels[role].toLowerCase()}`} />
}
