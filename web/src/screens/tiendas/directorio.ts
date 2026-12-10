export interface TiendaPublica {
  id: string
  nombre: string
  slug: string
  descripcion: string | null
  direccion_publica: string | null
  logo_url: string | null
  es_ejemplo: boolean
}

export const SIN_DESCRIPCION = 'Esta tienda aún no ha agregado una descripción.'

/** Descripción que escribió la propia tienda; si no hay, un texto neutro. */
export function descripcionDe(tienda: Pick<TiendaPublica, 'descripcion'>): string {
  return tienda.descripcion?.trim() || SIN_DESCRIPCION
}

const normalizar = (texto: string) => texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()

/** Búsqueda simple por nombre, sin distinguir mayúsculas ni acentos. */
export function filtrarTiendas<T extends Pick<TiendaPublica, 'nombre'>>(tiendas: T[], consulta: string): T[] {
  const buscado = normalizar(consulta)
  return buscado ? tiendas.filter((t) => normalizar(t.nombre).includes(buscado)) : tiendas
}
