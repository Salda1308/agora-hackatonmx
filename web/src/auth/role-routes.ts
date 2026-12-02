import { roleNavigation } from './roles.ts'
import type { OrganizationRole } from './roles.ts'

export type RoleRoute = { name: 'role'; role: OrganizationRole; page: string }

export function parseRolePath(path: string): RoleRoute | null {
  for (const role of ['fundacion', 'tienda'] as const) {
    const destination = roleNavigation[role].find((entry) => entry.path === path)
    if (destination) return { name: 'role', role, page: destination.id }
  }
  return null
}
