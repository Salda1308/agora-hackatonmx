import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { tieneAccesoModeracion } from './moderacion'
import { useSession } from './useSession'

/**
 * Estado de la sesión frente al equipo de moderación:
 * - `no-aplica`: sin sesión, cuenta demo o cuenta que no es del equipo.
 * - `cargando`: se está comprobando la cuenta (solo la primera vez por usuario).
 * - `segundo-factor`: es del equipo y aún no pasó el TOTP (nivel aal1).
 * - `listo`: es del equipo y ya está en aal2.
 */
export type FaseEquipo = 'no-aplica' | 'cargando' | 'segundo-factor' | 'listo'

interface Resultado { userId: string; equipo: boolean; aal2: boolean }

export function useEquipo(): { fase: FaseEquipo; refrescar: () => void } {
  const { user, status, session, demoEnabled } = useSession()
  const userId = user?.id
  const token = session?.access_token
  const [resultado, setResultado] = useState<Resultado | null>(null)
  const [revision, setRevision] = useState(0)

  useEffect(() => {
    let vigente = true
    if (!userId || status !== 'ready' || demoEnabled || !supabase) return
    const cliente = supabase
    void (async () => {
      const equipo = await tieneAccesoModeracion()
      let aal2 = false
      if (equipo) {
        const { data } = await cliente.auth.mfa.getAuthenticatorAssuranceLevel()
        aal2 = data?.currentLevel === 'aal2'
      }
      if (vigente) setResultado({ userId, equipo, aal2 })
    })().catch(() => { if (vigente) setResultado({ userId, equipo: false, aal2: false }) })
    return () => { vigente = false }
  }, [userId, status, token, demoEnabled, revision])

  const refrescar = () => setRevision((n) => n + 1)
  if (!userId || demoEnabled || !supabase) return { fase: 'no-aplica', refrescar }
  if (!resultado || resultado.userId !== userId) return { fase: 'cargando', refrescar }
  if (!resultado.equipo) return { fase: 'no-aplica', refrescar }
  return { fase: resultado.aal2 ? 'listo' : 'segundo-factor', refrescar }
}
