import { useCallback, useEffect, useState } from 'react'
import { cargarRecogidas } from './entregas-api'
import type { RecogidaFundacion } from './entregas-api'

/** Recogidas en tienda que la fundación aún debe confirmar con el código. Se consulta cada 10 s. */
export function useRecogidas() {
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
  const actualizar = useCallback(() => setIntento((n) => n + 1), [])
  const pendientes = (pedidos ?? []).filter((p) => p.estado !== 'entregado')
  return { cargando: pedidos === null && !error, error, pendientes, actualizar }
}
