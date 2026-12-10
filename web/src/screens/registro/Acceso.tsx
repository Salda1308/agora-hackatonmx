import { registroPaths } from '../../auth/registro-routes'
import { FormularioCrear } from './CrearCuenta'
import { FormularioEntrar } from './Entrar'
import { EstadoSesion } from './comun'
import { Marco } from '../fundacion/Marco'

type Modo = 'entrar' | 'crear'

const mensajes: Record<Modo, { titulo: string; texto: string; enlace: string; destino: string }> = {
  entrar: { titulo: 'Qué bueno verte de nuevo', texto: 'Entra para continuar donde lo dejaste y seguir moviendo ayuda.', enlace: 'Crear una cuenta', destino: registroPaths.crearCuenta },
  crear: { titulo: 'Comencemos juntos', texto: 'Crea tu cuenta para donar, participar y seguir las causas. Si representas una organización, después podrás pedir su alta.', enlace: 'Ya tengo cuenta', destino: registroPaths.entrar },
}

/**
 * Entrar y crear cuenta comparten una sola tarjeta. Las dos rutas montan este mismo
 * componente, así que al cambiar de modo el panel de color se desliza en vez de recargar la pantalla.
 */
export function Acceso({ modo }: { modo: Modo }) {
  return (
    <Marco>
      <EstadoSesion>
        <div className={`reg-dual reg-dual--${modo}`}>
          <h1 className="visually-hidden">{modo === 'entrar' ? 'Iniciar sesión en Ágora' : 'Crear una cuenta en Ágora'}</h1>
          <section className="reg-dual__pane reg-dual__pane--entrar" aria-label="Iniciar sesión"><FormularioEntrar activo={modo === 'entrar'} /></section>
          <section className="reg-dual__pane reg-dual__pane--crear" aria-label="Crear cuenta"><FormularioCrear activo={modo === 'crear'} /></section>
          <aside className="reg-dual__overlay">
            {(Object.keys(mensajes) as Modo[]).map((clave) => (
              <div key={clave} className={`reg-dual__msg reg-dual__msg--${clave}`}>
                <span className="reg-auth__eyebrow">Tu espacio en Ágora</span>
                <p className="page-title" role="presentation">{mensajes[clave].titulo}</p>
                <p className="page-lead">{mensajes[clave].texto}</p>
                <a className="reg-auth__switch" href={mensajes[clave].destino} tabIndex={clave === modo ? undefined : -1}>{mensajes[clave].enlace} <span aria-hidden="true">↗</span></a>
              </div>
            ))}
          </aside>
        </div>
      </EstadoSesion>
    </Marco>
  )
}
