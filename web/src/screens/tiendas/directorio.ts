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

export type TonoPortada = 'rojo' | 'amarillo' | 'lima' | 'azul'
const TONOS: TonoPortada[] = ['amarillo', 'rojo', 'lima', 'azul']
const ARTES = ['alimentos', 'agua', 'higiene', 'escolar', 'herramientas']

/** Portada decorativa y estable por tienda (no hay foto de portada): color e ilustración salen del nombre. */
export function portadaDe(nombre: string): { tono: TonoPortada; arte: string } {
  let suma = 0
  for (const letra of normalizar(nombre)) suma = (suma * 31 + letra.charCodeAt(0)) % 9973
  return { tono: TONOS[suma % TONOS.length], arte: `/illustrations/${ARTES[suma % ARTES.length]}.svg` }
}
