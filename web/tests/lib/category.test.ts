import assert from 'node:assert/strict'
import { test } from 'node:test'
import { categoryFor, CATEGORIES, type Category } from '../../src/lib/category.ts'
import { requestCategory, categoryFrom } from '../../src/features/feed/presentation.ts'

// AGO-76 (bloque D): una sola función de clasificación. Estos casos usan nombres de
// artículos reales del seed (supabase/datos-ejemplo/aplicar.sql) y vigilan que no se
// vuelvan a clasificar mal: la ropa y el cuidado personal dejaron de aparecer como Alimentos.

test('artículos reales caen en su categoría correcta, no en Alimentos', () => {
  const casos: [string, Category][] = [
    ['Cobija matrimonial de polar', 'Abrigo'],
    ['Cepillo de dientes', 'Higiene'],
    ['Pasta dental 100 ml', 'Higiene'],
    ['Shampoo 750 ml', 'Higiene'],
    ['Garrafón de agua 20 L', 'Agua'],
    ['Cuaderno profesional', 'Escolar'],
    ['Pala para jardín', 'Herramientas'],
    ['Detergente en polvo 1 kg', 'Higiene'],
    ['Despensa de verduras', 'Alimentos'],
    ['Leche entera 1 L', 'Alimentos'],
  ]
  for (const [nombre, esperada] of casos) {
    assert.equal(categoryFor(nombre), esperada, `"${nombre}" debería ser ${esperada}`)
  }
})

test('el límite de palabra evita falsos positivos', () => {
  // "aguacate" no es "agua": el \b lo separa.
  assert.equal(categoryFor('Aguacate maduro'), 'Alimentos')
  assert.equal(categoryFor('Caja de aguacates'), 'Alimentos')
})

test('lo específico gana a lo general: cuidado personal es Higiene, no Alimentos', () => {
  // Una despensa que además lleva un cepillo: el cepillo dispara Higiene (regla específica
  // antes que la genérica de Alimentos).
  assert.equal(categoryFor('Despensa, arroz, frijol, cepillo de dientes'), 'Higiene')
})

test('toda categoría declarada tiene al menos un artículo de ejemplo que la produce', () => {
  // Cada categoría del filtro debe poder mostrarse: un nombre representativo la genera.
  const ejemplos: Record<Category, string> = {
    Agua: 'Garrafón de agua',
    Alimentos: 'Arroz 1 kg',
    Higiene: 'Detergente líquido',
    Abrigo: 'Cobija de polar',
    Escolar: 'Cuaderno y lápiz',
    Herramientas: 'Martillo y clavos',
  }
  for (const categoria of CATEGORIES) {
    assert.equal(categoryFor(ejemplos[categoria]), categoria)
  }
})

test('las dos rutas (artículos y feed) devuelven lo mismo para la misma solicitud', () => {
  // categoryFrom (feed) ahora delega en categoryFor (artículos). Antes divergían: esta
  // prueba fija que no vuelvan a separarse. Textos como los que recibe cada ruta.
  const solicitudes = [
    'Cobijas para las noches de frío',
    'Cepillos de dientes para el albergue',
    'Jabón y shampoo para las abuelas',
    'Garrafones de agua para la jornada',
    'Despensa de noviembre para la Casa de la Abuela',
    'Útiles escolares para los niños',
  ]
  for (const texto of solicitudes) {
    assert.equal(categoryFrom(texto), categoryFor(texto), `las rutas difieren para "${texto}"`)
  }
})

test('la despensa real coincide en Inicio y Solicitudes por unidades, no por palabras del título', () => {
  const articulos = [
    { nombre: 'Arroz 1 kg (ejemplo)', cantidad: 20 },
    { nombre: 'Paquete de pañales adulto (ejemplo)', cantidad: 6 },
  ]
  const inicio = requestCategory({ titulo: 'Despensa de noviembre para la Casa de la Abuela', texto: 'Pañales e higiene', extra: { articulos } })
  assert.equal(inicio, categoryFor(articulos))
  assert.equal(inicio, 'Alimentos')
})

test('suma todas las líneas de una categoría; no cuenta líneas, precio ni prioridad de palabras', () => {
  const articulos = [
    { nombre: 'Shampoo', cantidad: 2 },
    { nombre: 'Arroz', cantidad: 3 },
    { nombre: 'Frijol', cantidad: 4 },
    { nombre: 'Cobija', cantidad: 6 },
  ]
  assert.equal(categoryFor(articulos), 'Alimentos')
  assert.equal(categoryFor([...articulos].reverse()), 'Alimentos')
  assert.equal(categoryFor([{ nombre: 'Arroz', cantidad: 1 }, { nombre: 'Pañales', cantidad: 10 }]), 'Higiene')
})

test('los empates usan el orden fijo de filtros y no el orden de artículos', () => {
  const articulos = [{ nombre: 'Arroz', cantidad: 4 }, { nombre: 'Cobija', cantidad: 4 }]
  assert.equal(categoryFor(articulos), 'Alimentos')
  assert.equal(categoryFor([...articulos].reverse()), 'Alimentos')
})

test('no hay Salud; las cantidades ausentes, negativas o no finitas no suman', () => {
  assert.ok(!CATEGORIES.some((category: string) => category === 'Salud'))
  assert.equal(categoryFor([{ nombre: 'Agua', cantidad: -5 }, { nombre: 'Cobija', cantidad: 2 }, null, { nombre: 'Agua', cantidad: Infinity }]), 'Abrigo')
  assert.equal(categoryFor([]), 'Alimentos')
})
