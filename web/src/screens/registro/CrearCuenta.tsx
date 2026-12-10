import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { validarContrasena, validarCorreo } from '../../auth/alta-validacion'
import { urlDeRegreso } from '../../auth/cuenta'
import { registroPaths } from '../../auth/registro-routes'
import { useSession } from '../../auth/useSession'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { LegalLinks } from '../../components/LegalLinks'
import { Coco } from '../../components/ui/Coco'
import { EmptyState } from '../../components/ui/EmptyState'
import { CabeceraAcceso, CampoContrasena, Campo, CaptchaCaja, EnlacesCuenta, EstadoSesion, Pantalla } from './comun'
import { cuenta } from './datos'

const ESPERA_REENVIO_S = 60

export function CrearCuenta() {
  return <EstadoSesion><FormularioCrear /></EstadoSesion>
}

function FormularioCrear() {
  const { user, status } = useSession()
  const [correo, setCorreo] = useState('')
  const [captcha,setCaptcha]=useState('')
  const [captchaRevision,setCaptchaRevision]=useState(0)
  const [contrasena, setContrasena] = useState('')
  const [errores, setErrores] = useState<{ correo?: string; contrasena?: string }>({})
  const [fallo, setFallo] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const [enviadoA, setEnviadoA] = useState<string | null>(null)
  const enCurso = useRef(false)

  if (enviadoA) return <RevisaTuCorreo correo={enviadoA} />
  if (user && status === 'ready' && !enviando) {
    return (
      <Pantalla>
        <EmptyState pose="saludando" title="Ya tienes sesión" description="Sigue con tu solicitud de alta."
          action={<div className="reg-actions"><Button variant="ink" block href={registroPaths.registro}>Ir a mi solicitud</Button></div>} />
      </Pantalla>
    )
  }

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    if (enCurso.current) return
    const siguientes = {
      correo: validarCorreo(correo) ?? undefined,
      contrasena: validarContrasena(contrasena) ?? undefined,
    }
    setErrores(siguientes)
    setFallo(null)
    if (siguientes.correo || siguientes.contrasena) return
    if(!captcha){setFallo('Completa la verificación antiabuso.');return}
    enCurso.current = true
    setEnviando(true)
    try {
      const { confirmar } = await cuenta.crearCuenta(correo, contrasena, urlDeRegreso(window.location), captcha)
      if (confirmar) setEnviadoA(correo.trim().toLowerCase())
      else window.location.hash = registroPaths.registro
    } catch (err) {
      setFallo(err instanceof Error ? err.message : 'No pudimos crear la cuenta. Vuelve a intentar.')
    } finally {
      setCaptcha('');setCaptchaRevision(n=>n+1)
      enCurso.current = false
      setEnviando(false)
    }
  }

  return (
    <Pantalla portada modo="crear">
      <CabeceraAcceso titulo="Comencemos juntos" texto="Crea tu cuenta para donar, participar y seguir las causas. Si representas una organización, después podrás pedir su alta." alterno="entrar" />
      <Card>
        <div className="reg-auth__form-head"><span>Bienvenido a Ágora</span><h2>Crea tu cuenta</h2><p>Solo necesitamos tu correo y una contraseña. Tu nombre y foto se pueden añadir luego en Cuenta.</p></div>
        <form className="reg-form" noValidate onSubmit={(e) => void enviar(e)} aria-busy={enviando}>
          <Campo etiqueta="Correo" error={errores.correo} pista="Te enviaremos un enlace para confirmarlo.">
            {(props) => <input {...props} type="email" inputMode="email" autoComplete="email" value={correo}
              onChange={(e) => setCorreo(e.target.value)} maxLength={254} required />}
          </Campo>
          <CampoContrasena valor={contrasena} onCambio={setContrasena} error={errores.contrasena}
            autoComplete="new-password" conMedidor />
          <LegalLinks className="reg-muted" lead="Al crear tu cuenta, lees y aceptas el" />
          <CaptchaCaja revision={captchaRevision} onToken={setCaptcha} />
          {fallo ? <p className="reg-error" role="alert">{fallo}</p> : null}
          <Button type="submit" variant="ink" size="lg" block disabled={enviando}>
            {enviando ? 'Creando…' : 'Crear cuenta'}
          </Button>
        </form>
      </Card>
      <EnlacesCuenta actual="crear-cuenta" />
    </Pantalla>
  )
}

function RevisaTuCorreo({ correo }: { correo: string }) {
  const [captcha,setCaptcha]=useState('')
  const [captchaRevision,setCaptchaRevision]=useState(0)
  const [espera, setEspera] = useState(ESPERA_REENVIO_S)
  const [aviso, setAviso] = useState<{ tipo: 'ok' | 'error'; texto: string } | null>(null)
  const [enviando, setEnviando] = useState(false)

  useEffect(() => {
    if (espera <= 0) return
    const id = window.setTimeout(() => setEspera((s) => s - 1), 1000)
    return () => window.clearTimeout(id)
  }, [espera])

  const reenviar = async () => {
    if (!captcha) { setAviso({ tipo: 'error', texto: 'Completa la verificación antiabuso.' }); return }
    setEnviando(true)
    setAviso(null)
    try {
      await cuenta.reenviarConfirmacion(correo, urlDeRegreso(window.location), captcha)
      setAviso({ tipo: 'ok', texto: 'Listo. Si el correo es válido, te llegará otro enlace.' })
      setEspera(ESPERA_REENVIO_S)
    } catch (err) {
      setAviso({ tipo: 'error', texto: err instanceof Error ? err.message : 'No pudimos reenviar el correo.' })
    } finally {
      setEnviando(false);setCaptcha('');setCaptchaRevision(n=>n+1)
    }
  }

  return (
    <Pantalla>
      <div className="reg-stack reg-hero" role="status">
        <Coco size={120} pose="pulgar-arriba" animation="celebrate" />
        <h1 className="page-title">Revisa tu correo</h1>
        <p className="page-lead">
          Si <strong>{correo}</strong> es válido, te enviamos un enlace para confirmar tu cuenta. Ábrelo en este dispositivo para seguir con tu solicitud.
        </p>
      </div>
      <div className="reg-note">
        <p><strong>¿No llega?</strong></p>
        <p className="reg-muted">Busca en spam o promociones. Puede tardar unos minutos.</p>
      </div>
      <div className="reg-stack">
        <Button variant="ink" size="lg" block href={registroPaths.entrar}>Ya confirmé, entrar</Button>
        <CaptchaCaja revision={captchaRevision} onToken={setCaptcha} />
        <Button variant="outline" block disabled={enviando || espera > 0} onClick={() => void reenviar()}>
          {espera > 0 ? `Reenviar correo en ${espera} s` : enviando ? 'Reenviando…' : 'Reenviar correo'}
        </Button>
        {aviso ? <p className={aviso.tipo === 'error' ? 'reg-error' : 'reg-muted'} role={aviso.tipo === 'error' ? 'alert' : 'status'}>{aviso.texto}</p> : null}
        <a className="reg-center" href="#/">Explorar Ágora</a>
      </div>
    </Pantalla>
  )
}
