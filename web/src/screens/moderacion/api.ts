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
  bloqueadas: number
}

/** Calcula los conteos del dashboard a partir de las listas ya cargadas. */
export function resumenModeracion(
  altas: readonly Pick<AltaPendiente, 'rol'>[],
  bloqueados: readonly Pick<CuentaBloqueada, 'usuario_id'>[],
): ResumenModeracion {
  let fundaciones = 0
  let tiendas = 0
  for (const alta of altas) {
    if (alta.rol === 'tienda') tiendas += 1
    else fundaciones += 1
  }
  return {
    pendientes: altas.length,
    fundaciones,
    tiendas,
    bloqueadas: bloqueados.length,
  }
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
