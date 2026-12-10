import { useEffect, useState } from 'react'

/** Lectura con estados de carga, error y reintento; cada sección del panel falla por separado. */
export function useLectura<T>(cargar: () => Promise<T>, deps: unknown[]) {
  const [dato, setDato] = useState<T | undefined>(undefined)
  const [error, setError] = useState(false)
  const [intento, setIntento] = useState(0)
  useEffect(() => {
    let vigente = true
    setError(false)
    cargar()
      .then((d) => { if (vigente) setDato(d) })
      .catch(() => { if (vigente) setError(true) })
    return () => { vigente = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, intento])
  return { dato, error, reintentar: () => setIntento((n) => n + 1) }
}
