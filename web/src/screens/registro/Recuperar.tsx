import { useState } from 'react'
import { validarContrasena, validarCorreo } from '../../auth/alta-validacion'
import { urlDeRegreso } from '../../auth/cuenta'
import { useSession } from '../../auth/useSession'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { CabeceraAcceso, Campo, CaptchaCaja, Pantalla } from './comun'
import { cuenta } from './datos'

export function Recuperar({ restablecer }: { restablecer: boolean }) {
  const { user, signOut } = useSession()
  const [correo, setCorreo] = useState('')
  const [clave, setClave] = useState('')
  const [confirmacion, setConfirmacion] = useState('')
  const [captcha, setCaptcha] = useState('')
  const [revision, setRevision] = useState(0)
  const [aviso, setAviso] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [listo, setListo] = useState(false)

  const titulo = restablecer ? 'Restablecer contraseña' : 'Recuperar contraseña'
  const lead = restablecer
    ? 'Elige una contraseña nueva para tu cuenta.'
    : 'Escribe tu correo y te enviaremos un enlace para elegir una contraseña nueva.'

  return (
    <Pantalla>
      <CabeceraAcceso titulo={titulo} texto={listo || (restablecer && !user) ? undefined : lead} />
      {listo ? (
        <p className="reg-note" role="status">
          {restablecer ? 'Contraseña guardada. Vuelve a entrar.' : 'Si el correo tiene cuenta, recibirá un enlace. Revisa spam y espera unos minutos.'}
        </p>
      ) : restablecer && !user ? (
        <p className="reg-note">Necesitas abrir un enlace de recuperación vigente. Solicita uno nuevo.</p>
      ) : (
        <Card>
          <form className="reg-form" aria-busy={ocupado} onSubmit={(e) => {
            e.preventDefault()
            if (ocupado) return
            const error = restablecer ? validarContrasena(clave) ?? (clave === confirmacion ? null : 'Las contraseñas no coinciden.') : validarCorreo(correo)
            if (error) { setAviso(error); return }
            if (!restablecer && !captcha) { setAviso('Completa la verificación antiabuso.'); return }
            setOcupado(true)
            setAviso('')
            void (async () => {
              try {
                if (restablecer) { await cuenta.cambiarContrasena(clave); setClave(''); setConfirmacion(''); await signOut() }
                else await cuenta.recuperar(correo, urlDeRegreso(window.location), captcha)
                setListo(true)
              } catch (err) { setAviso(err instanceof Error ? err.message : 'No se pudo completar.') }
              finally { setOcupado(false); setCaptcha(''); setRevision((n) => n + 1) }
            })()
          }}>
            {restablecer ? (
              <>
                <Campo etiqueta="Nueva contraseña" pista="Mínimo 10 caracteres.">
                  {(props) => <input {...props} type="password" autoComplete="new-password" value={clave} onChange={(e) => setClave(e.target.value)} minLength={10} required />}
                </Campo>
                <Campo etiqueta="Repetir contraseña">
                  {(props) => <input {...props} type="password" autoComplete="new-password" value={confirmacion} onChange={(e) => setConfirmacion(e.target.value)} minLength={10} required />}
                </Campo>
              </>
            ) : (
              <>
                <Campo etiqueta="Correo">
                  {(props) => <input {...props} type="email" inputMode="email" autoComplete="email" value={correo} onChange={(e) => setCorreo(e.target.value)} required />}
                </Campo>
                <CaptchaCaja revision={revision} onToken={setCaptcha} />
              </>
            )}
            {aviso ? <p className="reg-error" role="alert">{aviso}</p> : null}
            <Button type="submit" size="lg" block disabled={ocupado}>
              {restablecer ? 'Guardar contraseña' : 'Enviar enlace'}
            </Button>
          </form>
        </Card>
      )}
      <div className="reg-links">
        <a href="#/recuperar">Solicitar otro enlace</a>
        <a href="#/entrar">Volver a entrar</a>
        <a href="#/">Explorar Ágora</a>
      </div>
    </Pantalla>
  )
}
