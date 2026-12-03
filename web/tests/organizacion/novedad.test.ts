import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { SupabaseClient } from '@supabase/supabase-js'
import { MAX_IMAGENES, TEXTO_MAX, errorDeImagen, novedadInicial, primerPasoConError, validarPaso } from '../../src/screens/organizacion/pasos-novedad.ts'
import { publicarNovedad } from '../../src/screens/organizacion/publicar-novedad.ts'

const foto = (nombre = 'a.jpg', tipo = 'image/jpeg', bytes = 10) => new File([new Uint8Array(bytes)], nombre, { type: tipo })
const completa = () => ({ ...novedadInicial(), texto: 'Entregamos 40 despensas', consentimiento: true })

test('paso 1 pide texto y respeta el máximo de 5000 caracteres', () => {
  assert.deepEqual(Object.keys(validarPaso(1, novedadInicial())), ['texto'])
  assert.deepEqual(Object.keys(validarPaso(1, { ...novedadInicial(), texto: '   ' })), ['texto'])
  assert.deepEqual(validarPaso(1, { ...novedadInicial(), texto: ' Hola ' }), {})
  assert.deepEqual(validarPaso(1, { ...novedadInicial(), texto: 'a'.repeat(TEXTO_MAX) }), {})
  assert.equal(validarPaso(1, { ...novedadInicial(), texto: 'a'.repeat(TEXTO_MAX + 1) }).texto, `Usa hasta ${TEXTO_MAX} caracteres.`)
})

test('paso 2 es opcional y solo acepta JPG, PNG o WebP de hasta 5 MB y video de YouTube o Vimeo', () => {
  assert.deepEqual(validarPaso(2, novedadInicial()), {})
  assert.equal(errorDeImagen(foto('a.png', 'image/png')), null)
  assert.equal(errorDeImagen(foto('a.webp', 'image/webp')), null)
  assert.ok(errorDeImagen(foto('a.gif', 'image/gif')))
  assert.ok(errorDeImagen({ size: 5 * 1024 * 1024 + 1, type: 'image/jpeg' }))
  assert.ok(validarPaso(2, { ...novedadInicial(), imagenes: [foto('a.gif', 'image/gif')] }).imagenes)
  assert.ok(validarPaso(2, { ...novedadInicial(), imagenes: Array.from({ length: MAX_IMAGENES + 1 }, () => foto()) }).imagenes)
  assert.deepEqual(validarPaso(2, { ...novedadInicial(), imagenes: Array.from({ length: MAX_IMAGENES }, () => foto()) }), {})
  assert.deepEqual(validarPaso(2, { ...novedadInicial(), video: 'https://youtu.be/abcdefghijk' }), {})
  assert.equal(validarPaso(2, { ...novedadInicial(), video: 'https://evil.test/x' }).video, 'Usa un enlace HTTPS de YouTube o Vimeo.')
})

test('paso 3 exige el consentimiento y primerPasoConError señala el paso a corregir', () => {
  assert.deepEqual(Object.keys(validarPaso(3, { ...completa(), consentimiento: false })), ['consentimiento'])
  assert.deepEqual(validarPaso(3, completa()), {})
  assert.equal(primerPasoConError(completa()), null)
  assert.equal(primerPasoConError({ ...completa(), texto: '' }), 1)
  assert.equal(primerPasoConError({ ...completa(), video: 'nope' }), 2)
  assert.equal(primerPasoConError({ ...completa(), consentimiento: false }), 3)
})

/** Cliente simulado: registra las llamadas y permite fallar una de ellas. */
function simulado(falla: { insertPost?: boolean; subida?: number; medios?: boolean } = {}) {
  const llamadas: string[] = []
  let subidas = 0
  const client = {
    from: (tabla: string) => ({
      insert: (valor: unknown) => {
        llamadas.push(`insert ${tabla} ${JSON.stringify(valor)}`)
        if (tabla === 'publicaciones') return { select: () => ({ single: async () => (falla.insertPost ? { error: {} } : { data: { id: 'p1' }, error: null }) }) }
        return Promise.resolve({ error: falla.medios ? {} : null })
      },
      delete: () => ({ eq: async (col: string, id: string) => { llamadas.push(`delete ${tabla} ${col}=${id}`); return {} } }),
    }),
    functions: {
      invoke: async (nombre: string) => {
        subidas += 1
        llamadas.push(`invoke ${nombre} #${subidas}`)
        return falla.subida === subidas ? { error: {}, data: null } : { error: null, data: { path: `org/img${subidas}.jpg` } }
      },
    },
    storage: { from: (bucket: string) => ({ remove: async (rutas: string[]) => { llamadas.push(`remove ${bucket} ${rutas.join(',')}`); return {} } }) },
  } as unknown as SupabaseClient
  return { client, llamadas }
}
const limpiar = async () => new Blob(['x'])
const base = { organizacionId: 'o1', texto: ' Hola ', video: '', imagenes: [] as File[], consentimiento: true }

test('publicar solo texto: una sola inserción con consentimiento y texto recortado', async () => {
  const { client, llamadas } = simulado()
  await publicarNovedad(client, base, limpiar)
  assert.deepEqual(llamadas, ['insert publicaciones {"organizacion_id":"o1","texto":"Hola","consentimiento":true}'])
})

test('publicar con una imagen y un video conserva los órdenes de siempre (0 y 1)', async () => {
  const { client, llamadas } = simulado()
  await publicarNovedad(client, { ...base, imagenes: [foto()], video: 'https://youtu.be/abcdefghijk' }, limpiar)
  assert.equal(llamadas[1], 'invoke t17-imagen #1')
  assert.equal(llamadas[2], 'insert publicacion_medios [{"publicacion_id":"p1","tipo":"imagen","url":"org/img1.jpg","orden":0},{"publicacion_id":"p1","tipo":"video","url":"https://youtu.be/abcdefghijk","orden":1}]')
})

test('varias imágenes se suben una por una, en orden, y el video va al final', async () => {
  const { client, llamadas } = simulado()
  await publicarNovedad(client, { ...base, imagenes: [foto('1.jpg'), foto('2.jpg'), foto('3.jpg')], video: 'https://vimeo.com/123' }, limpiar)
  assert.equal(llamadas.filter((l) => l.startsWith('invoke')).length, 3)
  assert.match(llamadas.at(-1)!, /"orden":0.*"orden":1.*"orden":2.*"tipo":"video".*"orden":3/)
})

test('rechaza antes de tocar el servidor: sin texto, sin consentimiento, video inválido o demasiadas fotos', async () => {
  for (const mala of [{ texto: ' ' }, { consentimiento: false }, { video: 'https://evil.test' }, { texto: 'a'.repeat(TEXTO_MAX + 1) }, { imagenes: Array.from({ length: MAX_IMAGENES + 1 }, () => foto()) }]) {
    const { client, llamadas } = simulado()
    await assert.rejects(publicarNovedad(client, { ...base, ...mala }, limpiar))
    assert.deepEqual(llamadas, [])
  }
})

test('si falla la subida de la segunda imagen se conserva la publicación y se limpia la imagen ya subida', async () => {
  const { client, llamadas } = simulado({ subida: 2 })
  await assert.rejects(publicarNovedad(client, { ...base, imagenes: [foto('1.jpg'), foto('2.jpg')] }, limpiar), /No pudimos subir la imagen/)
  assert.equal(llamadas.at(-1), 'remove publicaciones org/img1.jpg')
  assert.ok(llamadas.every((l) => !l.startsWith('delete ')))
})

test('si fallan los medios se limpian los archivos sin borrar la publicación; si falla la publicación no hay nada que limpiar', async () => {
  const a = simulado({ medios: true })
  await assert.rejects(publicarNovedad(a.client, { ...base, imagenes: [foto()] }, limpiar), /No pudimos guardar los medios/)
  assert.equal(a.llamadas.at(-1), 'remove publicaciones org/img1.jpg')
  assert.ok(a.llamadas.every((l) => !l.startsWith('delete ')))
  const b = simulado({ insertPost: true })
  await assert.rejects(publicarNovedad(b.client, base, limpiar), /No pudimos publicar/)
  assert.equal(b.llamadas.length, 1)
})
