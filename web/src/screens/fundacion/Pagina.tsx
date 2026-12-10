import type { ReactNode } from 'react'
import { Button } from '../../components/ui/Button'
import { IconBack } from '../../components/ui/icons'
import './fundacion.css'

/** Pantalla de las secciones de la fundación: ancho de lectura, marca arriba y atrás opcional. */
export function Pagina({ children, ancho = 'lista', atras }: {
  children: ReactNode
  ancho?: 'lista' | 'ancha' | 'amplia'
  atras?: string
}) {
  return (
    <main className={`screen fnd-screen fnd-screen--${ancho}`}>
      <div className="screen__body screen__body--top">
        <div className="topbar">
          {atras ? <Button variant="ghost" href={atras} icon={<IconBack />}>Atrás</Button> : <span className="brand brand--ink">Ágora</span>}
        </div>
        {children}
      </div>
    </main>
  )
}

/** Título de la pantalla con su texto de apoyo y, a la derecha, su única acción principal. */
export function Encabezado({ titulo, descripcion, accion }: { titulo: string; descripcion?: ReactNode; accion?: ReactNode }) {
  return (
    <header className="fnd-head">
      <div className="fnd-head__text">
        <h1 className="page-title">{titulo}</h1>
        {descripcion ? <p className="page-lead">{descripcion}</p> : null}
      </div>
      {accion ? <div className="fnd-head__action">{accion}</div> : null}
    </header>
  )
}
