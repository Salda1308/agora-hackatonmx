import { useEffect, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Chip } from '../../components/ui/Chip'
import { cargarRecogidas } from './entregas-api'
import type { RecogidaFundacion } from './entregas-api'

/** Recogidas en tienda que la fundación aún debe confirmar con el código. */
export function Recepciones() {
  const [pedidos, setPedidos] = useState<RecogidaFundacion[] | null>(null)
  const [error, setError] = useState(false)
  const [intento, setIntento] = useState(0)
  useEffect(() => {
    let vigente = true
    const leer = () => cargarRecogidas().then((p) => {
      if (vigente) { setPedidos(p); setError(false) }
    }).catch(() => { if (vigente) { setPedidos((anterior) => anterior ?? []); setError(true) } })
    void leer()
    const timer = window.setInterval(() => void leer(), 10000)
    return () => { vigente = false; window.clearInterval(timer) }
  }, [intento])
  const pendientes = (pedidos ?? []).filter((p) => p.estado !== 'entregado')
  return (
    <section className="fnd-section" aria-labelledby="fnd-recogidas">
      <header className="fnd-section__head">
        <div>
          <h2 id="fnd-recogidas">Recogidas por confirmar</h2>
          <p className="fnd-section__lead">Muestra el código en la tienda; la tienda lo teclea para confirmar.</p>
        </div>
        <Button variant="outline" className="fnd-btn-sm" onClick={() => setIntento((n) => n + 1)}>Actualizar</Button>
      </header>
      {error ? <p className="fnd-error" role="alert">No se pudieron consultar las recogidas.</p> : null}
      {pedidos === null && !error ? <p className="fnd-empty">Consultando recogidas…</p>
        : pendientes.length === 0 ? <p className="fnd-empty">No tienes recogidas pendientes.</p>
        : <ul className="fnd-rows">
          {pendientes.map((p) => (
            <li key={p.id} className="fnd-row">
              <div className="fnd-row__main">
                <h3 className="fnd-row__title">{p.solicitud_titulo}</h3>
                <p className="fnd-row__meta">{p.tienda_nombre}{p.tienda_direccion ? ` · ${p.tienda_direccion}` : ''}</p>
              </div>
              <div className="fnd-row__side">
                {p.codigo_recogida
                  ? <span className="fnd-code" aria-label={`Código de recogida ${p.codigo_recogida}`}>{p.codigo_recogida}</span>
                  : p.bloqueada
                    ? <><Chip tone="red">Código bloqueado</Chip><span className="fnd-row__detail">Contacta al equipo de Ágora.</span></>
                    : <Chip tone="yellow">En preparación</Chip>}
              </div>
            </li>
          ))}
        </ul>}
    </section>
  )
}
