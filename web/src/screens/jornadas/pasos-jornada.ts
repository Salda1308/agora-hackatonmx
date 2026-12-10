/** Datos y validación por paso de la convocatoria de voluntariado (sin React, para probarla). */
export interface DatosJornada {
  titulo: string
  descripcion: string
  fecha: string
  inicio: string
  fin: string
  ubicacion: string
  cupos: number
  requisitos: string
}

export type ErroresJornada = Partial<Record<keyof DatosJornada, string>>

export const PASOS_JORNADA = ['Qué', 'Cuándo y dónde', 'Cupos y requisitos', 'Revisar y publicar'] as const

export const jornadaInicial = (): DatosJornada => ({
  titulo: '', descripcion: '', fecha: '', inicio: '09:00', fin: '13:00', ubicacion: '', cupos: 10, requisitos: '',
})

/** Inicio y fin como fechas locales; Invalid Date si falta algo. */
export function horarioDe(d: Pick<DatosJornada, 'fecha' | 'inicio' | 'fin'>) {
  return { iniciaEn: new Date(`${d.fecha}T${d.inicio}`), terminaEn: new Date(`${d.fecha}T${d.fin}`) }
}

/** Errores del paso `paso` (1 a 3); el 4 solo repasa, así que no tiene errores propios. */
export function validarPaso(paso: number, d: DatosJornada, ahora: Date): ErroresJornada {
  const e: ErroresJornada = {}
  if (paso === 1) {
    if (!d.titulo.trim()) e.titulo = 'Escribe un título.'
    if (!d.descripcion.trim()) e.descripcion = 'Cuenta qué harán los voluntarios.'
  }
  if (paso === 2) {
    if (!d.ubicacion.trim()) e.ubicacion = 'Indica el lugar.'
    if (!d.fecha) e.fecha = 'Elige una fecha.'
    if (!d.inicio) e.inicio = 'Indica la hora de inicio.'
    if (!d.fin) e.fin = 'Indica la hora de fin.'
    if (d.fecha && d.inicio && d.fin) {
      const { iniciaEn, terminaEn } = horarioDe(d)
      if (!(terminaEn > iniciaEn)) e.fin = 'La hora de fin debe ser después del inicio.'
      else if (iniciaEn <= ahora) e.fecha = 'Elige una fecha futura.'
    }
  }
  if (paso === 3) {
    if (!Number.isInteger(d.cupos) || d.cupos < 1 || d.cupos > 500) e.cupos = 'Escribe un número de 1 a 500.'
    if (!d.requisitos.trim()) e.requisitos = 'Indica los requisitos (ropa, edad mínima, lo que deben llevar).'
  }
  return e
}

/** Primer paso con errores, para llevar a la persona ahí si algo falla al publicar. */
export function primerPasoConError(d: DatosJornada, ahora: Date): number | null {
  for (const paso of [1, 2, 3]) if (Object.keys(validarPaso(paso, d, ahora)).length > 0) return paso
  return null
}
