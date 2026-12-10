import { useId, useState } from 'react'
import type { ReactNode } from 'react'
import { Captcha } from '../../auth/Captcha'
import { urlDeRegreso } from '../../auth/cuenta'
import { LegalLinks } from '../../components/LegalLinks'
import { fuerzaContrasena } from '../../auth/alta-validacion'
import { registroPaths } from '../../auth/registro-routes'
import { useSession } from '../../auth/useSession'
import { Button } from '../../components/ui/Button'
import { EmptyState } from '../../components/ui/EmptyState'
import { paths } from '../../lib/router'
import { Marco } from '../fundacion/Marco'
import { cuenta } from './datos'

/** Marco de las pantallas de acceso y alta: una columna centrada, angosta para acceso y ancha para formularios largos. */
export function Pantalla({ children, ancha = false }: { children: ReactNode; ancha?: boolean }) {
  return (
    <Marco>
      <div className={['reg-auth', ancha ? 'reg-auth--ancha' : ''].filter(Boolean).join(' ')}>{children}</div>
    </Marco>
  )
}

/** Cabecera centrada de una pantalla de acceso. */
export function CabeceraAcceso({ titulo, texto, alterno }: { titulo: string; texto?: ReactNode; alterno?: 'entrar' | 'crear' }) {
  return (
    <header className="reg-auth__head">
      <span className="reg-auth__eyebrow">Tu espacio en Ágora</span>
      <h1 className="page-title">{titulo}</h1>
      {texto ? <p className="page-lead">{texto}</p> : null}
      {alterno ? <a className="reg-auth__switch" href={alterno === 'entrar' ? registroPaths.entrar : registroPaths.crearCuenta}>
        {alterno === 'entrar' ? 'Ya tengo cuenta' : 'Crear una cuenta'} <span aria-hidden="true">↗</span>
      </a> : null}
    </header>
  )
}

/** Verificación antiabuso centrada, con alto reservado para que el formulario no salte al cargarla. */
export function CaptchaCaja({ revision, onToken }: { revision: number; onToken: (token: string) => void }) {
  return <div className="reg-captcha"><Captcha key={revision} onToken={onToken} /></div>
}

/** Etiqueta, control, pista y error de un campo, con los atributos ARIA enlazados. */
export function Campo({ etiqueta, pista, error, children }: {
  etiqueta: string
  pista?: ReactNode
  error?: string
  children: (props: { id: string; 'aria-invalid': boolean; 'aria-describedby'?: string }) => ReactNode
}) {
  const id = useId()
  const descritoPor = [pista ? `${id}-pista` : '', error ? `${id}-error` : ''].filter(Boolean).join(' ') || undefined
  return (
    <div className="reg-field">
      <label htmlFor={id}>{etiqueta}</label>
      {children({ id, 'aria-invalid': Boolean(error), 'aria-describedby': descritoPor })}
      {pista ? <span id={`${id}-pista`} className="reg-field__hint">{pista}</span> : null}
      {error ? <p id={`${id}-error`} className="reg-field__error">{error}</p> : null}
    </div>
  )
}

/** Contraseña con botón para mostrarla. */
export function CampoContrasena({ valor, onCambio, error, autoComplete, pista, conMedidor = false }: {
  valor: string
  onCambio: (valor: string) => void
  error?: string
  autoComplete: 'current-password' | 'new-password'
  pista?: string
  conMedidor?: boolean
}) {
  const [ver, setVer] = useState(false)
  return (
    <Campo etiqueta="Contraseña" error={error} pista={pista}>
      {(props) => (
        <>
          <div className="reg-password">
            <input {...props} type={ver ? 'text' : 'password'} value={valor} autoComplete={autoComplete}
              onChange={(e) => onCambio(e.target.value)} maxLength={72} required />
            <Button variant="ghost" aria-pressed={ver} onClick={() => setVer((v) => !v)}>{ver ? 'Ocultar' : 'Mostrar'}</Button>
          </div>
          {conMedidor ? <Medidor contrasena={valor} /> : null}
        </>
      )}
    </Campo>
  )
}

const niveles = {
  corta: { nivel: 0, texto: 'Usa al menos 10 caracteres.' },
  debil: { nivel: 1, texto: 'Seguridad baja: agrega números, símbolos o más letras.' },
  buena: { nivel: 2, texto: 'Seguridad media.' },
  fuerte: { nivel: 3, texto: 'Seguridad alta.' },
} as const

function Medidor({ contrasena }: { contrasena: string }) {
  const { nivel, texto } = niveles[fuerzaContrasena(contrasena)]
  return (
    <div className="reg-meter-wrap">
      <div className="reg-meter" data-nivel={nivel} aria-hidden="true"><span /><span /><span /></div>
      <span className="reg-field__hint" aria-live="polite">{contrasena ? texto : 'Mínimo 10 caracteres.'}</span>
    </div>
  )
}

/** Sesión no disponible o con error: mismos estados que las áreas de rol. */
export function EstadoSesion({ children }: { children: ReactNode }) {
  const { authEnabled, status, error, retry, signOut } = useSession()
  if (!authEnabled) {
    return (
      <Pantalla>
        <EmptyState title="El acceso no está disponible" description="Puedes explorar las solicitudes. Para donar o inscribirte necesitas acceso a una cuenta confirmada."
          action={<Button variant="ink" href={paths.home}>Ir al inicio</Button>} />
      </Pantalla>
    )
  }
  if (status === 'error') {
    return (
      <Pantalla>
        <EmptyState title="No pudimos cargar tu sesión" description={error ?? undefined}
          action={<div className="reg-actions">
            <Button variant="ink" block onClick={() => void retry()}>Reintentar</Button>
            <Button variant="ghost" block onClick={() => void signOut().catch(() => {})}>Salir</Button>
          </div>} />
      </Pantalla>
    )
  }
  return children
}

export function EnlacesCuenta({ actual }: { actual: 'entrar' | 'crear-cuenta' }) {
  return (
    <div className="reg-links">
      {actual === 'entrar'
        ? <a href={registroPaths.crearCuenta}>¿No tienes cuenta? Crear cuenta</a>
        : <a href={registroPaths.entrar}>¿Ya tienes cuenta? Entrar</a>}
      <a href={paths.home}>Explorar Ágora</a>
    </div>
  )
}

/** Entrar o crear cuenta con Google. La cuenta nace como donante; el rol de organización se pide después. */
export function BotonGoogle() {
  const [fallo, setFallo] = useState<string | null>(null)
  const [enviando, setEnviando] = useState(false)
  const continuar = async () => {
    setFallo(null)
    setEnviando(true)
    try {
      await cuenta.entrarConGoogle(urlDeRegreso(window.location))
    } catch (err) {
      setFallo(err instanceof Error ? err.message : 'No pudimos abrir Google. Vuelve a intentar.')
      setEnviando(false)
    }
  }
  return (
    <div className="reg-google">
      <p className="reg-google__o" aria-hidden="true">o</p>
      <Button type="button" variant="outline" size="lg" block disabled={enviando} onClick={() => void continuar()}>
        {enviando ? 'Abriendo Google…' : 'Continuar con Google'}
      </Button>
      <LegalLinks className="reg-muted" lead="Al continuar con Google aceptas el" />
      {fallo ? <p className="reg-error" role="alert">{fallo}</p> : null}
    </div>
  )
}
