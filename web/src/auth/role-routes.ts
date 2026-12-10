import { roleNavigation } from './roles.ts'
import type { OrganizationRole } from './roles.ts'

/** `slug` solo existe en #/tiendas/<slug>, el menú de una tienda para la fundación. */
export type RoleRoute = { name: 'role'; role: OrganizationRole; page: string; slug?: string }

export function parseRolePath(path: string): RoleRoute | null {
  const tienda = /^\/tiendas\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(path)
  if (tienda) return { name: 'role', role: 'fundacion', page: 'tiendas', slug: tienda[1] }
  for (const role of ['fundacion', 'tienda'] as const) {
    const destination = roleNavigation[role].find((entry) => entry.path === path)
    if (destination) return { name: 'role', role, page: destination.id }
  }
  return null
}
