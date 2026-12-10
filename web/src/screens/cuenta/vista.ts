import type { Role } from '../../auth/roles.ts'

/* Decisión pura de qué muestra `#/cuenta` (D8). Sin React para probarla con node:test. */

export type VistaCuenta =
  | 'cargando'
  | 'error'
  /** Sin sesión: invitación a entrar o crear cuenta y acceso demo. */
  | 'invitado'
  /** Con sesión y sin perfil de rol: comprador demo o alta pendiente o rechazada (T23). */
  | 'sin-perfil'
  | 'fundacion'
  | 'tienda'

export interface EntradaVista {
  status: 'loading' | 'ready' | 'error'
  hasUser: boolean
  role: Role | null
  organizationId: string | null
}

export function vistaCuenta({ status, hasUser, role, organizationId }: EntradaVista): VistaCuenta {
  if (status === 'loading') return 'cargando'
  if (status === 'error') return 'error'
  if (!hasUser) return 'invitado'
  // Fundación y tienda sin organización no son válidas (parseProfile ya lo impide): se tratan sin perfil.
  if ((role === 'fundacion' || role === 'tienda') && organizationId) return role
  return 'sin-perfil'
}
