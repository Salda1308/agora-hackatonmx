export type OrganizationRole = 'fundacion' | 'tienda'
export type ProfileRole = OrganizationRole | 'donante'
export type Role = ProfileRole | 'comprador'

export interface Profile {
  id: string
  rol: ProfileRole
  organizacion_id: string | null
  nombre_visible: string | null
}

// Fallar cerrado ante datos inesperados; nunca inferir privilegios de metadata.
export function parseProfile(value: unknown, userId: string): Profile | null {
  if (value === null) return null
  if (typeof value !== 'object') throw new Error('Perfil de sesión inválido.')
  const row = value as Record<string, unknown>
  if (
    row.id !== userId ||
    !['fundacion', 'tienda', 'donante'].includes(String(row.rol)) ||
    !(row.organizacion_id === null || typeof row.organizacion_id === 'string') ||
    (row.rol === 'donante' ? row.organizacion_id !== null : !row.organizacion_id) ||
    !(row.nombre_visible === null || typeof row.nombre_visible === 'string')
  ) throw new Error('Perfil de sesión inválido.')
  return row as unknown as Profile
}

export function hasRole(role: Role | null, allowed: readonly Role[]): boolean {
  return role !== null && allowed.includes(role)
}

export const roleLabels: Record<Role, string> = {
  comprador: 'Visitante', donante: 'Donante', fundacion: 'Fundación', tienda: 'Tienda',
}

// Destinos hash del diseño vigente; no impone estilos ni lógica de negocio.
export const roleNavigation = {
  donante: [
    { id: 'home', label: 'Inicio', path: '/' },
    { id: 'directory', label: 'Solicitudes', path: '/solicitudes' },
    { id: 'following', label: 'Mis donaciones', path: '/siguiendo' },
  ],
  comprador: [
    { id: 'home', label: 'Inicio', path: '/' },
    { id: 'directory', label: 'Solicitudes', path: '/solicitudes' },
    { id: 'following', label: 'Siguiendo', path: '/siguiendo' },
  ],
  fundacion: [
    { id: 'panel', label: 'Panel', path: '/fundacion' },
    { id: 'publicar', label: 'Publicar', path: '/fundacion/publicar', primary: true },
    { id: 'tiendas', label: 'Tiendas', path: '/tiendas' },
    // Gestión de inscripciones: se abre desde "Mis jornadas" del Panel, no desde la barra.
    { id: 'jornadas', label: 'Jornadas', path: '/fundacion/jornadas' },
    // Ruta heredada: Mi página vive dentro de Cuenta; la app redirige a #/cuenta.
    { id: 'organizacion', label: 'Mi página', path: '/fundacion/organizacion' },
  ],
  tienda: [
    { id: 'pedidos', label: 'Pedidos', path: '/tienda' },
    { id: 'catalogo', label: 'Catálogo', path: '/tienda/catalogo' },
    // Ruta heredada: Mi tienda vive dentro de Cuenta; la app redirige a #/cuenta.
    { id: 'organizacion', label: 'Mi tienda', path: '/tienda/organizacion' },
  ],
} as const

export interface DockEntry { id: string; label: string; path: string }

// Entradas de roleNavigation que se muestran en la barra de cada rol.
const enBarra: Record<OrganizationRole, readonly string[]> = {
  fundacion: ['panel', 'publicar', 'tiendas'],
  tienda: ['pedidos', 'catalogo'],
}

/**
 * Barra de navegación por rol, la misma en todas las pantallas autenticadas (Cuenta se abre desde el menú Tu sesión, no desde la barra).
 * El moderador es un equipo aparte, no un rol de perfil: si lo es, su barra manda sobre el rol.
 */
export function dockNavigation(role: Role, moderador: boolean): readonly DockEntry[] {
  if (moderador) return [
    { id: 'moderacion', label: 'Resumen', path: '/moderacion' },
    { id: 'altas', label: 'Altas', path: '/moderacion/altas' },
    { id: 'bloqueos', label: 'Bloqueos', path: '/moderacion/bloqueos' },
  ]
  if (role === 'fundacion' || role === 'tienda') return roleNavigation[role].filter((entry) => enBarra[role].includes(entry.id))
  return [
    { id: 'home', label: 'Inicio', path: '/' },
    { id: 'directory', label: 'Solicitudes', path: '/solicitudes' },
    { id: 'jornadas', label: 'Voluntariado', path: '/jornadas' },
    { id: 'following', label: 'Siguiendo', path: '/siguiendo' },
  ]
}
