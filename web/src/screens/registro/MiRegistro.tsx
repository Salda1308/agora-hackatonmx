import { useEffect, useState } from 'react'
import type { MiSolicitudAlta } from '../../auth/alta-api'
import { registroPaths } from '../../auth/registro-routes'
import { roleLabels, roleNavigation } from '../../auth/roles'
import type { OrganizationRole, ProfileRole } from '../../auth/roles'
import { useSession } from '../../auth/useSession'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { CocoLoading } from '../../components/ui/CocoLoading'
import { EmptyState } from '../../components/ui/EmptyState'
import { paths } from '../../lib/router'
import { CabeceraAcceso, EstadoSesion, Pantalla } from './comun'
import { alta, useMiSolicitud } from './datos'

/** `#/registro`: sin sesión invita a crear cuenta; con sesión sin perfil, elegir rol o ver la solicitud. */
export function MiRegistro() {
  return <EstadoSesion><Contenido /></EstadoSesion>
}

function Contenido() {
  const { status, user, role, retry } = useSession()
  const sinPerfil = status === 'ready' && user && role === 'comprador'
  const lectura = useMiSolicitud(sinPerfil ? user.id : null)
  // Tras la aprobación: recargar el perfil y, si ya existe, ir al panel del rol.
  const [pidioPanel, setPidioPanel] = useState(false)
  useEffect(() => {
    if (pidioPanel && status === 'ready' && role && role !== 'comprador') window.location.hash = `#${roleNavigation[role][0].path}`
  }, [pidioPanel, status, role])
  const entrarAlPanel = () => {
    setPidioPanel(true)
    void retry()
  }

  if (status === 'loading') return <Pantalla><CocoLoading title={pidioPanel ? 'Activando tu acceso…' : 'Cargando sesión…'} size={88} /></Pantalla>
  if (!user) return <Bienvenida />
  if (role && role !== 'comprador') return <ConAcceso rol={role} />
  if (lectura.carga === 'cargando') return <Pantalla><CocoLoading title="Buscando tu solicitud…" size={88} /></Pantalla>
  if (lectura.carga === 'error') {
    return (
      <Pantalla>
        <EmptyState title="No pudimos ver tu solicitud" description={lectura.error}
          action={<div className="reg-actions"><Button variant="ink" block onClick={lectura.recargar}>Reintentar</Button></div>} />
      </Pantalla>
    )
  }
  if (!lectura.solicitud) return <ElegirRol onDonanteConfirmado={retry} />
  return <EstadoSolicitud solicitud={lectura.solicitud} onEntrar={entrarAlPanel} sinPerfil={pidioPanel} onDonanteConfirmado={retry} />
}

const opciones: ReadonlyArray<{ rol: OrganizationRole; titulo: string; texto: string }> = [
  { rol: 'fundacion', titulo: 'Fundación', texto: 'Albergue, asilo, refugio o colectivo que pide insumos para su gente.' },
  { rol: 'tienda', titulo: 'Tienda', texto: 'Negocio que recibe pedidos pagados y los prepara para recoger.' },
]

function Bienvenida() {
  return (
    <Pantalla>
      <CabeceraAcceso titulo="Súmate a Ágora" texto="Las fundaciones y tiendas necesitan una cuenta revisada por el equipo." />
      <div className="reg-stack">
        <Button size="lg" block href={registroPaths.crearCuenta}>Crear cuenta</Button>
        <Button variant="outline" size="lg" block href={registroPaths.entrar}>Ya tengo cuenta, entrar</Button>
      </div>
      <div className="reg-links"><a href={paths.home}>Explorar solicitudes</a></div>
    </Pantalla>
  )
}

function ConAcceso({ rol }: { rol: ProfileRole }) {
  const esDonante = rol === 'donante'
  return (
    <Pantalla>
      <EmptyState pose="pulgar-arriba" title={`Tu cuenta es de ${roleLabels[rol].toLowerCase()}`}
        description={esDonante ? 'Tu cuenta ya fue confirmada como donante y no puede cambiar a fundación o tienda.' : 'Ya tienes acceso a tu panel.'}
        action={<div className="reg-actions"><Button variant="ink" block href={`#${roleNavigation[rol][0].path}`}>{esDonante ? 'Ir al inicio' : 'Ir a mi panel'}</Button></div>} />
    </Pantalla>
  )
}

function useElegirDonante(onDonanteConfirmado?: () => Promise<void>) {
  const [confirmando, setConfirmando] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)

  const elegirDonante = async () => {
    if (confirmando) return
    setConfirmando(true)
    setFallo(null)
    try {
      await alta.confirmarRolDonante()
      if (onDonanteConfirmado) await onDonanteConfirmado()
      window.location.hash = paths.home
    } catch (err) {
      setFallo(err instanceof Error ? err.message : 'No pudimos activar tu cuenta de donante. Vuelve a intentar.')
    } finally {
      setConfirmando(false)
    }
  }
  return { confirmando, fallo, elegirDonante }
}

export function ElegirRol({ onDonanteConfirmado }: { onDonanteConfirmado?: () => Promise<void> }) {
  const { confirmando, fallo, elegirDonante } = useElegirDonante(onDonanteConfirmado)

  return (
    <Pantalla ancha>
      <CabeceraAcceso titulo="¿Qué quieres ser?" texto="Elige ahora cómo usarás Ágora. Si eliges donante, después no podrás cambiar esta cuenta a fundación o tienda." />
      <ul className="reg-roles">
        {opciones.map((o) => (
          <li key={o.rol}>
            <Card href={registroPaths.registroRol(o.rol)} className="reg-role">
              <span className="reg-role__title">{o.titulo}</span>
              <span className="reg-role__text">{o.texto}</span>
            </Card>
          </li>
        ))}
        <li>
          <button type="button" className="ui-card ui-card--surface ui-card--pad-md ui-card--link reg-role"
            style={{ width: '100%', textAlign: 'left', font: 'inherit', color: 'inherit' }}
            disabled={confirmando} onClick={() => void elegirDonante()}>
            <span className="reg-role__title">{confirmando ? 'Activando cuenta de donante…' : 'Solo quiero donar'}</span>
            <span className="reg-role__text">Activa tu cuenta confirmada para donar, inscribirte a jornadas y ver tus comprobantes.</span>
          </button>
        </li>
      </ul>
      {fallo ? <p className="reg-error" role="alert">{fallo}</p> : null}
    </Pantalla>
  )
}

const titulos = {
  pendiente: 'Tu solicitud está en revisión',
  aprobada: '¡Tu solicitud fue aprobada!',
  rechazada: 'Tu solicitud no fue aprobada',
} as const

const etiquetasEstado = { pendiente: 'En revisión', aprobada: 'Aprobada', rechazada: 'Rechazada' } as const

function fecha(iso: string | null) {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null
    : d.toLocaleString('es-MX', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'America/Mexico_City' })
}

function EstadoSolicitud({ solicitud, onEntrar, sinPerfil, onDonanteConfirmado }: {
  solicitud: MiSolicitudAlta
  onEntrar: () => void
  sinPerfil: boolean
  onDonanteConfirmado?: () => Promise<void>
}) {
  const { confirmando, fallo, elegirDonante } = useElegirDonante(onDonanteConfirmado)
  const { signOut } = useSession()
  return (
    <Pantalla ancha>
      <Card className="reg-status">
        <div className="reg-status__head">
          <span className="reg-badge" data-estado={solicitud.estado}>{etiquetasEstado[solicitud.estado]}</span>
          <span className="reg-muted">{roleLabels[solicitud.rol]}</span>
        </div>
        <h1 className="reg-status__title">{titulos[solicitud.estado]}</h1>
        <dl className="reg-dl">
          {solicitud.org_nombre ? <><dt>Nombre</dt><dd>{solicitud.org_nombre}</dd></> : null}
          {fecha(solicitud.creada_en) ? <><dt>Enviada</dt><dd>{fecha(solicitud.creada_en)}</dd></> : null}
          {solicitud.estado !== 'pendiente' && fecha(solicitud.resuelta_en) ? <><dt>Revisada</dt><dd>{fecha(solicitud.resuelta_en)}</dd></> : null}
        </dl>
      </Card>

      {solicitud.estado === 'pendiente' ? (
        <div className="reg-note" role="status">
          <p><strong>El equipo revisará tus datos a mano.</strong></p>
          <p className="reg-muted">No se publica nada a tu nombre hasta que aprobemos la solicitud. Cuando quede validada podrás entrar a tu panel. Esta página se actualiza sola.</p>
        </div>
      ) : null}

      {solicitud.estado === 'aprobada' ? (
        <div className="reg-stack">
          {solicitud.rol === 'tienda' ? (
            <div className="reg-note">
              <p className="reg-muted">Para recibir cobros, el equipo configurará la cuenta de cobro de tu tienda y te avisará.</p>
            </div>
          ) : null}
          <Button size="lg" block onClick={onEntrar}>Entrar a mi panel</Button>
          {sinPerfil ? <p className="reg-muted" role="status">Tu acceso aún se está activando. Espera unos segundos y vuelve a intentar.</p> : null}
        </div>
      ) : null}

      {solicitud.estado === 'rechazada' ? (
        <div className="reg-stack">
          <div className="reg-note">
            <p><strong>Motivo del equipo</strong></p>
            <p>{solicitud.motivo ?? 'El equipo no dejó un motivo.'}</p>
          </div>
          <p className="reg-muted">Si aún tienes intentos, puedes corregir tus datos y enviarla otra vez.</p>
          <Button size="lg" block href={registroPaths.registroRol(solicitud.rol)}>Corregir y enviar de nuevo</Button>
          <p className="reg-muted reg-center">
            ¿Era otro rol?{' '}
            {opciones.filter((o) => o.rol !== solicitud.rol).map((o, i) => (
              <span key={o.rol}>{i > 0 ? ' o ' : ''}<a href={registroPaths.registroRol(o.rol)}>{o.titulo}</a></span>
            ))}
          </p>
          <Button variant="outline" size="lg" block disabled={confirmando} onClick={() => void elegirDonante()}>
            {confirmando ? 'Activando cuenta de donante…' : 'Solo quiero donar'}
          </Button>
          {fallo ? <p className="reg-error" role="alert">{fallo}</p> : null}
        </div>
      ) : null}

      {solicitud.estado === 'pendiente'
        ? <div className="reg-actions"><Button variant="ghost" block onClick={() => void signOut().catch(() => {})}>Cerrar sesión</Button></div>
        : <div className="reg-links"><a href={paths.home}>Ir al inicio</a></div>}
    </Pantalla>
  )
}
