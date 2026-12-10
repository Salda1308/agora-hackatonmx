import assert from 'node:assert/strict'
import { test } from 'node:test'
import { paths, parseHash } from '../../src/lib/router.ts'
import {
  createModeracionApi,
  errorModeracion,
  esperaLarga,
  fraseEstado,
  inicialDe,
  filtrarAltas,
  filtrarBloqueados,
  ordenarAltas,
  resumenModeracion,
  saludo,
  textoEspera,
  urgenciaAlta,
  validarMotivo,
} from '../../src/screens/moderacion/api.ts'

test('#/moderacion es una ruta propia', () => {
  assert.equal(paths.moderacion, '#/moderacion')
  assert.deepEqual(parseHash('#/moderacion'), { name: 'moderacion', vista: 'resumen' })
  assert.deepEqual(parseHash('#/moderacion/altas'), { name: 'moderacion', vista: 'altas' })
  assert.deepEqual(parseHash('#/moderacion/bloqueos'), { name: 'moderacion', vista: 'bloqueos' })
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

test('resumenModeracion cuenta pendientes por rol, reincidentes y cuentas bloqueadas', () => {
  assert.deepEqual(resumenModeracion([], []), {
    pendientes: 0,
    fundaciones: 0,
    tiendas: 0,
    reincidentes: 0,
    bloqueadas: 0,
  })
  assert.deepEqual(
    resumenModeracion(
      [
        { rol: 'fundacion', rechazos_previos: 0 },
        { rol: 'tienda', rechazos_previos: 2 },
        { rol: 'fundacion', rechazos_previos: 1 },
      ],
      [{ usuario_id: 'u1' }, { usuario_id: 'u2' }],
    ),
    {
      pendientes: 3,
      fundaciones: 2,
      tiendas: 1,
      reincidentes: 2,
      bloqueadas: 2,
    },
  )
})

const altas = [
  { id: 'c', rol: 'tienda' as const, rechazos_previos: 0, creada_en: '2026-12-03T10:00:00Z' },
  { id: 'a', rol: 'fundacion' as const, rechazos_previos: 2, creada_en: '2026-12-01T10:00:00Z' },
  { id: 'b', rol: 'fundacion' as const, rechazos_previos: 0, creada_en: '2026-12-01T10:00:00Z' },
]

test('ordenarAltas pone primero la más antigua, desempata por id y no muta la lista', () => {
  assert.deepEqual(ordenarAltas(altas).map((a) => a.id), ['a', 'b', 'c'])
  assert.deepEqual(altas.map((a) => a.id), ['c', 'a', 'b'])
})

test('filtrarAltas combina rol y reincidencia sin reordenar', () => {
  assert.equal(filtrarAltas(altas, { rol: 'todas', soloReincidentes: false }).length, 3)
  assert.deepEqual(filtrarAltas(altas, { rol: 'fundacion', soloReincidentes: false }).map((a) => a.id), ['a', 'b'])
  assert.deepEqual(filtrarAltas(altas, { rol: 'todas', soloReincidentes: true }).map((a) => a.id), ['a'])
  assert.deepEqual(filtrarAltas(altas, { rol: 'tienda', soloReincidentes: true }), [])
})

test('filtrarBloqueados busca en correo, identificador y motivo sin distinguir mayúsculas', () => {
  const lista = [
    { usuario_id: 'u-111', correo: 'Ana@correo.mx', motivo: 'Insultos repetidos' },
    { usuario_id: 'u-222', correo: 'luis@correo.mx', motivo: null },
  ]
  assert.equal(filtrarBloqueados(lista, '  ').length, 2)
  assert.deepEqual(filtrarBloqueados(lista, 'ANA').map((b) => b.usuario_id), ['u-111'])
  assert.deepEqual(filtrarBloqueados(lista, 'insultos').map((b) => b.usuario_id), ['u-111'])
  assert.deepEqual(filtrarBloqueados(lista, 'u-222').map((b) => b.usuario_id), ['u-222'])
  assert.deepEqual(filtrarBloqueados(lista, 'nada'), [])
})

test('textoEspera y esperaLarga describen cuánto lleva una solicitud', () => {
  const ahora = new Date('2026-12-10T12:00:00Z')
  assert.equal(textoEspera('2026-12-10T08:00:00Z', ahora), 'Recibida hoy')
  assert.equal(textoEspera('2026-12-09T08:00:00Z', ahora), 'Esperando 1 día')
  assert.equal(textoEspera('2026-12-05T08:00:00Z', ahora), 'Esperando 5 días')
  assert.equal(textoEspera('no es fecha', ahora), '')
  assert.equal(esperaLarga('2026-12-08T08:00:00Z', ahora), false)
  assert.equal(esperaLarga('2026-12-07T08:00:00Z', ahora), true)
  assert.equal(esperaLarga('no es fecha', ahora), false)
})

test('urgenciaAlta separa urgentes (3 días o más), pronto (1 a 2) y recientes', () => {
  const ahora = new Date('2026-12-10T12:00:00Z')
  assert.equal(urgenciaAlta('2026-12-10T08:00:00Z', ahora), 'reciente')
  assert.equal(urgenciaAlta('2026-12-09T08:00:00Z', ahora), 'pronto')
  assert.equal(urgenciaAlta('2026-12-08T08:00:00Z', ahora), 'pronto')
  assert.equal(urgenciaAlta('2026-12-07T08:00:00Z', ahora), 'urgente')
  assert.equal(urgenciaAlta('no es fecha', ahora), 'reciente')
})

test('saludo cambia según la hora local', () => {
  assert.equal(saludo(5), 'Buenos días')
  assert.equal(saludo(11), 'Buenos días')
  assert.equal(saludo(12), 'Buenas tardes')
  assert.equal(saludo(19), 'Buenas tardes')
  assert.equal(saludo(20), 'Buenas noches')
  assert.equal(saludo(2), 'Buenas noches')
})

test('fraseEstado resume cuántas altas esperan y cuánto lleva la más antigua', () => {
  const ahora = new Date('2026-12-10T12:00:00Z')
  const alta = (creada_en: string) => ({ creada_en })
  assert.equal(fraseEstado([], ahora), 'No hay altas esperando. Todo al día.')
  assert.equal(
    fraseEstado([alta('2026-12-10T08:00:00Z'), alta('2026-12-07T08:00:00Z'), alta('2026-12-09T08:00:00Z'), alta('2026-12-10T01:00:00Z')], ahora),
    '4 altas esperando, la más antigua lleva 3 días.',
  )
  assert.equal(fraseEstado([alta('2026-12-09T08:00:00Z'), alta('2026-12-10T08:00:00Z')], ahora), '2 altas esperando, la más antigua lleva 1 día.')
  assert.equal(fraseEstado([alta('2026-12-07T08:00:00Z')], ahora), '1 alta esperando, lleva 3 días.')
  assert.equal(fraseEstado([alta('2026-12-10T08:00:00Z')], ahora), '1 alta esperando, llegó hoy.')
  assert.equal(fraseEstado([alta('no es fecha')], ahora), '1 alta esperando.')
})

test('inicialDe toma la primera letra en mayúscula o devuelve un signo si no hay nombre', () => {
  assert.equal(inicialDe('  casa Esperanza'), 'C')
  assert.equal(inicialDe('árbol'), 'Á')
  assert.equal(inicialDe(null), '?')
  assert.equal(inicialDe('   '), '?')
})
