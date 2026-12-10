import { useEffect, useSyncExternalStore } from 'react'
import { parseRolePath } from '../auth/role-routes.ts'
import type { RoleRoute } from '../auth/role-routes.ts'
import { parseRegistroPath } from '../auth/registro-routes.ts'
import type { RegistroRoute } from '../auth/registro-routes.ts'

/*
 * Ruteo mínimo por hash para las pantallas ancla de D1, sin dependencias.
 * Si una tarea posterior adopta un router completo, estas rutas se migran tal cual.
 */

export type Route =
  | RoleRoute
  | RegistroRoute
  | { name: 'organization'; slug: string }
  | { name: 'home' }
  | { name: 'directory' }
  | { name: 'request'; id: string }
  | { name: 'system' }
  | { name: 'como-funciona' }
  | { name: 'following' }
  | { name: 'panel' }
  | { name: 'cuenta' }
  | { name: 'fundacion' }
  | { name: 'fundacion-publicar' }
  | { name: 'fundacion-donacion' }
  | { name: 'fundacion-voluntariado' }
  | { name: 'fundacion-novedad' }
  | { name: 'jornadas' }
  | { name: 'jornada'; id: string }
  | { name: 'folio'; id: string }
  | { name: 'moderacion'; vista: 'resumen' | 'altas' | 'bloqueos' }
  | { name: 'not-found' }

export const paths = {
  organization: (slug: string) => `#/organizaciones/${encodeURIComponent(slug)}`,
  home: '#/',
  directory: '#/solicitudes',
  request: (id: string) => `#/solicitudes/${encodeURIComponent(id)}`,
  system: '#/sistema',
  comoFunciona: '#/como-funciona',
  following: '#/siguiendo',
  panel: '#/panel',
  cuenta: '#/cuenta',
  fundacion: '#/fundacion',
  fundacionPublicar: '#/fundacion/publicar',
  fundacionDonacion: '#/fundacion/publicar/donacion',
  fundacionVoluntariado: '#/fundacion/publicar/voluntariado',
  fundacionNovedad: '#/fundacion/publicar/novedad',
  tiendas: '#/tiendas',
  tienda: (slug: string) => `#/tiendas/${encodeURIComponent(slug)}`,
  jornadas: '#/jornadas',
  jornada: (id: string) => `#/jornadas/${encodeURIComponent(id)}`,
  folio: (id: string) => `#/jornadas/folio/${encodeURIComponent(id)}`,
  fundacionJornadas: '#/fundacion/jornadas',
  moderacion: '#/moderacion',
  moderacionAltas: '#/moderacion/altas',
  moderacionBloqueos: '#/moderacion/bloqueos',
}

export function parseHash(hash: string): Route {
  const path = hash.replace(/^#/, '') || '/'
  if (path === '/') return { name: 'home' }
  if (path === '/solicitudes') return { name: 'directory' }
  if (path === '/sistema') return { name: 'system' }
  if (path === '/como-funciona') return { name: 'como-funciona' }
  if (path === '/siguiendo') return { name: 'following' }
  if (path === '/panel') return { name: 'panel' }
  if (path === '/cuenta') return { name: 'cuenta' }
  if (path === '/fundacion') return { name: 'fundacion' }
  if (path === '/fundacion/publicar') return { name: 'fundacion-publicar' }
  if (path === '/fundacion/publicar/donacion') return { name: 'fundacion-donacion' }
  if (path === '/fundacion/publicar/voluntariado') return { name: 'fundacion-voluntariado' }
  if (path === '/fundacion/publicar/novedad') return { name: 'fundacion-novedad' }
  if (path === '/moderacion') return { name: 'moderacion', vista: 'resumen' }
  if (path === '/moderacion/altas') return { name: 'moderacion', vista: 'altas' }
  if (path === '/moderacion/bloqueos') return { name: 'moderacion', vista: 'bloqueos' }
  const organization = /^\/organizaciones\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(path)
  if (organization) return { name: 'organization', slug: organization[1] }
  if (path === '/jornadas') return { name: 'jornadas' }
  const folio = /^\/jornadas\/folio\/([^/]+)$/.exec(path)
  if (folio) return { name: 'folio', id: decodeURIComponent(folio[1]) }
  const jornada = /^\/jornadas\/([^/]+)$/.exec(path)
  if (jornada) return { name: 'jornada', id: decodeURIComponent(jornada[1]) }
  const registroRoute = parseRegistroPath(path)
  if (registroRoute) return registroRoute
  const roleRoute = parseRolePath(path)
  if (roleRoute) return roleRoute
  const match = /^\/solicitudes\/([^/]+)$/.exec(path)
  if (match) return { name: 'request', id: decodeURIComponent(match[1]) }
  return { name: 'not-found' }
}

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, () => window.location.hash)
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [hash])
  return parseHash(hash)
}
