import assert from 'node:assert/strict'
import { test } from 'node:test'
import { avanceDe, categoriaDe, contarProximas, fraseDeEstado, esProxima, estadoVisible, ordenarJornadas, resumenSolicitudes } from '../../src/screens/fundacion/panel.ts'

const art = (cantidad: number, unidades_pagadas: number, precio_centavos = 1000) => ({ nombre: 'Arroz', cantidad, unidades_pagadas, precio_centavos })
const sol = (estado: 'borrador' | 'publicada' | 'cerrada' | 'cancelada', ...articulos: ReturnType<typeof art>[]) => ({ estado, solicitud_articulos: articulos })

test('avance suma unidades, pagadas y monto de todos los artículos', () => {
  assert.deepEqual(avanceDe(sol('publicada', art(4, 1, 500), art(2, 2, 1500))), { total: 6, pagadas: 3, monto: 5000 })
  assert.deepEqual(avanceDe(sol('publicada')), { total: 0, pagadas: 0, monto: 0 })
})

test('estado visible: abierta sin pagos, en curso con pagos, completa al cerrarse', () => {
  assert.equal(estadoVisible(sol('publicada', art(3, 0))), 'abierta')
  assert.equal(estadoVisible(sol('publicada', art(3, 1))), 'en-curso')
  assert.equal(estadoVisible(sol('cerrada', art(3, 3))), 'completa')
  assert.equal(estadoVisible(sol('borrador', art(3, 0))), 'borrador')
  assert.equal(estadoVisible(sol('cancelada', art(3, 1))), 'cancelada')
})

test('el resumen cuenta solo abiertas, en curso y completadas', () => {
  const r = resumenSolicitudes([sol('publicada', art(2, 0)), sol('publicada', art(2, 0)), sol('publicada', art(2, 1)),
    sol('cerrada', art(1, 1)), sol('borrador', art(1, 0)), sol('cancelada', art(1, 0))])
  assert.deepEqual(r, { abiertas: 2, enCurso: 1, completadas: 1 })
  assert.deepEqual(resumenSolicitudes([]), { abiertas: 0, enCurso: 0, completadas: 0 })
})

const ahora = Date.parse('2026-12-09T12:00:00Z')
const jornada = (id: string, inicia_en: string) => ({ id, inicia_en })

test('próximas: solo las que empiezan después de ahora', () => {
  assert.equal(esProxima(jornada('a', '2026-12-10T09:00:00Z'), ahora), true)
  assert.equal(esProxima(jornada('b', '2026-12-09T12:00:00Z'), ahora), false)
  assert.equal(contarProximas([jornada('a', '2026-12-10T09:00:00Z'), jornada('b', '2026-12-01T09:00:00Z')], ahora), 1)
})

test('las jornadas se ordenan con las próximas primero (la más cercana arriba) y luego las pasadas (la más reciente arriba)', () => {
  const orden = ordenarJornadas([
    jornada('pasada-vieja', '2026-11-01T09:00:00Z'), jornada('lejana', '2027-01-20T09:00:00Z'),
    jornada('pasada-reciente', '2026-12-05T09:00:00Z'), jornada('cercana', '2026-12-12T09:00:00Z'),
  ], ahora)
  assert.deepEqual(orden.map((j) => j.id), ['cercana', 'lejana', 'pasada-reciente', 'pasada-vieja'])
})

test('la frase del banner une lo pendiente con comas y una y', () => {
  assert.equal(fraseDeEstado({ abiertas: 2, recogidas: 1, porRevisar: 0 }), '2 solicitudes abiertas y 1 recogida por confirmar.')
  assert.equal(fraseDeEstado({ abiertas: 1, recogidas: 0, porRevisar: 0 }), '1 solicitud abierta.')
  assert.equal(fraseDeEstado({ abiertas: 3, recogidas: 2, porRevisar: 4 }), '3 solicitudes abiertas, 2 recogidas por confirmar y 4 inscripciones por revisar.')
  assert.equal(fraseDeEstado({ abiertas: 0, recogidas: 0, porRevisar: 1 }), '1 inscripción por revisar.')
  assert.match(fraseDeEstado({ abiertas: 0, recogidas: 0, porRevisar: 0 }), /^Todo al día/)
})

test('la ilustración de una solicitud sale de las palabras de su título y artículos', () => {
  assert.equal(categoriaDe('Despensa para el comedor', [{ nombre: 'Arroz', cantidad: 20 }]), 'alimentos')
  assert.equal(categoriaDe('Garrafones de agua'), 'agua')
  assert.equal(categoriaDe('Útiles', [{ nombre: 'Cuadernos', cantidad: 5 }]), 'escolar')
  assert.equal(categoriaDe('Kit', [{ nombre: 'Pasta dental', cantidad: 3 }]), 'higiene')
  assert.equal(categoriaDe('Reparación', [{ nombre: 'Martillo', cantidad: 1 }]), 'herramientas')
  assert.equal(categoriaDe('Algo distinto'), 'alimentos')
})
