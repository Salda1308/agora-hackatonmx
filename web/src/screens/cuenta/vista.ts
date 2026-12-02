import type { Role } from '../../auth/roles.ts'

/* Decisión pura de qué muestra `#/cuenta` (D8). Sin React para probarla con node:test. */

export type VistaCuenta =
  | 'cargando'
  | 'error'
  /** Sin sesión: comprobantes del dispositivo, invitación a crear cuenta y acceso demo. */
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

export interface Atajo {
  etiqueta: string
  href: string
}

/** Atajos de cada rol; solo destinos que ya existen. */
export function atajosCuenta(vista: VistaCuenta): Atajo[] {
  switch (vista) {
    case 'fundacion':
      return [
        { etiqueta: 'Mis solicitudes', href: '#/fundacion' },
        { etiqueta: 'Nueva solicitud', href: '#/fundacion/publicar' },
        { etiqueta: 'Jornadas', href: '#/fundacion/jornadas' },
        { etiqueta: 'Mi página', href: '#/fundacion/organizacion' },
      ]
    case 'tienda':
      return [
        { etiqueta: 'Pedidos', href: '#/tienda' },
        { etiqueta: 'Catálogo', href: '#/tienda/catalogo' },
        { etiqueta: 'Mi tienda', href: '#/tienda/organizacion' },
      ]
    case 'invitado':
    case 'sin-perfil':
      return [
        // Los comprobantes ya tienen su tarjeta en la cuenta: aquí, a dónde ayudar.
        { etiqueta: 'Solicitudes', href: '#/solicitudes' },
        { etiqueta: 'Voluntariado', href: '#/jornadas' },
      ]
    default:
      return []
  }
}

