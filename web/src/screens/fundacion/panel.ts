import type { MiSolicitud } from './api.ts'

/** Estado que ve la fundación en su panel; se deriva del estado guardado y del avance de pagos. */
export type EstadoVisible = 'abierta' | 'en-curso' | 'completa' | 'borrador' | 'cancelada'

type Avance = Pick<MiSolicitud, 'estado' | 'solicitud_articulos'>

export function avanceDe(s: Pick<MiSolicitud, 'solicitud_articulos'>) {
  const total = s.solicitud_articulos.reduce((n, a) => n + a.cantidad, 0)
  const pagadas = s.solicitud_articulos.reduce((n, a) => n + a.unidades_pagadas, 0)
  const monto = s.solicitud_articulos.reduce((n, a) => n + a.cantidad * a.precio_centavos, 0)
  return { total, pagadas, monto }
}

/** Publicada sin pagos es abierta; con pagos y sin cerrarse, en curso; cerrada es completa. */
export function estadoVisible(s: Avance): EstadoVisible {
  if (s.estado === 'cerrada') return 'completa'
  if (s.estado === 'borrador' || s.estado === 'cancelada') return s.estado
  return avanceDe(s).pagadas > 0 ? 'en-curso' : 'abierta'
}

export function resumenSolicitudes(solicitudes: Avance[]) {
  const cuenta = { abiertas: 0, enCurso: 0, completadas: 0 }
  for (const s of solicitudes) {
    const estado = estadoVisible(s)
    if (estado === 'abierta') cuenta.abiertas += 1
    else if (estado === 'en-curso') cuenta.enCurso += 1
    else if (estado === 'completa') cuenta.completadas += 1
  }
  return cuenta
}

interface ConInicio { inicia_en: string }

export const esProxima = (j: ConInicio, ahora: number) => Date.parse(j.inicia_en) > ahora

export function contarProximas(jornadas: ConInicio[], ahora: number) {
  return jornadas.filter((j) => esProxima(j, ahora)).length
}

/** Primero las próximas (la más cercana arriba) y después las pasadas (la más reciente arriba). */
export function ordenarJornadas<T extends ConInicio>(jornadas: T[], ahora: number): T[] {
  const tiempo = (j: T) => Date.parse(j.inicia_en)
  const proximas = jornadas.filter((j) => esProxima(j, ahora)).sort((a, b) => tiempo(a) - tiempo(b))
  const pasadas = jornadas.filter((j) => !esProxima(j, ahora)).sort((a, b) => tiempo(b) - tiempo(a))
  return [...proximas, ...pasadas]
}

export type Categoria = 'agua' | 'alimentos' | 'escolar' | 'herramientas' | 'higiene'

// Higiene va antes que alimentos para que "pasta dental" no se lea como pasta de comida.
const PALABRAS: [Categoria, RegExp][] = [
  ['higiene', /higiene|jabon|cepillo|pasta dental|champu|shampoo|toalla|panal|desinfect|cloro|limpieza/],
  ['agua', /agua|garraf|potable|filtro|botella/],
  ['escolar', /escolar|cuaderno|lapiz|libro|mochila|util|papel|colores|crayola/],
  ['herramientas', /herramient|martillo|pintura|cemento|clavo|taladro|pala\b|escoba|cubeta|foco|lamina/],
  ['alimentos', /alimento|arroz|frijol|aceite|despensa|comida|leche|harina|pasta|lata|atun|azucar|cereal/],
]

const sinAcentos = (t: string) => t.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '')

/** Categoría para la ilustración de una solicitud; null cuando ningún texto la delata. */
export function categoriaDe(...textos: (string | null | undefined)[]): Categoria | null {
  const todo = sinAcentos(textos.filter(Boolean).join(' '))
  return PALABRAS.find(([, re]) => re.test(todo))?.[0] ?? null
}

const cuenta = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

/** Frase de estado del banner: lo que la fundación tiene pendiente hoy. */
export function fraseDeEstado({ abiertas, recogidas, porRevisar }: { abiertas: number; recogidas: number; porRevisar: number }) {
  const partes = [
    abiertas > 0 ? cuenta(abiertas, 'solicitud abierta', 'solicitudes abiertas') : '',
    recogidas > 0 ? cuenta(recogidas, 'recogida por confirmar', 'recogidas por confirmar') : '',
    porRevisar > 0 ? cuenta(porRevisar, 'inscripción por revisar', 'inscripciones por revisar') : '',
  ].filter(Boolean)
  if (partes.length === 0) return 'Todo al día. Publica una solicitud o convoca un voluntariado.'
  const ultima = partes.pop() as string
  return `${partes.length ? `${partes.join(', ')} y ` : ''}${ultima}.`
}

export type FiltroPanel = 'todo' | 'solicitudes' | 'voluntariado' | 'recogidas'
