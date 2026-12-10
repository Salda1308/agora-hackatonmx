import assert from 'node:assert/strict'
import { test } from 'node:test'
import { paths, parseHash } from '../../src/lib/router.ts'
import { vistaCuenta } from '../../src/screens/cuenta/vista.ts'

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
  assert.equal(vistaCuenta({ ...base, role: 'fundacion', organizationId: 'org-1' }), 'fundacion')
  assert.equal(vistaCuenta({ ...base, role: 'tienda', organizationId: 'org-2' }), 'tienda')
  // Fundación o tienda sin organización no muestran datos de otra.
  assert.equal(vistaCuenta({ ...base, role: 'fundacion' }), 'sin-perfil')
  assert.equal(vistaCuenta({ ...base, role: 'tienda' }), 'sin-perfil')
})
