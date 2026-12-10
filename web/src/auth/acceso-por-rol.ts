import { dockNavigation } from './roles.ts'
import type { Role } from './roles.ts'

/** Lo mínimo que se necesita de una ruta: así el módulo no depende del tipo completo del router. */
export interface RutaBasica { name: string; role?: string }

// Pantallas propias de cada tipo de cuenta. Todo lo que no está aquí (cuenta, páginas públicas
// de organizaciones, entrar, recuperar, 404) lo puede abrir cualquier sesión.
const soloDonante = ['home', 'directory', 'request', 'following', 'panel', 'jornadas', 'jornada', 'folio']
// "Tiendas" (#/tiendas), el menú de una tienda (#/tiendas/<slug>) y las pantallas de jornadas y Mi página
// de la fundación son rutas de rol (name 'role'), así que se resuelven por `route.role` más abajo.
// #/fundacion/publicar/novedad es la publicación libre (texto, fotos o video) en pasos.
// #/fundacion/publicar/donacion solo redirige al directorio de tiendas, que es el paso 1 de la solicitud.
const soloFundacion = ['fundacion', 'fundacion-publicar', 'fundacion-donacion', 'fundacion-voluntariado', 'fundacion-novedad']
const soloModeracion = ['moderacion']

export type Tipo = 'donante' | 'fundacion' | 'tienda' | 'moderacion'

export function tipoDeCuenta(role: Role, moderador: boolean): Tipo {
  if (moderador) return 'moderacion'
  return role === 'fundacion' || role === 'tienda' ? role : 'donante'
}

/** Cada cuenta solo abre las pantallas de su rol; el equipo de moderación solo las suyas. */
export function rutaPermitida(route: RutaBasica, role: Role, moderador: boolean): boolean {
  const tipo = tipoDeCuenta(role, moderador)
  if (soloDonante.includes(route.name)) return tipo === 'donante'
  if (soloFundacion.includes(route.name)) return tipo === 'fundacion'
  if (soloModeracion.includes(route.name)) return tipo === 'moderacion'
  if (route.name === 'role') return route.role === tipo
  return true
}

/** Pantallas de un solo tipo de cuenta: mientras no se sepa cuál es la sesión, no se pintan. */
export function esRutaDeRol(route: RutaBasica): boolean {
  return route.name === 'role' || [...soloDonante, ...soloFundacion, ...soloModeracion].includes(route.name)
}

/** Primera entrada de la barra de cada cuenta: adónde lleva el logo y adónde se redirige lo no permitido. */
export function inicioDe(role: Role, moderador: boolean): string {
  return dockNavigation(role, moderador)[0]?.path ?? '/'
}
