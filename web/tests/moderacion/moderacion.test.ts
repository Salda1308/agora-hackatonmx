import assert from 'node:assert/strict'
import { test } from 'node:test'
import { paths, parseHash } from '../../src/lib/router.ts'
import { createModeracionApi, errorModeracion, resumenModeracion, validarMotivo } from '../../src/screens/moderacion/api.ts'

test('#/moderacion es una ruta propia', () => {
  assert.equal(paths.moderacion, '#/moderacion')
  assert.deepEqual(parseHash('#/moderacion'), { name: 'moderacion' })
  assert.equal(parseHash('#/moderacion/extra').name, 'not-found')
})

test('motivo de 5 a 500 caracteres, como en la base', () => {
  assert.match(validarMotivo('') ?? '', /5/)
  assert.match(validarMotivo('   mal   ') ?? '', /5/)
  assert.equal(validarMotivo('  Datos falsos  '), null)
  assert.equal(validarMotivo('a'.repeat(500)), null)
  assert.match(validarMotivo('a'.repeat(501)) ?? '', /500/)
})

test('errores: sin acceso, mensajes propios y técnicos', () => {
  const sinAcceso = errorModeracion({ code: '42501', message: 'permission denied for function moderacion_pendientes' })
  assert.equal(sinAcceso.sinAcceso, true)
  assert.doesNotMatch(sinAcceso.message, /permission/)
  const propio = errorModeracion({ code: 'P0001', message: 'La solicitud no está pendiente' })
  assert.equal(propio.sinAcceso, false)
  assert.equal(propio.message, 'La solicitud no está pendiente')
  assert.doesNotMatch(errorModeracion({ code: 'P0001', message: 'duplicate key value violates' }).message, /duplicate/)
  assert.doesNotMatch(errorModeracion({ code: 'XX000', message: 'algo interno' }).message, /interno/)
})

test('la api llama a las funciones del panel con sus parámetros', async () => {
  const llamadas: [string, unknown][] = []
  const client = {
    rpc: async (fn: string, args?: unknown) => {
      llamadas.push([fn, args])
      return { data: fn === 'moderacion_pendientes' ? null : [], error: null }
    },
  } as unknown as Parameters<typeof createModeracionApi>[0]
  const api = createModeracionApi(client)
  assert.deepEqual(await api.pendientes(), [])
  await api.contacto('s1')
  await api.aprobar('s1')
  await api.rechazar('s1', '  No pudimos verificar  ')
  await api.resolverComentario('c1', 'ocultar', ' Insulta a alguien ')
  await api.bloquear('u1', ' Insultos repetidos ')
  await api.desbloquear('u1')
  assert.deepEqual(llamadas, [
    ['moderacion_pendientes', undefined],
    ['moderacion_contacto', { p_id: 's1' }],
    ['moderacion_aprobar', { p_id: 's1' }],
    ['moderacion_rechazar', { p_id: 's1', p_motivo: 'No pudimos verificar' }],
    ['moderacion_comentario', { p_id: 'c1', p_accion: 'ocultar', p_motivo: 'Insulta a alguien' }],
    ['moderacion_bloquear', { p_usuario: 'u1', p_motivo: 'Insultos repetidos' }],
    ['moderacion_desbloquear', { p_usuario: 'u1' }],
  ])
})

test('la api convierte el 42501 de la base en sin acceso', async () => {
  const client = {
    rpc: async () => ({ data: null, error: { code: '42501', message: 'Solo el equipo de moderación tiene acceso' } }),
  } as unknown as Parameters<typeof createModeracionApi>[0]
  await assert.rejects(createModeracionApi(client).pendientes(), (e: { sinAcceso?: boolean }) => e.sinAcceso === true)
})

test('resumenModeracion cuenta pendientes por rol y cuentas bloqueadas', () => {
  assert.deepEqual(resumenModeracion([], []), {
    pendientes: 0,
    fundaciones: 0,
    tiendas: 0,
    bloqueadas: 0,
  })
  assert.deepEqual(
    resumenModeracion(
      [{ rol: 'fundacion' }, { rol: 'tienda' }, { rol: 'fundacion' }],
      [{ usuario_id: 'u1' }, { usuario_id: 'u2' }],
    ),
    {
      pendientes: 3,
      fundaciones: 2,
      tiendas: 1,
      bloqueadas: 2,
    },
  )
})
