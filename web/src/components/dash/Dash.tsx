import type { ReactNode } from 'react'
import './dash.css'

/**
 * Vocabulario común de los tableros (fundación, tienda, moderación, donante).
 * Una pantalla = Panel (columna principal + riel lateral) con Hero, Seccion, Filtros, Lista y Fila.
 * Sin tarjetas anidadas: la lista es una sola superficie con separadores finos.
 */

/** Página de tablero: columna principal y, si hay `riel`, un panel lateral fijo en escritorio. */
export function Tablero({ children, riel, etiquetaRiel = 'Detalle' }: { children: ReactNode; riel?: ReactNode; etiquetaRiel?: string }) {
  return (
    <main className={`screen dash${riel ? ' dash--riel' : ''}`}>
      <div className="dash__main">{children}</div>
      {riel ? <aside className="dash__riel" aria-label={etiquetaRiel}>{riel}</aside> : null}
    </main>
  )
}

/** Banner de bienvenida: saludo, una frase de estado y la acción principal. */
export function Hero({ titulo, texto, accion, ilustracion, tono = 'rojo' }: {
  titulo: string
  texto?: ReactNode
  accion?: ReactNode
  ilustracion?: ReactNode
  tono?: 'rojo' | 'tinta' | 'amarillo'
}) {
  return (
    <section className={`dash-hero dash-hero--${tono}`} aria-labelledby="dash-hero-titulo">
      <div className="dash-hero__texto">
        <h1 id="dash-hero-titulo">{titulo}</h1>
        {texto ? <p>{texto}</p> : null}
        {accion ? <div className="dash-hero__accion">{accion}</div> : null}
      </div>
      {ilustracion ? <div className="dash-hero__arte" aria-hidden="true">{ilustracion}</div> : null}
    </section>
  )
}

/** Encabezado de sección con una acción corta a la derecha ("Ver todo"). */
export function Seccion({ id, titulo, nota, accion, children }: { id: string; titulo: string; nota?: ReactNode; accion?: ReactNode; children: ReactNode }) {
  return (
    <section className="dash-sec" aria-labelledby={id}>
      <header className="dash-sec__head">
        <div><h2 id={id}>{titulo}</h2>{nota ? <p>{nota}</p> : null}</div>
        {accion ? <div className="dash-sec__accion">{accion}</div> : null}
      </header>
      {children}
    </section>
  )
}

export interface OpcionFiltro { valor: string; etiqueta: string; cuenta?: number; icono?: ReactNode }

/** Filtros por categoría, en una fila que se desliza en móvil. */
export function Filtros({ opciones, valor, onCambio, etiqueta }: { opciones: OpcionFiltro[]; valor: string; onCambio: (valor: string) => void; etiqueta: string }) {
  return (
    <div className="dash-filtros" role="group" aria-label={etiqueta}>
      {opciones.map((o) => (
        <button key={o.valor} type="button" className="dash-filtro" aria-pressed={o.valor === valor} onClick={() => onCambio(o.valor)}>
          {o.icono ? <span className="dash-filtro__icono" aria-hidden="true">{o.icono}</span> : null}
          <span>{o.etiqueta}</span>
          {o.cuenta !== undefined ? <span className="dash-filtro__cuenta">{o.cuenta}</span> : null}
        </button>
      ))}
    </div>
  )
}

/** Una sola superficie con filas separadas por líneas finas. */
export function Lista({ children, vacio }: { children: ReactNode; vacio?: ReactNode }) {
  return <ul className="dash-lista">{children ?? vacio}</ul>
}

/** Fila: miniatura a la izquierda, título y datos al centro, estado y acción a la derecha. */
export function Fila({ miniatura, titulo, meta, estado, accion, href, extra }: {
  miniatura?: ReactNode
  titulo: ReactNode
  meta?: ReactNode
  estado?: ReactNode
  accion?: ReactNode
  href?: string
  extra?: ReactNode
}) {
  return (
    <li className="dash-fila">
      {miniatura ? <div className="dash-fila__mini" aria-hidden="true">{miniatura}</div> : null}
      <div className="dash-fila__cuerpo">
        <h3>{href ? <a href={href}>{titulo}</a> : titulo}</h3>
        {meta ? <p>{meta}</p> : null}
        {extra}
      </div>
      {estado || accion ? <div className="dash-fila__lado">{estado}{accion}</div> : null}
    </li>
  )
}

/** Cuadro de color con una inicial o ilustración: sustituye a la foto cuando no existe. */
export function Mosaico({ children, tono = 'amarillo' }: { children: ReactNode; tono?: 'rojo' | 'amarillo' | 'lima' | 'azul' | 'crema' }) {
  return <span className={`dash-mosaico dash-mosaico--${tono}`}>{children}</span>
}

/** Panel del riel lateral (resumen, carrito, pendientes). */
export function PanelRiel({ titulo, children, pie, tono = 'claro' }: { titulo: string; children: ReactNode; pie?: ReactNode; tono?: 'claro' | 'tinta' | 'rojo' }) {
  return (
    <section className={`dash-panel dash-panel--${tono}`}>
      <h2>{titulo}</h2>
      <div className="dash-panel__cuerpo">{children}</div>
      {pie ? <div className="dash-panel__pie">{pie}</div> : null}
    </section>
  )
}
