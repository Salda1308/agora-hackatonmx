import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DESCRIPCION_MAX, DIRECCION_MAX, NOMBRE_MAX, validarPerfilPublico } from '../../src/screens/organizacion/perfil-publico.ts'

const base = { nombre: 'Tienda La Esquina', descripcion: 'Abarrotes y despensas para fundaciones de la zona norte.', direccion: '' }

test('normaliza espacios y deja vacíos como null', () => {
  const r = validarPerfilPublico({ nombre: '  Tienda   La  Esquina ', descripcion: '  ', direccion: '\n' })
  assert.deepEqual(r, { ok: true, datos: { nombre: 'Tienda La Esquina', descripcion: null, direccion_publica: null } })
})

test('guarda la descripción corta de la tienda', () => {
  const r = validarPerfilPublico(base)
  assert.ok(r.ok)
  assert.equal(r.datos.descripcion, base.descripcion)
})

test('la descripción admite hasta el máximo y no más', () => {
  assert.ok(validarPerfilPublico({ ...base, descripcion: 'a'.repeat(DESCRIPCION_MAX) }).ok)
  const largo = validarPerfilPublico({ ...base, descripcion: 'a'.repeat(DESCRIPCION_MAX + 1) })
  assert.ok(!largo.ok && largo.errores.descripcion)
})

test('rechaza nombre corto o largo y dirección larga', () => {
  const corto = validarPerfilPublico({ ...base, nombre: ' a ' })
  assert.ok(!corto.ok && corto.errores.nombre)
  const largo = validarPerfilPublico({ ...base, nombre: 'a'.repeat(NOMBRE_MAX + 1), direccion: 'b'.repeat(DIRECCION_MAX + 1) })
  assert.ok(!largo.ok && largo.errores.nombre && largo.errores.direccion)
})
