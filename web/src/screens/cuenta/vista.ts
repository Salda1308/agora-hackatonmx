import type { Role } from '../../auth/roles.ts'
import type { MiCobro } from '../tienda/api.ts'

/* Decisión pura de qué muestra `#/cuenta` (D8). Sin React para probarla con node:test. */

export type VistaCuenta =
  | 'cargando'
  | 'error'
  /** Sin sesión: invitación a entrar o crear cuenta y acceso demo. */
  | 'invitado'
  /** Con sesión y sin perfil de rol: elección de rol pendiente o alta pendiente/rechazada. */
  | 'sin-perfil'
  /** Cuenta confirmada como donante: no puede cambiar a fundación o tienda. */
  | 'donante'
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
  if (role === 'donante') return 'donante'
  // Fundación y tienda sin organización no son válidas (parseProfile ya lo impide): se tratan sin perfil.
  if ((role === 'fundacion' || role === 'tienda') && organizationId) return role
  return 'sin-perfil'
}

/** Solo texto público del cobro. `null` carga; `undefined` indica una consulta fallida. */
export function vistaCobro(cobro: MiCobro | null | undefined) {
  if (cobro === null) return { titulo: 'Cuenta de cobro', texto: 'Consultando tu cuenta de cobro…', advertencia: false }
  if (cobro?.estado === 'registrada') {
    const terminacion = cobro.clabe_ultimos4?.length === 4 && /^\d{4}$/.test(cobro.clabe_ultimos4) ? ` · terminación ${cobro.clabe_ultimos4}` : ''
    return {
      titulo: `Cuenta de cobro registrada${terminacion}`,
      texto: 'Registrada significa que hay una cuenta guardada, no que los pagos ya estén garantizados.',
      advertencia: false,
    }
  }
  if (cobro?.estado === 'sin_cuenta') return {
    titulo: 'Sin cuenta de cobro: aún no puedes recibir pagos',
    texto: 'Tu cuenta de cobro la registra el equipo contigo en una sesión. No envíes tu clave de pey por chat ni por esta pantalla.',
    advertencia: true,
  }
  if (cobro?.estado === 'inhabilitada') return {
    titulo: 'Cuenta de cobro inhabilitada',
    texto: 'Tu tienda no puede recibir pagos mientras la cuenta de cobro esté inhabilitada.',
    advertencia: true,
  }
  return { titulo: 'Cuenta de cobro', texto: 'No pudimos consultar el estado de tu cuenta de cobro en este momento.', advertencia: false }
}
