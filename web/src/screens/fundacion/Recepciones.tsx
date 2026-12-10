import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Chip } from '../../components/ui/Chip'
import { IconBox } from '../../components/ui/icons'
import { Fila, Mosaico } from '../../components/dash/Dash'
import type { RecogidaFundacion } from './entregas-api'

/** Estado de la recogida y, cuando ya existe, el código que la fundación muestra en la tienda. */
export function EstadoRecogida({ recogida }: { recogida: RecogidaFundacion }) {
  if (recogida.codigo_recogida) {
    return <span className="pf-codigo" aria-label={`Código de recogida ${recogida.codigo_recogida}`}>{recogida.codigo_recogida}</span>
  }
  return recogida.bloqueada ? <Chip tone="red">Código bloqueado</Chip> : <Chip tone="yellow">En preparación</Chip>
}

/** Fila de una recogida por confirmar, con el mismo vocabulario que solicitudes y jornadas. */
export function FilaRecogida({ recogida }: { recogida: RecogidaFundacion }) {
  const lugar = `${recogida.tienda_nombre}${recogida.tienda_direccion ? ` · ${recogida.tienda_direccion}` : ''}`
  return (
    <Fila
      miniatura={<Mosaico tono="lima"><IconBox /></Mosaico>}
      titulo={recogida.solicitud_titulo}
      meta={<><span className="pf-tipo"><IconBox />Recogida</span>{lugar}</>}
      extra={recogida.bloqueada ? <p className="pf-nota">Contacta al equipo de Ágora para desbloquearla.</p> : null}
      estado={<EstadoRecogida recogida={recogida} />}
    />
  )
}

/** Pendiente compacto del riel: título, tienda y botón para mostrar el código sin salir del panel. */
export function PendienteRecogida({ recogida }: { recogida: RecogidaFundacion }) {
  const [visible, setVisible] = useState(false)
  const codigo = recogida.codigo_recogida
  return (
    <li className="pf-pendiente">
      <span className="pf-pendiente__icono" aria-hidden="true"><IconBox /></span>
      <div className="pf-pendiente__texto">
        <strong>{recogida.solicitud_titulo}</strong>
        <span>{recogida.tienda_nombre}</span>
        {visible && codigo ? <span className="pf-codigo" aria-label={`Código de recogida ${codigo}`}>{codigo}</span> : null}
      </div>
      {codigo ? (
        <Button variant="outline" className="fnd-btn-sm" aria-expanded={visible} onClick={() => setVisible((v) => !v)}>
          {visible ? 'Ocultar' : 'Ver código'}
        </Button>
      ) : recogida.bloqueada ? <Chip tone="red">Bloqueado</Chip> : <Chip tone="yellow">Preparando</Chip>}
    </li>
  )
}
