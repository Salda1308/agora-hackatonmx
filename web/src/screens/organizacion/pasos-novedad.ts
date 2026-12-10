/** Datos y validación por paso de "Compartir una novedad" (sin React, para probarla con node:test). */
import { IMAGE_LIMIT, videoEmbed } from './media.ts'

export const TEXTO_MAX = 5000
export const MAX_IMAGENES = 4
export const TIPOS_IMAGEN = ['image/jpeg', 'image/png', 'image/webp']

export const PASOS_NOVEDAD = ['Qué contar', 'Fotos o video', 'Revisar y publicar'] as const

export interface DatosNovedad {
  texto: string
  video: string
  imagenes: File[]
  consentimiento: boolean
}

export type ErroresNovedad = Partial<Record<'texto' | 'video' | 'imagenes' | 'consentimiento', string>>

export const novedadInicial = (): DatosNovedad => ({ texto: '', video: '', imagenes: [], consentimiento: false })

export const MENSAJE_IMAGEN = 'Elige JPG, PNG o WebP de hasta 5 MB.'
export const MENSAJE_VIDEO = 'Usa un enlace HTTPS de YouTube o Vimeo.'
export const MENSAJE_CONSENTIMIENTO = 'Escribe una actualización y confirma el consentimiento.'

/** Misma regla que `cleanImage`: tipo permitido y hasta 5 MB. */
export function errorDeImagen(archivo: { size: number; type: string }): string | null {
  return archivo.size > IMAGE_LIMIT || !TIPOS_IMAGEN.includes(archivo.type) ? MENSAJE_IMAGEN : null
}

/** Errores del paso `paso` (1 a 3). El 3 exige el consentimiento. */
export function validarPaso(paso: number, d: DatosNovedad): ErroresNovedad {
  const e: ErroresNovedad = {}
  if (paso === 1) {
    const texto = d.texto.trim()
    if (!texto) e.texto = 'Escribe lo que quieres contar.'
    else if (texto.length > TEXTO_MAX) e.texto = `Usa hasta ${TEXTO_MAX} caracteres.`
  }
  if (paso === 2) {
    if (d.imagenes.length > MAX_IMAGENES) e.imagenes = `Puedes agregar hasta ${MAX_IMAGENES} imágenes.`
    else if (d.imagenes.some((i) => errorDeImagen(i))) e.imagenes = MENSAJE_IMAGEN
    const video = d.video.trim()
    if (video && !videoEmbed(video)) e.video = MENSAJE_VIDEO
  }
  if (paso === 3 && !d.consentimiento) e.consentimiento = 'Confirma el consentimiento para publicar.'
  return e
}

/** Primer paso con errores, para llevar a la persona ahí si algo falla al publicar. */
export function primerPasoConError(d: DatosNovedad): number | null {
  for (const paso of [1, 2, 3]) if (Object.keys(validarPaso(paso, d)).length > 0) return paso
  return null
}
