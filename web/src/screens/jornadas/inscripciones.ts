export type FiltroInscripciones = 'por-revisar' | 'aceptadas' | 'todas'

type ConEstado = { estado: 'pendiente' | 'confirmada' | 'rechazada' | 'asistio' | 'no_asistio' }

/** Aceptada es toda inscripción que la fundación ya aprobó, haya asistido la persona o no. */
export function coincide(i: ConEstado, filtro: FiltroInscripciones) {
  if (filtro === 'todas') return true
  if (filtro === 'por-revisar') return i.estado === 'pendiente'
  return i.estado === 'confirmada' || i.estado === 'asistio' || i.estado === 'no_asistio'
}

export function contarPorFiltro(inscripciones: ConEstado[]): Record<FiltroInscripciones, number> {
  return {
    'por-revisar': inscripciones.filter((i) => coincide(i, 'por-revisar')).length,
    aceptadas: inscripciones.filter((i) => coincide(i, 'aceptadas')).length,
    todas: inscripciones.length,
  }
}

/** Abre en "Por revisar" si hay algo pendiente; si no, en "Todas". */
export const filtroInicial = (cuentas: Record<FiltroInscripciones, number>): FiltroInscripciones =>
  cuentas['por-revisar'] > 0 ? 'por-revisar' : 'todas'
