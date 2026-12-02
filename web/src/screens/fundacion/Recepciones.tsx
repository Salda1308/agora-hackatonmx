import { useEffect, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { cargarRecogidas } from './entregas-api'
import type { RecogidaFundacion } from './entregas-api'

export function Recepciones() {
  const [pedidos, setPedidos] = useState<RecogidaFundacion[]>([])
  const [error, setError] = useState(false)
  const [intento, setIntento] = useState(0)
  useEffect(() => {
    let vigente = true
    const leer = () => cargarRecogidas().then((p) => {
      if (vigente) { setPedidos(p); setError(false) }
    }).catch(() => { if (vigente) { setPedidos([]); setError(true) } })
    void leer()
    const timer = window.setInterval(() => void leer(), 10000)
    return () => { vigente = false; window.clearInterval(timer) }
  }, [intento])
  return <section className="stack" aria-label="Recogidas">
    <h2>Recogidas en tienda</h2>
    {error ? <p role="alert">No se pudieron consultar las recogidas.</p> : null}
    {pedidos.map((p) => <Card key={p.id}>
      <h3>{p.solicitud_titulo}</h3><p>{p.tienda_nombre} · {p.tienda_direccion}</p>
      {p.codigo_recogida ? <p>Muestra este código en la tienda: <strong>{p.codigo_recogida}</strong>. La tienda lo teclea para confirmar.</p>
        : <p>{p.bloqueada ? 'Código bloqueado. Contacta al equipo de Ágora.' : p.estado === 'entregado' ? 'Recogida confirmada' : 'En preparación'}</p>}
    </Card>)}
    <Button variant="ghost" onClick={() => setIntento((n) => n + 1)}>Actualizar recogidas</Button>
  </section>
}
