import { supabase } from '../../lib/supabase'
import type { TiendaPublica } from './directorio.ts'

/** Tiendas verificadas y activas. La RLS ya lo exige; el filtro lo deja explícito. */
export async function cargarDirectorioTiendas(): Promise<TiendaPublica[]> {
  if (!supabase) throw new Error('El servicio no está configurado.')
  const { data, error } = await supabase
    .from('organizaciones')
    .select('id, nombre, slug, descripcion, direccion_publica, logo_url, es_ejemplo')
    .eq('tipo', 'tienda')
    .eq('verificada', true)
    .eq('suspendida', false)
    .order('nombre')
  if (error) throw error
  return (data ?? []) as TiendaPublica[]
}
