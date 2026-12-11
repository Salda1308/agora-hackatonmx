import assert from 'node:assert/strict'
import { test } from 'node:test'
import { paths, parseHash } from '../../src/lib/router.ts'
import { vistaCobro, vistaCuenta } from '../../src/screens/cuenta/vista.ts'
import type { MiCobro } from '../../src/screens/tienda/api.ts'

test('#/cuenta es una ruta propia y no una ruta de rol', () => {
  assert.equal(paths.cuenta, '#/cuenta')
  assert.deepEqual(parseHash('#/cuenta'), { name: 'cuenta' })
  assert.notEqual(parseHash('#/cuentas').name, 'cuenta')
})

test('qué vista de cuenta ve cada sesión', () => {
  const base = { status: 'ready' as const, hasUser: true, organizationId: null }
  assert.equal(vistaCuenta({ ...base, status: 'loading', hasUser: false, role: null }), 'cargando')
  assert.equal(vistaCuenta({ ...base, status: 'error', hasUser: false, role: null }), 'error')
  assert.equal(vistaCuenta({ ...base, hasUser: false, role: 'comprador' }), 'invitado')
  assert.equal(vistaCuenta({ ...base, role: 'comprador' }), 'sin-perfil')
  assert.equal(vistaCuenta({ ...base, role: null }), 'sin-perfil')
  assert.equal(vistaCuenta({ ...base, role: 'donante' }), 'donante')
  assert.equal(vistaCuenta({ ...base, role: 'fundacion', organizationId: 'org-1' }), 'fundacion')
  assert.equal(vistaCuenta({ ...base, role: 'tienda', organizationId: 'org-2' }), 'tienda')
  // Fundación o tienda sin organización no muestran datos de otra.
  assert.equal(vistaCuenta({ ...base, role: 'fundacion' }), 'sin-perfil')
  assert.equal(vistaCuenta({ ...base, role: 'tienda' }), 'sin-perfil')
})

const cobroRegistrado: MiCobro = {
  configurada: true,
  estado: 'registrada',
  titular_nombre: 'Titular de prueba',
  clabe_ultimos4: '0123',
  actualizado_en: '2026-12-10T12:00:00Z',
}

test('cuenta registrada muestra solo la terminación y aclara el alcance del registro', () => {
  assert.deepEqual(vistaCobro(cobroRegistrado), {
    titulo: 'Cuenta de cobro registrada · terminación 0123',
    texto: 'Registrada significa que hay una cuenta guardada, no que los pagos ya estén garantizados.',
    advertencia: false,
  })
})

test('no inventa una terminación ni muestra datos que no sean cuatro dígitos', () => {
  for (const clabe_ultimos4 of [null, '', '123', '12345', 'abcd', ' 0123', '0123\n', '012345678901234567']) {
    const vista = vistaCobro({ ...cobroRegistrado, clabe_ultimos4 })
    assert.equal(vista.titulo, 'Cuenta de cobro registrada')
    assert.doesNotMatch(JSON.stringify(vista), /terminación|012345678901234567/)
  }
})

test('sin cuenta explica el impedimento de recibir pagos y el registro en sesión', () => {
  assert.deepEqual(vistaCobro({ ...cobroRegistrado, configurada: false, estado: 'sin_cuenta', clabe_ultimos4: null }), {
    titulo: 'Sin cuenta de cobro: aún no puedes recibir pagos',
    texto: 'Tu cuenta de cobro la registra el equipo contigo en una sesión. No envíes tu clave de pey por chat ni por esta pantalla.',
    advertencia: true,
  })
})

test('cuenta inhabilitada avisa aunque exista una cuenta guardada', () => {
  assert.deepEqual(vistaCobro({ ...cobroRegistrado, estado: 'inhabilitada' }), {
    titulo: 'Cuenta de cobro inhabilitada',
    texto: 'Tu tienda no puede recibir pagos mientras la cuenta de cobro esté inhabilitada.',
    advertencia: true,
  })
})

test('los avisos de Pedidos se reservan a cuenta faltante o inhabilitada', () => {
  assert.equal(vistaCobro(cobroRegistrado).advertencia, false)
  assert.equal(vistaCobro({ ...cobroRegistrado, estado: 'sin_cuenta' }).advertencia, true)
  assert.equal(vistaCobro({ ...cobroRegistrado, estado: 'inhabilitada' }).advertencia, true)
  assert.equal(vistaCobro(null).advertencia, false)
  assert.equal(vistaCobro(undefined).advertencia, false)
})

test('carga y error de consulta son estados neutros sin asumir que falta la cuenta', () => {
  assert.deepEqual(vistaCobro(null), {
    titulo: 'Cuenta de cobro', texto: 'Consultando tu cuenta de cobro…', advertencia: false,
  })
  assert.deepEqual(vistaCobro(undefined), {
    titulo: 'Cuenta de cobro', texto: 'No pudimos consultar el estado de tu cuenta de cobro en este momento.', advertencia: false,
  })
})

test('los tres estados excluyen RFC, titular y datos internos de la conexión de pago', () => {
  const datos = {
    ...cobroRegistrado,
    rfc: 'RFC_PRIVADO',
    conexion_pago: 'CONEXION_PRIVADA',
    cuenta_pey_id: 'ID_INTERNO',
  }
  for (const estado of ['registrada', 'sin_cuenta', 'inhabilitada'] as const) {
    const texto = JSON.stringify(vistaCobro({ ...datos, estado }))
    assert.doesNotMatch(texto, /RFC|CONEXION_PRIVADA|ID_INTERNO|Titular de prueba|2026-12-10|lista para cobrar/i)
  }
})
