// AGO-76 (bloque D): una sola función de clasificación de solicitudes.
// Antes había dos que se contradecían (`categoryFor` en features/requests/data.ts y
// `categoryFrom` en features/feed/presentation.ts). Esta las reemplaza en todas las
// pantallas: Inicio, Solicitudes, panel de la fundación y pantalla de la tienda.
//
// Reglas de orden: lo específico antes que lo general. "Alimentos" es el resultado por
// defecto, así que va al final. Cada patrón usa límites de palabra (\b) para que, por
// ejemplo, "aguacate" no caiga en Agua. La categoría no se guarda en la base (fuera de
// alcance del ticket): se calcula sumando las unidades de sus artículos.

export type Category =
  | 'Agua'
  | 'Higiene'
  | 'Alimentos'
  | 'Herramientas'
  | 'Escolar'
  | 'Abrigo'

export const CATEGORIES: Category[] = [
  'Agua',
  'Alimentos',
  'Higiene',
  'Abrigo',
  'Escolar',
  'Herramientas',
]

// Cada regla: la categoría y el patrón que la dispara. Se evalúan en orden; gana la
// primera que coincide. Los \b evitan que una palabra más larga arrastre a otra
// (por ejemplo, "aguacate" no es "agua").
const RULES: { category: Category; pattern: RegExp }[] = [
  // Cuidado personal y limpieza comparten Higiene; no existe categoría Salud.
  { category: 'Higiene', pattern: /\b(cepill\w*|pasta\s+dental|dent[ií]frico|shampoo|champ[uú]|jab[oó]n|toalla\s+(h[ií]giénica|femenina)|pa[ñn]al\w*|desinfectante)\b/i },
  // Abrigo: ropa y cobijas para el frío. Antes que Alimentos por el mismo motivo.
  { category: 'Abrigo', pattern: /\b(cobij\w*|cobertor\w*|manta\w*|frazada\w*|abrigo\w*|chamarra\w*|su[eé]ter\w*|su[eé]ter|chaleco\w*|bufand\w*|gorro\w*|guante\w*\s+de\s+lana|ropa\s+(de\s+)?(abrigo|invierno)|calcet\w*|sleeping\w*|edred[oó]n\w*)\b/i },
  // Agua: solo agua de beber y su envase, no palabras que la contienen.
  { category: 'Agua', pattern: /\b(agua|garraf[oó]n\w*|garrafa\w*)\b/i },
  // Higiene del hogar y limpieza.
  { category: 'Higiene', pattern: /\b(higiene|detergente\w*|cloro|limpiador\w*|escob\w*|trapeador\w*|papel\s+higi[eé]nico|servilleta\w*)\b/i },
  // Herramientas y material de trabajo.
  { category: 'Herramientas', pattern: /\b(herramienta\w*|pala\w*|pico\w*|martillo\w*|guante\w*|carretilla\w*|clavo\w*|cuerda\w*)\b/i },
  // Material escolar.
  { category: 'Escolar', pattern: /\b(escolar\w*|cuaderno\w*|l[aá]piz|l[aá]pices|libreta\w*|mochila\w*|colore\w*|pluma\w*|crayon\w*|[uú]tiles)\b/i },
]

export type CategoryItem = { nombre: string; cantidad: number }

function categoryForText(value: string): Category {
  for (const rule of RULES) {
    if (rule.pattern.test(value)) return rule.category
  }
  return 'Alimentos'
}

/** Suma unidades solicitadas por categoría. Los empates siguen el orden de filtros. */
export function categoryFor(value: unknown): Category {
  if (!Array.isArray(value)) return categoryForText(typeof value === 'string' ? value : '')
  const totals = new Map<Category, number>()
  for (const item of value) {
    if (!item || typeof item.nombre !== 'string' || typeof item.cantidad !== 'number'
        || !Number.isFinite(item.cantidad) || item.cantidad <= 0) continue
    const category = categoryForText(item.nombre)
    totals.set(category, (totals.get(category) ?? 0) + item.cantidad)
  }
  let winner: Category = 'Alimentos'
  let units = 0
  for (const category of CATEGORIES) {
    const total = totals.get(category) ?? 0
    if (total > units) { winner = category; units = total }
  }
  return winner
}
