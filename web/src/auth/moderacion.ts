import { supabase } from '../lib/supabase'

export const rutaModeracion = '#/moderacion'

export async function tieneAccesoModeracion(): Promise<boolean> {
  if (!supabase) return false
  try {
    const { data, error } = await supabase.rpc('moderacion_acceso')
    return !error && data === true
  } catch {
    return false
  }
}
