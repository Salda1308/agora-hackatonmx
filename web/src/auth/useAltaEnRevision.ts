import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { createAltaApi } from './alta-api'

const alta = createAltaApi(supabase)

/**
 * `true` si la cuenta sin perfil tiene una solicitud de alta pendiente; `null` mientras
 * se consulta. Se vuelve a consultar en cada cambio de pantalla, así un rechazo o una
 * aprobación liberan la navegación. Es UX: la base sigue decidiendo cada permiso.
 */
export function useAltaEnRevision(userId: string | null, pantalla: string): boolean | null {
  const [estado, setEstado] = useState<{ clave: string; pendiente: boolean } | null>(null)
  const clave = `${userId}:${pantalla}`
  useEffect(() => {
    if (!userId) return
    let vigente = true
    alta.miSolicitudAlta()
      .then((s) => { if (vigente) setEstado({ clave, pendiente: s?.estado === 'pendiente' }) })
      // Si la consulta falla no se bloquea la app; Mi registro muestra el error.
      .catch(() => { if (vigente) setEstado({ clave, pendiente: false }) })
    return () => { vigente = false }
  }, [userId, clave])
  if (!userId) return false
  if (estado?.clave === clave) return estado.pendiente
  // Mientras se vuelve a consultar se conserva lo último del mismo usuario, sin parpadeo.
  return estado && estado.clave.startsWith(`${userId}:`) ? estado.pendiente : null
}
