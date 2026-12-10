import assert from 'node:assert/strict'
import test from 'node:test'
import { requiereSesion } from '../../src/auth/access-routes.ts'
import { parseHash } from '../../src/lib/router.ts'

test('el visitante solo abre landing y acceso; las rutas sociales y de cuenta exigen sesión', () => {
  for (const path of ['#/', '#/entrar', '#/crear-cuenta', '#/recuperar', '#/restablecer', '#/como-funciona']) {
    assert.equal(requiereSesion(parseHash(path)), false, path)
  }
  for (const path of ['#/solicitudes', '#/solicitudes/abc', '#/jornadas', '#/siguiendo', '#/cuenta', '#/panel', '#/moderacion', '#/fundacion', '#/registro']) {
    assert.equal(requiereSesion(parseHash(path)), true, path)
  }
})
