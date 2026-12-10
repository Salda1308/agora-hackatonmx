import type { Category } from '../requests/data'
import { categoryFor } from '../../lib/category.ts'
import type { FeedItem } from './api'

// AGO-76 (bloque D): `categoryFrom` ahora delega en la función única `categoryFor`.
// Se conserva el nombre como alias para los usos del feed (reciben título + texto).
export function categoryFrom(value: unknown): Category {
  return categoryFor(value)
}
/** Mismos artículos que Solicitudes y tienda; el título solo sirve de respaldo. */
export function requestCategory(item: Pick<FeedItem, 'titulo' | 'texto' | 'extra'>): Category {
  if (Array.isArray(item.extra.articulos)) return categoryFor(item.extra.articulos)
  const names = item.extra.categoria
  return categoryFor(typeof names === 'string' && names.trim() ? names : `${item.titulo ?? ''} ${item.texto ?? ''}`)
}
export function extraText(item: FeedItem, key: string): string {
  return typeof item.extra[key] === 'string' ? item.extra[key] as string : ''
}
export function extraNumber(item: FeedItem, key: string): number {
  const value = Number(item.extra[key])
  return Number.isFinite(value) ? Math.max(0, value) : 0
}
export function formatDate(value: string, withTime = false): string {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Fecha por confirmar' : new Intl.DateTimeFormat('es-MX', {
    day: 'numeric', month: 'short', ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(date)
}

export function storeName(item: FeedItem): string {
  const store = item.extra.tienda
  return store && typeof store === 'object' && 'nombre' in store && typeof store.nombre === 'string' ? store.nombre : ''
}
