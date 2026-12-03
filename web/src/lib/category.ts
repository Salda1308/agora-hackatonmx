// AGO-76 (bloque D): una sola función de clasificación de solicitudes.
// Antes había dos que se contradecían (`categoryFor` en features/requests/data.ts y
// `categoryFrom` en features/feed/presentation.ts). Esta las reemplaza en todas las
// pantallas: Inicio, Solicitudes, panel de la fundación y pantalla de la tienda.
//
// Reglas de orden: lo específico antes que lo general. "Alimentos" es el resultado por
// defecto, así que va al final. Cada patrón usa límites de palabra (\b) para que, por
// ejemplo, "aguacate" no caiga en Agua. La categoría no se guarda en la base (fuera de
// alcance del ticket): se calcula a partir del texto de la solicitud y sus artículos.

export type Category =
  | 'Agua'
  | 'Higiene'
  | 'Alimentos'
  | 'Herramientas'
  | 'Escolar'
  | 'Abrigo'
  | 'Salud'

export const CATEGORIES: Category[] = [
  'Agua',
  'Alimentos',
  'Higiene',
  'Salud',
  'Abrigo',
  'Escolar',
  'Herramientas',
]

// Cada regla: la categoría y el patrón que la dispara. Se evalúan en orden; gana la
// primera que coincide. Los \b evitan que una palabra más larga arrastre a otra
// (p. ej. "aguacate" no es "agua", "saludable" no entra por el acento de "salud").
const RULES: { category: Category; pattern: RegExp }[] = [
  // Salud: insumos de higiene y cuidado personal que no son medicamento. Va antes que
  // Alimentos para que un cepillo o un shampoo no cuenten como despensa.
  { category: 'Salud', pattern: /\b(cepill\w*|pasta\s+dental|dent[ií]frico|shampoo|champ[uú]|jab[oó]n|toalla\s+(h[ií]giénica|femenina)|pa[ñn]al\w*|botiqu[ií]n\w*|gasa\w*|vend\w*|cubrebocas|term[oó]metro|alcohol|desinfectante)\b/i },
  // Abrigo: ropa y cobijas para el frío. Antes que Alimentos por el mismo motivo.
  { category: 'Abrigo', pattern: /\b(cobij\w*|cobertor\w*|manta\w*|frazada\w*|abrigo\w*|chamarra\w*|su[eé]ter\w*|su[eé]ter|chaleco\w*|bufand\w*|gorro\w*|guante\w*\s+de\s+lana|ropa\s+(de\s+)?(abrigo|invierno)|calcet\w*|sleeping\w*|edred[oó]n\w*)\b/i },
  // Agua: solo agua de beber y su envase, no palabras que la contienen.
  { category: 'Agua', pattern: /\b(agua|garraf[oó]n\w*|garrafa\w*)\b/i },
  // Higiene del hogar y limpieza (distinta del cuidado personal, que es Salud).
  { category: 'Higiene', pattern: /\b(higiene|detergente\w*|cloro|limpiador\w*|escob\w*|trapeador\w*|papel\s+higi[eé]nico|servilleta\w*)\b/i },
  // Herramientas y material de trabajo.
  { category: 'Herramientas', pattern: /\b(herramienta\w*|pala\w*|pico\w*|martillo\w*|guante\w*|carretilla\w*|clavo\w*|cuerda\w*)\b/i },
  // Material escolar.
  { category: 'Escolar', pattern: /\b(escolar\w*|cuaderno\w*|l[aá]piz|l[aá]pices|libreta\w*|mochila\w*|colore\w*|pluma\w*|crayon\w*|[uú]tiles)\b/i },
]

/**
 * Clasifica una solicitud a partir de un texto: puede ser la lista de nombres de sus
 * artículos (unidos por espacio) o el título más la descripción. Devuelve la primera
 * categoría cuyo patrón coincide, o "Alimentos" si ninguno lo hace.
 */
export function categoryFor(text: unknown): Category {
  const value = typeof text === 'string' ? text : ''
  for (const rule of RULES) {
    if (rule.pattern.test(value)) return rule.category
  }
  return 'Alimentos'
}
