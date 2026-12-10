/* Validación pura de los datos públicos de una organización. Sin React para probarla con node:test. */

export const NOMBRE_MIN = 2
export const NOMBRE_MAX = 120
/** 1 o 2 frases: es lo que ven las fundaciones en el directorio de tiendas. */
export const DESCRIPCION_MAX = 240
export const DIRECCION_MAX = 200

export interface DatosPublicos {
  nombre: string
  descripcion: string
  direccion: string
}

export interface DatosPublicosLimpios {
  nombre: string
  descripcion: string | null
  direccion_publica: string | null
}

export type ResultadoPerfilPublico =
  | { ok: true; datos: DatosPublicosLimpios }
  | { ok: false; errores: Partial<Record<keyof DatosPublicos, string>> }

const compactar = (texto: string) => texto.trim().replace(/\s+/g, ' ')

export function validarPerfilPublico(entrada: DatosPublicos): ResultadoPerfilPublico {
  const nombre = compactar(entrada.nombre)
  const descripcion = compactar(entrada.descripcion)
  const direccion = compactar(entrada.direccion)
  const errores: Partial<Record<keyof DatosPublicos, string>> = {}
  if (nombre.length < NOMBRE_MIN || nombre.length > NOMBRE_MAX) {
    errores.nombre = `Usa un nombre de ${NOMBRE_MIN} a ${NOMBRE_MAX} caracteres.`
  }
  if (descripcion.length > DESCRIPCION_MAX) {
    errores.descripcion = `Usa hasta ${DESCRIPCION_MAX} caracteres.`
  }
  if (direccion.length > DIRECCION_MAX) {
    errores.direccion = `Usa hasta ${DIRECCION_MAX} caracteres.`
  }
  if (Object.keys(errores).length) return { ok: false, errores }
  return {
    ok: true,
    datos: { nombre, descripcion: descripcion || null, direccion_publica: direccion || null },
  }
}
