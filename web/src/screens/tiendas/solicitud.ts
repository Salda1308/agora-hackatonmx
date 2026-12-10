import { IMAGE_LIMIT } from '../organizacion/media.ts'

/*
 * Lógica pura del flujo "Nueva solicitud" (carrito, totales y validación por paso).
 * Sin React ni red: se prueba con `node --test`.
 */

export const MAX_UNIDADES = 999
export const TITULO_MAX = 200
export const DESCRIPCION_MAX = 1000
export const TIPOS_IMAGEN = ['image/jpeg', 'image/png', 'image/webp']

/** Pasos del flujo: 1 Elegir tienda, 2 Elegir artículos, 3 Detalles, 4 Revisar y publicar. */
export const PASOS = ['Elegir tienda', 'Elegir artículos', 'Detalles', 'Revisar y publicar'] as const
export type Paso = 2 | 3 | 4

export interface Articulo {
  id: string
  nombre: string
  precio_centavos: number
}

export type Cantidades = Record<string, number>

/** Suma o resta unidades de un artículo; nunca baja de 0 ni pasa de MAX_UNIDADES y quita las que llegan a 0. */
export function cambiarCantidad(cantidades: Cantidades, id: string, delta: number): Cantidades {
  const siguiente = Math.min(MAX_UNIDADES, Math.max(0, (cantidades[id] ?? 0) + delta))
  const resto = { ...cantidades }
  delete resto[id]
  return siguiente > 0 ? { ...resto, [id]: siguiente } : resto
}

/** Artículos del catálogo con cantidad mayor a 0, en el orden del catálogo; ignora ids que ya no existen. */
export function elegidosDe<T extends Articulo>(catalogo: readonly T[], cantidades: Cantidades): (T & { cantidad: number })[] {
  return catalogo.filter((a) => (cantidades[a.id] ?? 0) > 0).map((a) => ({ ...a, cantidad: cantidades[a.id] }))
}

export function totalUnidades(elegidos: readonly { cantidad: number }[]): number {
  return elegidos.reduce((n, a) => n + a.cantidad, 0)
}

export function totalCentavos(elegidos: readonly { cantidad: number; precio_centavos: number }[]): number {
  return elegidos.reduce((n, a) => n + a.cantidad * a.precio_centavos, 0)
}

export function etiquetaUnidades(n: number): string {
  return n === 1 ? '1 artículo' : `${n} artículos`
}

/** Mismas reglas de imagen que el resto de la app: JPG, PNG o WebP de hasta 5 MB. */
export function validarImagen(archivo: { size: number; type: string }): string | null {
  return archivo.size > IMAGE_LIMIT || !TIPOS_IMAGEN.includes(archivo.type) ? 'Elige JPG, PNG o WebP de hasta 5 MB.' : null
}

export interface DatosSolicitud {
  cantidades: Cantidades
  catalogo: readonly Articulo[]
  titulo: string
  descripcion: string
  errorImagen?: string | null
}

export interface ErroresPaso {
  articulos?: string
  titulo?: string
  descripcion?: string
  imagen?: string
}

/** Errores que impiden salir del paso indicado; vacío si se puede avanzar. El paso 4 repite todo lo anterior. */
export function validarPaso(paso: Paso, datos: DatosSolicitud): ErroresPaso {
  const errores: ErroresPaso = {}
  if (totalUnidades(elegidosDe(datos.catalogo, datos.cantidades)) === 0) errores.articulos = 'Agrega al menos un artículo para continuar.'
  if (paso === 2) return errores
  const titulo = datos.titulo.trim()
  if (!titulo) errores.titulo = 'Escribe un título para tu solicitud.'
  else if (titulo.length > TITULO_MAX) errores.titulo = `El título admite hasta ${TITULO_MAX} caracteres.`
  if (datos.descripcion.trim().length > DESCRIPCION_MAX) errores.descripcion = `La descripción admite hasta ${DESCRIPCION_MAX} caracteres.`
  if (datos.errorImagen) errores.imagen = datos.errorImagen
  return errores
}

export const hayErrores = (errores: ErroresPaso) => Object.keys(errores).length > 0

/** Qué hay que mostrar de una fundación antes de dejarla pedir: solo verificada y activa publica. */
export function puedePublicar(org: { verificada: boolean; suspendida: boolean }): boolean {
  return org.verificada && !org.suspendida
}

/** Ilustración por tema del nombre del artículo; sin coincidencia no hay ilustración (se usa la inicial). */
const TEMAS: [RegExp, string][] = [
  [/agua|garraf[oó]n|botell[oó]n/, 'agua'],
  [/jab[oó]n|shampoo|champ[uú]|papel higi|pa[nñ]al|toalla|pasta dent|cepillo|cloro|desinfect|higien/, 'higiene'],
  [/arroz|frijol|leche|aceite|az[uú]car|harina|pasta|lata|at[uú]n|sopa|galleta|pan\b|cereal|despensa|comida|huevo|fruta|verdura/, 'alimentos'],
  [/cuaderno|l[aá]piz|libro|mochila|escolar|pluma|crayola|colores|papeler/, 'escolar'],
  [/martillo|herramienta|clavo|taladro|pintura|cemento|foco|cable|escoba/, 'herramientas'],
]

const sinAcentos = (texto: string) => texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function ilustracionDe(nombre: string): string | null {
  const buscado = sinAcentos(nombre)
  const tema = TEMAS.find(([patron]) => patron.test(buscado))
  return tema ? `/illustrations/${tema[1]}.svg` : null
}

/** Coincidencias por nombre o descripción, sin distinguir mayúsculas ni acentos. */
export function buscarArticulos<T extends { nombre: string; descripcion: string | null }>(articulos: readonly T[], consulta: string): T[] {
  const buscado = sinAcentos(consulta).trim()
  if (!buscado) return [...articulos]
  return articulos.filter((a) => sinAcentos(`${a.nombre} ${a.descripcion ?? ''}`).includes(buscado))
}

/** Lo que se conserva al ir y venir entre pantallas de la misma tienda; cambiar de tienda o de cuenta lo descarta. */
export interface Borrador {
  organizacionId: string
  tiendaId: string
  cantidades: Cantidades
  titulo: string
  descripcion: string
  imagen: File | null
  fechaLimite?: string
}

let guardado: Borrador | null = null

export function borradorDe(organizacionId: string, tiendaId: string): Borrador | null {
  return guardado && guardado.organizacionId === organizacionId && guardado.tiendaId === tiendaId ? guardado : null
}
export function guardarBorrador(borrador: Borrador): void {
  guardado = borrador
}
export function limpiarBorrador(): void {
  guardado = null
}
