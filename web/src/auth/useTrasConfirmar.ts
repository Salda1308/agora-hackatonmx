import { supabase } from '../lib/supabase'
import { useEffect, useRef } from 'react'
import { esConfirmacionDeAlta, esRegresoDeProveedor, registroPaths } from './registro-routes.ts'
import { roleNavigation } from './roles.ts'
import { useSession } from './useSession.ts'

// Se lee al cargar el módulo, antes de que supabase-js limpie el hash de la URL.
const llegoDeRecuperacion = typeof window !== 'undefined' && new URLSearchParams(window.location.hash.replace(/^#/, '')).get('type') === 'recovery'
const llegoDeConfirmacion = typeof window !== 'undefined' && esConfirmacionDeAlta(window.location.hash)
const llegoDeGoogle = typeof window !== 'undefined' && esRegresoDeProveedor(window.location.hash)

/**
 * Tras confirmar el correo, la cuenta entra sola. Quien no tiene perfil va a su
 * solicitud de alta (elegir rol o estado); quien ya tiene rol, a su panel.
 */
export function useTrasConfirmar() {
  const { status, user, role } = useSession()
  useEffect(() => {
    const {data}=supabase?.auth.onAuthStateChange((event)=>{
      if(event==='PASSWORD_RECOVERY') window.location.hash='#/restablecer'
    }) ?? {data:null}
    return ()=>data?.subscription.unsubscribe()
  },[])
  const recuperar = useRef(llegoDeRecuperacion)
  useEffect(() => {
    if(recuperar.current && status==='ready' && user) {
      recuperar.current=false; window.location.hash='#/restablecer'
    }
  },[status,user])
  const pendiente = useRef(llegoDeConfirmacion)
  useEffect(() => {
    if (!pendiente.current || status !== 'ready' || !user || !role) return
    pendiente.current = false
    window.location.hash = role === 'comprador' ? registroPaths.registro : `#${roleNavigation[role][0].path}`
  }, [status, user, role])
  // Tras entrar con Google, Entrar muestra el destino correcto (panel, cuenta o moderación).
  const google = useRef(llegoDeGoogle)
  useEffect(() => {
    if (!google.current || status !== 'ready' || !user) return
    google.current = false
    window.location.hash = registroPaths.entrar
  }, [status, user])
}
