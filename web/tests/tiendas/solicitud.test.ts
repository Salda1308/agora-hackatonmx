import assert from 'node:assert/strict'
import { test } from 'node:test'
import { portadaDe } from '../../src/screens/tiendas/directorio.ts'
import {
  borradorDe, buscarArticulos, cambiarCantidad, elegidosDe, etiquetaUnidades, guardarBorrador, hayErrores,
  ilustracionDe, limpiarBorrador, MAX_UNIDADES, puedePublicar, totalCentavos, totalUnidades, validarImagen, validarPaso,
} from '../../src/screens/tiendas/solicitud.ts'

const catalogo = [
  { id: 'a', nombre: 'Arroz 1 kg', descripcion: null, precio_centavos: 3200 },
  { id: 'b', nombre: 'Garrafón de agua', descripcion: 'Purificada', precio_centavos: 4500 },
  { id: 'c', nombre: 'Leche 1 L', descripcion: null, precio_centavos: 2800 },
]

test('el carrito suma, resta y nunca baja de 0 ni pasa del máximo', () => {
  let c = cambiarCantidad({}, 'a', 1)
  assert.deepEqual(c, { a: 1 })
  c = cambiarCantidad(c, 'a', 2)
  assert.deepEqual(c, { a: 3 })
  c = cambiarCantidad(c, 'a', -10)
  assert.deepEqual(c, {})
  assert.deepEqual(cambiarCantidad({}, 'a', -1), {})
  assert.equal(cambiarCantidad({ a: MAX_UNIDADES }, 'a', 1).a, MAX_UNIDADES)
})

test('cambiar una cantidad no modifica el objeto original ni las otras líneas', () => {
  const original = { a: 1, b: 2 }
  const siguiente = cambiarCantidad(original, 'a', 1)
  assert.deepEqual(original, { a: 1, b: 2 })
  assert.deepEqual(siguiente, { a: 2, b: 2 })
  assert.deepEqual(cambiarCantidad(original, 'a', -1), { b: 2 })
})

test('los elegidos siguen el orden del catálogo e ignoran artículos que ya no existen', () => {
  const elegidos = elegidosDe(catalogo, { c: 2, a: 1, fantasma: 5, b: 0 })
  assert.deepEqual(elegidos.map((a) => [a.id, a.cantidad]), [['a', 1], ['c', 2]])
})

test('unidades y total en centavos', () => {
  const elegidos = elegidosDe(catalogo, { a: 2, b: 1 })
  assert.equal(totalUnidades(elegidos), 3)
  assert.equal(totalCentavos(elegidos), 2 * 3200 + 4500)
  assert.equal(totalCentavos([]), 0)
  assert.equal(etiquetaUnidades(1), '1 artículo')
  assert.equal(etiquetaUnidades(3), '3 artículos')
})

test('paso 2: sin artículos no se puede continuar', () => {
  const base = { cantidades: {}, catalogo, titulo: '', descripcion: '' }
  assert.equal(hayErrores(validarPaso(2, base)), true)
  assert.ok(validarPaso(2, base).articulos)
  assert.equal(hayErrores(validarPaso(2, { ...base, cantidades: { a: 1 } })), false)
  // Una cantidad de un artículo que ya no está en el catálogo no cuenta.
  assert.equal(hayErrores(validarPaso(2, { ...base, cantidades: { fantasma: 3 } })), true)
})

test('paso 3: título obligatorio, límites de texto y error de imagen', () => {
  const base = { cantidades: { a: 1 }, catalogo, titulo: 'Despensa', descripcion: '' }
  assert.equal(hayErrores(validarPaso(3, base)), false)
  assert.ok(validarPaso(3, { ...base, titulo: '   ' }).titulo)
  assert.ok(validarPaso(3, { ...base, titulo: 'x'.repeat(201) }).titulo)
  assert.equal(validarPaso(3, { ...base, titulo: 'x'.repeat(200) }).titulo, undefined)
  assert.ok(validarPaso(3, { ...base, descripcion: 'y'.repeat(1001) }).descripcion)
  assert.equal(validarPaso(3, { ...base, errorImagen: 'Elige JPG, PNG o WebP de hasta 5 MB.' }).imagen, 'Elige JPG, PNG o WebP de hasta 5 MB.')
})

test('paso 4 repite las reglas de los pasos anteriores', () => {
  const ok = { cantidades: { a: 1 }, catalogo, titulo: 'Despensa', descripcion: 'Para diciembre' }
  assert.equal(hayErrores(validarPaso(4, ok)), false)
  assert.equal(hayErrores(validarPaso(4, { ...ok, cantidades: {} })), true)
  assert.equal(hayErrores(validarPaso(4, { ...ok, titulo: '' })), true)
})

test('la imagen solo admite JPG, PNG o WebP de hasta 5 MB', () => {
  assert.equal(validarImagen({ size: 1024, type: 'image/png' }), null)
  assert.equal(validarImagen({ size: 5 * 1024 * 1024, type: 'image/webp' }), null)
  assert.ok(validarImagen({ size: 5 * 1024 * 1024 + 1, type: 'image/jpeg' }))
  assert.ok(validarImagen({ size: 10, type: 'image/gif' }))
  assert.ok(validarImagen({ size: 10, type: 'application/pdf' }))
})

test('solo publica una fundación verificada y no suspendida', () => {
  assert.equal(puedePublicar({ verificada: true, suspendida: false }), true)
  assert.equal(puedePublicar({ verificada: false, suspendida: false }), false)
  assert.equal(puedePublicar({ verificada: true, suspendida: true }), false)
})

test('la ilustración sale del tema del nombre y, sin tema, no hay ilustración', () => {
  assert.equal(ilustracionDe('Garrafón de agua (ejemplo)'), '/illustrations/agua.svg')
  assert.equal(ilustracionDe('Paquete de pañales adulto'), '/illustrations/higiene.svg')
  assert.equal(ilustracionDe('Arroz 1 kg'), '/illustrations/alimentos.svg')
  assert.equal(ilustracionDe('Cuaderno profesional'), '/illustrations/escolar.svg')
  assert.equal(ilustracionDe('Pieza rara'), null)
})

test('buscar artículos ignora acentos y mayúsculas y mira nombre y descripción', () => {
  assert.deepEqual(buscarArticulos(catalogo, 'GARRAFON').map((a) => a.id), ['b'])
  assert.deepEqual(buscarArticulos(catalogo, 'purificada').map((a) => a.id), ['b'])
  assert.equal(buscarArticulos(catalogo, '  ').length, 3)
  assert.equal(buscarArticulos(catalogo, 'zzz').length, 0)
})

test('el borrador se conserva por tienda y cuenta, y cambiar de tienda o de cuenta lo descarta', () => {
  limpiarBorrador()
  assert.equal(borradorDe('org1', 't1'), null)
  guardarBorrador({ organizacionId: 'org1', tiendaId: 't1', cantidades: { a: 2 }, titulo: 'x', descripcion: '', imagen: null })
  assert.deepEqual(borradorDe('org1', 't1')?.cantidades, { a: 2 })
  assert.equal(borradorDe('org1', 't2'), null)
  assert.equal(borradorDe('org2', 't1'), null)
  limpiarBorrador()
  assert.equal(borradorDe('org1', 't1'), null)
})

test('la portada de una tienda es estable y usa un tono e ilustración válidos', () => {
  const a = portadaDe('Tienda La Esquina')
  assert.deepEqual(portadaDe('Tienda La Esquina'), a)
  assert.deepEqual(portadaDe('  tienda la esquina '), a)
  assert.match(a.arte, /^\/illustrations\/(agua|alimentos|escolar|herramientas|higiene)\.svg$/)
  assert.ok(['rojo', 'amarillo', 'lima', 'azul'].includes(a.tono))
})
