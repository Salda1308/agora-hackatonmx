import assert from 'node:assert/strict'
import { test } from 'node:test'
import { categoryFor, CATEGORIES, type Category } from '../../src/lib/category.ts'
import { requestCategory, categoryFrom } from '../../src/features/feed/presentation.ts'

// AGO-76 (bloque D): una sola función de clasificación. Estos casos usan nombres de
// artículos reales del seed (supabase/datos-ejemplo/aplicar.sql) y vigilan que no se
// vuelvan a clasificar mal: la ropa y la salud dejaron de aparecer como Alimentos.

test('artículos reales caen en su categoría correcta, no en Alimentos', () => {
  const casos: [string, Category][] = [
    ['Cobija matrimonial de polar', 'Abrigo'],
    ['Cepillo de dientes', 'Salud'],
    ['Pasta dental 100 ml', 'Salud'],
    ['Shampoo 750 ml', 'Salud'],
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

test('lo específico gana a lo general: cuidado personal es Salud, no Alimentos', () => {
  // Una despensa que además lleva un cepillo: el cepillo dispara Salud (regla específica
  // antes que la genérica de Alimentos).
  assert.equal(categoryFor('Despensa, arroz, frijol, cepillo de dientes'), 'Salud')
})

test('toda categoría declarada tiene al menos un artículo de ejemplo que la produce', () => {
  // Cada categoría del filtro debe poder mostrarse: un nombre representativo la genera.
  const ejemplos: Record<Category, string> = {
    Agua: 'Garrafón de agua',
    Alimentos: 'Arroz 1 kg',
    Higiene: 'Detergente líquido',
    Salud: 'Botiquín de primeros auxilios',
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

test('Inicio y Solicitudes clasifican la despensa real por sus artículos, aunque el título solo diga despensa', () => {
  const titulo = 'Despensa de noviembre para la Casa de la Abuela'
  const articulos = 'Arroz 1 kg (ejemplo) Paquete de pañales adulto (ejemplo)'
  const inicio = requestCategory({ titulo, texto: 'Preparamos tres comidas al día', extra: { categoria: articulos } })
  assert.equal(inicio, categoryFor(articulos))
  assert.equal(inicio, 'Salud')
  // El caso detecta la regresión: clasificar solo el título daría Alimentos.
  assert.notEqual(inicio, categoryFor(titulo))
})
