import assert from 'node:assert/strict'
import { test } from 'node:test'
import { descripcionDe, filtrarTiendas, SIN_DESCRIPCION } from '../../src/screens/tiendas/directorio.ts'

test('la descripción es la que escribió la tienda; sin ella, un texto neutro', () => {
  assert.equal(descripcionDe({ descripcion: '  Abarrotes de barrio.  ' }), 'Abarrotes de barrio.')
  for (const vacia of [null, '', '   ']) assert.equal(descripcionDe({ descripcion: vacia }), SIN_DESCRIPCION)
  assert.equal(SIN_DESCRIPCION, 'Esta tienda aún no ha agregado una descripción.')
})

const tiendas = [{ nombre: 'Panadería Ñandú' }, { nombre: 'Tienda La Esquina' }, { nombre: 'Súper Café' }]

test('la búsqueda ignora mayúsculas, acentos y espacios sobrantes', () => {
  assert.deepEqual(filtrarTiendas(tiendas, 'panaderia'), [tiendas[0]])
  assert.deepEqual(filtrarTiendas(tiendas, '  ESQUINA '), [tiendas[1]])
  assert.deepEqual(filtrarTiendas(tiendas, 'super'), [tiendas[2]])
  assert.deepEqual(filtrarTiendas(tiendas, 'ñandu'), [tiendas[0]])
})

test('una búsqueda vacía devuelve todas y sin coincidencias devuelve ninguna', () => {
  assert.equal(filtrarTiendas(tiendas, '').length, 3)
  assert.equal(filtrarTiendas(tiendas, '   ').length, 3)
  assert.equal(filtrarTiendas(tiendas, 'zzz').length, 0)
})
