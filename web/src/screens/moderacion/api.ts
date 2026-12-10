import type { SupabaseClient } from '@supabase/supabase-js'

/*
 * Panel de moderación (AGO-35). Todo pasa por funciones de la base que revisan si la
 * cuenta está en privado.moderadores; la pantalla no decide el acceso por el perfil.
 */

export interface AltaPendiente {
  id: string
  rol: 'fundacion' | 'tienda'
  org_nombre: string | null
  org_categoria: string | null
  nombre_contacto: string
  telefono: string
  ciudad: string
  rfc: string | null
  enlace: string | null
  org_descripcion: string | null
  correo: string
  creada_en: string
  rechazos_previos: number
}

export interface ContactoAlta { nombre_contacto: string; telefono: string; ciudad: string; rfc: string | null; correo: string }

export interface ComentarioReportado {
  id: string
  tipo: 'publicacion' | 'solicitud' | 'jornada'
  objetivo_id: string
  texto: string
  creado_en: string
  oculto: boolean
  autor_id: string
  autor_correo: string
  autor_bloqueado: boolean
  reportes: number
  motivos: string[]
}

export interface CuentaBloqueada {
  usuario_id: string
  correo: string
  motivo: string | null
  bloqueado_por: string | null
  creado_en: string
}

export interface ResumenModeracion {
  pendientes: number
  fundaciones: number
  tiendas: number
  /** Altas pendientes que ya fueron rechazadas antes y vuelven a solicitar. */
  reincidentes: number
  bloqueadas: number
}

/** Calcula los conteos del resumen a partir de las listas ya cargadas. */
export function resumenModeracion(
  altas: readonly (Pick<AltaPendiente, 'rol'> & Partial<Pick<AltaPendiente, 'rechazos_previos'>>)[],
  bloqueados: readonly Pick<CuentaBloqueada, 'usuario_id'>[],
): ResumenModeracion {
  let fundaciones = 0
  let tiendas = 0
  let reincidentes = 0
  for (const alta of altas) {
    if (alta.rol === 'tienda') tiendas += 1
    else fundaciones += 1
    if ((alta.rechazos_previos ?? 0) > 0) reincidentes += 1
  }
  return {
    pendientes: altas.length,
    fundaciones,
    tiendas,
    reincidentes,
    bloqueadas: bloqueados.length,
  }
}

export type FiltroRol = 'todas' | 'fundacion' | 'tienda'

export interface FiltroAltas {
  rol: FiltroRol
  /** Solo solicitudes que ya tienen rechazos previos. */
  soloReincidentes: boolean
}

/** Orden de revisión: la solicitud más antigua primero; a igual fecha, por id para que sea estable. */
export function ordenarAltas<T extends Pick<AltaPendiente, 'id' | 'creada_en'>>(altas: readonly T[]): T[] {
  return [...altas].sort((a, b) => {
    const dif = new Date(a.creada_en).getTime() - new Date(b.creada_en).getTime()
    if (dif !== 0 && !Number.isNaN(dif)) return dif
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
  })
}

/** Aplica el filtro de rol y reincidencia sin cambiar el orden recibido. */
export function filtrarAltas<T extends Pick<AltaPendiente, 'rol' | 'rechazos_previos'>>(
  altas: readonly T[],
  filtro: FiltroAltas,
): T[] {
  return altas.filter((alta) => {
    if (filtro.rol !== 'todas' && alta.rol !== filtro.rol) return false
    if (filtro.soloReincidentes && alta.rechazos_previos <= 0) return false
    return true
  })
}

/** Busca en correo, identificador y motivo de las cuentas bloqueadas, sin distinguir mayúsculas. */
export function filtrarBloqueados<T extends Pick<CuentaBloqueada, 'usuario_id' | 'correo' | 'motivo'>>(
  bloqueados: readonly T[],
  texto: string,
): T[] {
  const buscado = texto.trim().toLowerCase()
  if (!buscado) return [...bloqueados]
  return bloqueados.filter((b) =>
    [b.correo, b.usuario_id, b.motivo ?? ''].some((campo) => campo.toLowerCase().includes(buscado)),
  )
}

const DIA_MS = 86_400_000

/** Texto corto de cuánto lleva esperando una solicitud ("Recibida hoy", "Esperando 3 días"). */
export function textoEspera(creadaEn: string, ahora: Date = new Date()): string {
  const creada = new Date(creadaEn).getTime()
  if (Number.isNaN(creada)) return ''
  const dias = Math.floor((ahora.getTime() - creada) / DIA_MS)
  if (dias <= 0) return 'Recibida hoy'
  if (dias === 1) return 'Esperando 1 día'
  return `Esperando ${dias} días`
}

/** Una solicitud lleva demasiado esperando a partir de este número de días. */
export const DIAS_ESPERA_ALTA = 3

export function esperaLarga(creadaEn: string, ahora: Date = new Date()): boolean {
  const creada = new Date(creadaEn).getTime()
  if (Number.isNaN(creada)) return false
  return Math.floor((ahora.getTime() - creada) / DIA_MS) >= DIAS_ESPERA_ALTA
}

export type UrgenciaAlta = 'urgente' | 'pronto' | 'reciente'

/** Urgencia de una alta según lo que lleva esperando: 3 días o más, entre 1 y 2 días, o llegada hoy. */
export function urgenciaAlta(creadaEn: string, ahora: Date = new Date()): UrgenciaAlta {
  if (esperaLarga(creadaEn, ahora)) return 'urgente'
  const creada = new Date(creadaEn).getTime()
  if (!Number.isNaN(creada) && Math.floor((ahora.getTime() - creada) / DIA_MS) >= 1) return 'pronto'
  return 'reciente'
}

/** Saludo según la hora local (0 a 23). */
export function saludo(hora: number): string {
  if (hora >= 5 && hora < 12) return 'Buenos días'
  if (hora >= 12 && hora < 20) return 'Buenas tardes'
  return 'Buenas noches'
}

/** Frase de estado del tablero: cuántas altas esperan y cuánto lleva la más antigua. */
export function fraseEstado(altas: readonly Pick<AltaPendiente, 'creada_en'>[], ahora: Date = new Date()): string {
  if (altas.length === 0) return 'No hay altas esperando. Todo al día.'
  const tiempos = altas.map((a) => new Date(a.creada_en).getTime()).filter((t) => !Number.isNaN(t))
  const dias = tiempos.length ? Math.max(0, Math.floor((ahora.getTime() - Math.min(...tiempos)) / DIA_MS)) : null
  const cuenta = altas.length === 1 ? '1 alta esperando' : `${altas.length} altas esperando`
  if (dias === null) return `${cuenta}.`
  const antigua = altas.length === 1 ? 'lleva' : 'la más antigua lleva'
  if (dias === 0) return `${cuenta}, ${altas.length === 1 ? 'llegó hoy' : 'la más antigua llegó hoy'}.`
  return `${cuenta}, ${antigua} ${dias === 1 ? '1 día' : `${dias} días`}.`
}

/** Primera letra del nombre para la miniatura de una fila; "?" si no hay nombre. */
export function inicialDe(texto: string | null | undefined): string {
  const limpio = (texto ?? '').trim()
  return limpio ? limpio.charAt(0).toLocaleUpperCase('es-MX') : '?'
}

export type AccionComentario = 'ocultar' | 'restaurar' | 'borrar'

type RpcError = { message?: string; code?: string }
type ModeracionClient = Pick<SupabaseClient, 'rpc'>

/** Error de una llamada: `sinAcceso` cuando la cuenta no es del equipo de moderación. */
export class ModeracionError extends Error {
  readonly sinAcceso: boolean
  constructor(message: string, sinAcceso = false) {
    super(message)
    this.sinAcceso = sinAcceso
  }
}

const general = 'No se pudo completar. Vuelve a intentar.'
// Mensajes técnicos de Postgres o PostgREST que no deben llegar a la pantalla.
const tecnico = /permission denied|duplicate key|violates|constraint|function|relation|column|syntax|schema|jwt|null value|fetch/i

/** Los errores que las funciones lanzan a propósito se muestran tal cual; el resto se generaliza. */
export function errorModeracion(error: RpcError): ModeracionError {
  if (error.code === '42501') return new ModeracionError('Tu cuenta no tiene acceso a moderación.', true)
  const mensaje = (error.message ?? '').trim()
  const propio = ['P0001', 'P0002', '22023', '23514', '23505'].includes(error.code ?? '')
  if (propio && mensaje && mensaje.length <= 300 && !tecnico.test(mensaje)) return new ModeracionError(mensaje)
  return new ModeracionError(general)
}

/** Misma regla que la base: motivo de 5 a 500 caracteres sin contar espacios de los extremos. */
export function validarMotivo(motivo: string): string | null {
  const largo = motivo.trim().length
  if (largo < 5) return 'Escribe al menos 5 caracteres.'
  if (largo > 500) return 'Máximo 500 caracteres.'
  return null
}

export function createModeracionApi(client: ModeracionClient) {
  async function llamar<T>(fn: string, args?: Record<string, unknown>): Promise<T> {
    const { data, error } = await client.rpc(fn, args)
    if (error) throw errorModeracion(error)
    return data as T
  }

  return {
    contacto: (id: string) => llamar<ContactoAlta>('moderacion_contacto', { p_id: id }),
    pendientes: async () => (await llamar<AltaPendiente[] | null>('moderacion_pendientes')) ?? [],
    aprobar: (id: string) => llamar<null>('moderacion_aprobar', { p_id: id }),
    rechazar: (id: string, motivo: string) =>
      llamar<null>('moderacion_rechazar', { p_id: id, p_motivo: motivo.trim() }),
    comentarios: async () => (await llamar<ComentarioReportado[] | null>('moderacion_comentarios')) ?? [],
    resolverComentario: (id: string, accion: AccionComentario, motivo: string) =>
      llamar<null>('moderacion_comentario', { p_id: id, p_accion: accion, p_motivo: motivo.trim() }),
    bloqueados: async () => (await llamar<CuentaBloqueada[] | null>('moderacion_bloqueados')) ?? [],
    bloquear: (usuarioId: string, motivo: string) =>
      llamar<null>('moderacion_bloquear', { p_usuario: usuarioId, p_motivo: motivo.trim() }),
    desbloquear: (usuarioId: string) => llamar<null>('moderacion_desbloquear', { p_usuario: usuarioId }),
  }
}

export type ModeracionApi = ReturnType<typeof createModeracionApi>
