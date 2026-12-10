import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { validarCorreo } from '../../auth/alta-validacion'
import { errorDeRetorno, registroPaths } from '../../auth/registro-routes'
import { roleLabels, roleNavigation } from '../../auth/roles'
import { rutaModeracion, tieneAccesoModeracion } from '../../auth/moderacion'
import { useSession } from '../../auth/useSession'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { CocoLoading } from '../../components/ui/CocoLoading'
import { EmptyState } from '../../components/ui/EmptyState'
import { CabeceraAcceso, CampoContrasena, Campo, CaptchaCaja, EnlacesCuenta, EstadoSesion, Pantalla } from './comun'

export function Entrar() {
  return <EstadoSesion><FormularioEntrar /></EstadoSesion>
}

function FormularioEntrar() {
  const { user, role, status, signIn, signOut } = useSession()
  const [correo, setCorreo] = useState('')
  const [captcha,setCaptcha]=useState('')
  const [captchaRevision,setCaptchaRevision]=useState(0)
  const [contrasena, setContrasena] = useState('')
  const [errores, setErrores] = useState<{ correo?: string; contrasena?: string }>({})
  const [fallo, setFallo] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [moderadorId, setModeradorId] = useState<string | null>(null)
  const [consultadoId, setConsultadoId] = useState<string | null>(null)
  const enCurso = useRef(false)
  const userId = user?.id

  useEffect(() => {
    let vigente = true
    if (!userId || status !== 'ready') return
    void tieneAccesoModeracion().then((acceso) => {
      if (vigente) { setModeradorId(acceso ? userId : null); setConsultadoId(userId) }
    })
    return () => { vigente = false }
  }, [userId, status])

  if (user && status === 'ready' && role && !enviando) {
    if (consultadoId !== userId) return <Pantalla><CocoLoading title="Comprobando tu acceso…" /></Pantalla>
    const esModerador = moderadorId === userId
    const destino = esModerador ? rutaModeracion : role === 'comprador' ? '#/cuenta' : `#${roleNavigation[role][0].path}`
    return (
      <Pantalla>
        <EmptyState pose="saludando" title="Ya entraste"
          description={esModerador ? 'Tu cuenta tiene acceso al equipo de moderación.' : role === 'comprador' ? 'Revisa tu cuenta y tus solicitudes de alta.' : `Tu cuenta es de ${roleLabels[role].toLowerCase()}.`}
          action={<div className="reg-actions">
            <Button variant="ink" block href={destino}>{esModerador ? 'Ir a moderación' : role === 'comprador' ? 'Ir a mi cuenta' : 'Ir a mi panel'}</Button>
            <Button variant="ghost" block onClick={() => void signOut().catch(() => {})}>Cerrar sesión</Button>
          </div>} />
      </Pantalla>
    )
  }

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    if (enCurso.current) return
    const siguientes = {
      correo: validarCorreo(correo) ?? undefined,
      contrasena: contrasena ? undefined : 'Escribe tu contraseña.',
    }
    setErrores(siguientes)
    setFallo(null)
    if (siguientes.correo || siguientes.contrasena) return
    if(!captcha){setFallo('Completa la verificación antiabuso.');return}
    enCurso.current = true
    setEnviando(true)
    try {
      const perfil = await signIn(correo, contrasena, captcha)
      const moderador = await tieneAccesoModeracion()
      window.location.hash = moderador ? rutaModeracion : perfil ? `#${roleNavigation[perfil.rol][0].path}` : registroPaths.registro
    } catch (err) {
      setFallo(err instanceof Error ? err.message : 'No pudimos entrar. Vuelve a intentar.')
    } finally {
      setCaptcha('');setCaptchaRevision(n=>n+1)
      enCurso.current = false
      setEnviando(false)
    }
  }

  const retorno = errorDeRetorno(window.location.hash)
  return (
    <Pantalla portada modo="entrar">
      <CabeceraAcceso titulo="Qué bueno verte de nuevo" texto="Entra para continuar donde lo dejaste y seguir moviendo ayuda." alterno="crear" />
      {retorno ? <p className="reg-error" role="alert">{retorno}</p> : null}
      <Card>
        <div className="reg-auth__form-head"><span>Tu cuenta</span><h2>Iniciar sesión</h2><p>Ingresa con tu correo y contraseña.</p></div>
        <form className="reg-form" noValidate onSubmit={(e) => void enviar(e)} aria-busy={enviando}>
          <Campo etiqueta="Correo" error={errores.correo}>
            {(props) => <input {...props} type="email" inputMode="email" autoComplete="email" value={correo}
              onChange={(e) => setCorreo(e.target.value)} maxLength={254} required />}
          </Campo>
          <CampoContrasena valor={contrasena} onCambio={setContrasena} error={errores.contrasena} autoComplete="current-password" />
          <a className="reg-forgot" href="#/recuperar">Olvidé mi contraseña</a>
          <CaptchaCaja revision={captchaRevision} onToken={setCaptcha} />
          {fallo ? <p className="reg-error" role="alert">{fallo}</p> : null}
          <Button type="submit" variant="ink" size="lg" block disabled={enviando}>{enviando ? 'Entrando…' : 'Entrar'}</Button>
        </form>
      </Card>
      <EnlacesCuenta actual="entrar" />
    </Pantalla>
  )
}
