import { supabase } from '../../lib/supabase'
export interface RecogidaFundacion {
  id: string
  estado: 'preparando' | 'listo' | 'recogido' | 'entregado'
  solicitud_titulo: string
  tienda_nombre: string
  tienda_direccion: string | null
  codigo_recogida: string | null
  bloqueada: boolean
}
export async function cargarRecogidas(): Promise<RecogidaFundacion[]> {
  if (!supabase) throw new Error('El servicio no está configurado.')
  const { data, error } = await supabase.rpc('recogidas_de_mi_fundacion')
  if (error) throw error
  return data ?? []
}
