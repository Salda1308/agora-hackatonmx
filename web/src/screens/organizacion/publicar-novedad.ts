/*
 * Publicar una novedad de una organización: las mismas llamadas, límites, consentimiento y
 * limpieza compensatoria que antes vivían en OrganizacionPage. Si algo falla a medias se borra
 * la publicación y las imágenes ya subidas. Sin React, para probarlo con un cliente simulado.
 */
import type { SupabaseClient } from '@supabase/supabase-js'
import { cleanImage, videoEmbed } from './media.ts'
import { MAX_IMAGENES, MENSAJE_CONSENTIMIENTO, MENSAJE_VIDEO, TEXTO_MAX } from './pasos-novedad.ts'

export interface NovedadParaPublicar {
  organizacionId: string
  texto: string
  video: string
  imagenes: File[]
  consentimiento: boolean
}

export interface MiPagina { id: string; nombre: string; slug: string; verificada: boolean; suspendida: boolean }

export async function cargarMiPagina(client: SupabaseClient, organizacionId: string): Promise<MiPagina> {
  const { data, error } = await client.from('organizaciones').select('id,nombre,slug,verificada,suspendida').eq('id', organizacionId).single()
  if (error) throw error
  return data as MiPagina
}

/** Lanza `Error` con un mensaje listo para mostrar. `limpiar` solo se cambia en pruebas. */
export async function publicarNovedad(client: SupabaseClient, entrada: NovedadParaPublicar, limpiar: (archivo: File) => Promise<Blob> = cleanImage): Promise<void> {
  let postId: string | undefined
  const rutas: string[] = []
  try {
    const text = entrada.texto.trim()
    const video = entrada.video.trim()
    const archivos = entrada.imagenes.filter((archivo) => archivo?.size)
    if (!text || text.length > TEXTO_MAX || !entrada.consentimiento) throw new Error(MENSAJE_CONSENTIMIENTO)
    if (video && !videoEmbed(video)) throw new Error(MENSAJE_VIDEO)
    if (archivos.length > MAX_IMAGENES) throw new Error(`Puedes agregar hasta ${MAX_IMAGENES} imágenes.`)
    const blobs: Blob[] = []
    for (const archivo of archivos) blobs.push(await limpiar(archivo))
    const result = await client.from('publicaciones').insert({ organizacion_id: entrada.organizacionId, texto: text, consentimiento: true }).select('id').single()
    if (result.error) throw new Error('No pudimos publicar. Verifica el acceso de tu organización.')
    postId = result.data.id as string
    const media: { publicacion_id: string; tipo: string; url: string; orden: number }[] = []
    for (const [orden, blob] of blobs.entries()) {
      const upload = await client.functions.invoke('t17-imagen', { body: blob, headers: { 'Content-Type': 'image/jpeg' } })
      if (upload.error || !upload.data?.path) throw new Error('No pudimos subir la imagen. Intenta nuevamente.')
      const ruta = String(upload.data.path)
      rutas.push(ruta)
      media.push({ publicacion_id: postId, tipo: 'imagen', url: ruta, orden })
    }
    if (video) media.push({ publicacion_id: postId, tipo: 'video', url: video, orden: Math.max(1, blobs.length) })
    if (media.length) {
      const guardado = await client.from('publicacion_medios').insert(media)
      if (guardado.error) throw new Error('No pudimos guardar los medios.')
    }
  } catch (failure) {
    // AGO-76: conservar la publicación para auditoría; moderación puede retirarla.
    if (rutas.length) await client.storage.from('publicaciones').remove(rutas)
    throw failure instanceof Error ? failure : new Error('No pudimos publicar.')
  }
}
