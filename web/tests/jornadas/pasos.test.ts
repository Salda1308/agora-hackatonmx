import assert from 'node:assert/strict'
import { test } from 'node:test'
import { coincide, contarPorFiltro, filtroInicial } from '../../src/screens/jornadas/inscripciones.ts'
import { jornadaInicial, primerPasoConError, validarPaso } from '../../src/screens/jornadas/pasos-jornada.ts'

const ahora = new Date('2026-12-10T12:00:00')
const completa = () => ({
  ...jornadaInicial(), titulo: 'Limpieza', descripcion: 'Limpiar el patio', ubicacion: 'Calle 1', fecha: '2026-12-20', requisitos: 'Ropa cómoda',
})

test('paso 1 pide título y descripción', () => {
  assert.deepEqual(Object.keys(validarPaso(1, jornadaInicial(), ahora)).sort(), ['descripcion', 'titulo'])
  assert.deepEqual(validarPaso(1, { ...jornadaInicial(), titulo: ' Hola ', descripcion: 'x' }, ahora), {})
})

test('paso 2 pide lugar y fecha futura, y que el fin sea después del inicio', () => {
  assert.deepEqual(Object.keys(validarPaso(2, jornadaInicial(), ahora)).sort(), ['fecha', 'ubicacion'])
  assert.equal(validarPaso(2, { ...completa(), fecha: '2026-12-01' }, ahora).fecha, 'Elige una fecha futura.')
  assert.equal(validarPaso(2, { ...completa(), inicio: '13:00', fin: '09:00' }, ahora).fin, 'La hora de fin debe ser después del inicio.')
  assert.deepEqual(validarPaso(2, completa(), ahora), {})
})

test('paso 3 acota los cupos de 1 a 500 y pide requisitos', () => {
  assert.ok(validarPaso(3, { ...completa(), cupos: 0 }, ahora).cupos)
  assert.ok(validarPaso(3, { ...completa(), cupos: 501 }, ahora).cupos)
  assert.ok(validarPaso(3, { ...completa(), cupos: Number.NaN }, ahora).cupos)
  assert.ok(validarPaso(3, { ...completa(), cupos: 2.5 }, ahora).cupos)
  assert.ok(validarPaso(3, { ...completa(), requisitos: '  ' }, ahora).requisitos)
  assert.deepEqual(validarPaso(3, { ...completa(), cupos: 500 }, ahora), {})
})

test('al publicar se vuelve al primer paso con errores', () => {
  assert.equal(primerPasoConError(completa(), ahora), null)
  assert.equal(primerPasoConError({ ...completa(), titulo: '' }, ahora), 1)
  assert.equal(primerPasoConError({ ...completa(), fecha: '' , requisitos: ''}, ahora), 2)
  assert.equal(primerPasoConError({ ...completa(), requisitos: '' }, ahora), 3)
})

test('filtros de inscripciones: aceptadas incluye asistencia; por revisar solo pendientes', () => {
  const i = (estado: 'pendiente' | 'confirmada' | 'rechazada' | 'asistio' | 'no_asistio') => ({ estado })
  const todas = [i('pendiente'), i('confirmada'), i('asistio'), i('no_asistio'), i('rechazada')]
  assert.deepEqual(contarPorFiltro(todas), { 'por-revisar': 1, aceptadas: 3, todas: 5 })
  assert.equal(coincide(i('rechazada'), 'aceptadas'), false)
  assert.equal(coincide(i('rechazada'), 'todas'), true)
  assert.equal(filtroInicial({ 'por-revisar': 2, aceptadas: 0, todas: 2 }), 'por-revisar')
  assert.equal(filtroInicial({ 'por-revisar': 0, aceptadas: 3, todas: 3 }), 'todas')
})
