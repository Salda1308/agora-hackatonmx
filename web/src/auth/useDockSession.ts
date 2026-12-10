import { useEffect, useState } from 'react'
import { tieneAccesoModeracion } from './moderacion'
import type { Role } from './roles'
import { useSession } from './useSession'

export interface Resuelto { userId: string; role: Role; moderador: boolean }

/**
 * Rol y equipo de moderación de la sesión, sin parpadeo: mientras el estado se recarga
 * (eventos de Auth) o se consulta moderación, se conserva lo último resuelto del mismo usuario.
 */
export function useDockSession(): Resuelto | null {
  const { status, user, role, demoEnabled } = useSession()
  const userId = user?.id
  const [moderadorDe, setModeradorDe] = useState<{ userId: string; acceso: boolean } | null>(null)
  const [ultimo, setUltimo] = useState<Resuelto | null>(null)
  useEffect(() => {
    let vigente = true
    // Igual que SessionControls: la sesión demo no tiene equipo de moderación.
    if (!userId || status !== 'ready' || demoEnabled) return
    void tieneAccesoModeracion().then((acceso) => { if (vigente) setModeradorDe({ userId, acceso }) })
    return () => { vigente = false }
  }, [userId, status, demoEnabled])
  const moderador = demoEnabled ? false : moderadorDe && moderadorDe.userId === userId ? moderadorDe.acceso : null
  const listo = userId && status === 'ready' && role && moderador !== null ? { userId, role, moderador } : null
  if (listo && (ultimo?.userId !== listo.userId || ultimo.role !== listo.role || ultimo.moderador !== listo.moderador)) setUltimo(listo)
  return listo ?? (ultimo && ultimo.userId === userId ? ultimo : null)
}
