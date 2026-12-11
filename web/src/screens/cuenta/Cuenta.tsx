import { lazy, Suspense, useEffect, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { demoAccounts } from '../../auth/demo'
import { tieneAccesoModeracion } from '../../auth/moderacion'
import { categoriasFundacion } from '../../auth/alta-validacion'
import { registroPaths } from '../../auth/registro-routes'
import { roleLabels, roleNavigation } from '../../auth/roles'
import type { Role } from '../../auth/roles'
import { useSession } from '../../auth/useSession'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Chip, SampleBadge } from '../../components/ui/Chip'
import { Coco } from '../../components/ui/Coco'
import { CocoLoading } from '../../components/ui/CocoLoading'
import { EmptyState } from '../../components/ui/EmptyState'
import { OrganizationAvatar } from '../../components/ui/OrganizationAvatar'
import { paths } from '../../lib/router'
import { supabase } from '../../lib/supabase'
import { useMiSolicitud } from '../registro/datos'
import { cargarMiCobro } from '../tienda/api'
import { vistaCobro, vistaCuenta } from './vista'
import { BajaCuenta } from './BajaCuenta'
import { PerfilCuenta } from './PerfilCuenta'
import './cuenta.css'

const OrganizacionPage = lazy(() => import('../organizacion/OrganizacionPage'))

/**
 * `#/cuenta` (D8): identidad, acceso y baja de la cuenta. Fundación y tienda suman su página
 * pública como pestaña de la misma cuenta. La navegación entre pantallas vive en la barra.
 */
export default function Cuenta() {
  const { status, user, profile, role, organizationId, error, retry, signOut } = useSession()
  const vista = vistaCuenta({ status, hasUser: Boolean(user), role, organizationId })
  const [moderadorId, setModeradorId] = useState<string | null>(null)
  const [consultaId, setConsultaId] = useState<string | null>(null)
  const [pestana, setPestana] = useState<Pestana>('cuenta')
  const userId = user?.id
  useEffect(() => {
    let vigente = true
    if (!userId || status !== 'ready') return
    void tieneAccesoModeracion().then((acceso) => {
      if (vigente) { setModeradorId(acceso ? userId : null); setConsultaId(userId) }
    })
    return () => { vigente = false }
  }, [userId, status])
  const esModerador = Boolean(userId && moderadorId === userId)
  const esperandoEquipo = Boolean(userId && status === 'ready' && consultaId !== userId)
  const tipoOrg = (vista === 'fundacion' || vista === 'tienda') && organizationId && !esperandoEquipo && !esModerador ? vista : null
  const enPagina = tipoOrg !== null && pestana === 'pagina'

  const contenido = (
    <>
      {user && status === 'ready' && !esperandoEquipo ? <PerfilCuenta key={user.id} user={user} role={role} esModerador={esModerador} nombreInicial={profile?.nombre_visible ?? null} puedeEditarNombre={!!profile} /> : null}
      {vista === 'invitado' ? <Comprador /> : null}
      {vista === 'sin-perfil' && user && !esperandoEquipo && !esModerador ? <SinPerfil userId={user.id} /> : null}
      {tipoOrg && organizationId ? <Organizacion organizacionId={organizationId} tipo={tipoOrg} onEditar={() => setPestana('pagina')} /> : null}
      {tipoOrg === 'tienda' && user && organizationId ? <CobroCuenta key={`${user.id}:${organizationId}`} organizacionId={organizationId} /> : null}
      {user && !esperandoEquipo ? <>
        <Seccion titulo="Seguridad y acceso">
          <Card className="cta-account-actions">
            {esModerador ? <p>Para entrar al panel de moderación se verifica el código de tu app autenticadora.</p> : <p>Usa este identificador si necesitas pedir ayuda al equipo de Ágora.</p>}
            <details><summary>Identificador de cuenta</summary><code>{user.id}</code></details>
          </Card>
        </Seccion>
        {!esModerador ? <BajaCuenta /> : null}
        <Salir />
      </> : null}
    </>
  )

  return (
    <main className="screen">
      <div className="screen__body screen__body--top cta-page">
        <div className="topbar">
          <span className="brand brand--ink">Ágora</span>
        </div>
        <h1 className="page-title">Mi cuenta</h1>
        {vista === 'cargando' ? <CocoLoading title="Cargando tu cuenta…" size={88} /> : null}
        {vista === 'error' ? (
          <EmptyState
            title="No pudimos cargar tu sesión"
            description={error ?? undefined}
            action={
              <div className="wrap-row">
                <Button variant="ink" onClick={() => void retry()}>Reintentar</Button>
                <Button variant="outline" onClick={() => void signOut().catch(() => {})}>Salir</Button>
              </div>
            }
          />
        ) : null}
        {esperandoEquipo ? <CocoLoading title="Preparando tu cuenta…" size={72} /> : null}
        {tipoOrg ? <Pestanas tipo={tipoOrg} activa={pestana} onChange={setPestana} /> : null}
        {tipoOrg ? (
          <div className="cta-panel" role="tabpanel" id={`cta-panel-${pestana}`} aria-labelledby={`cta-tab-${pestana}`}>
            {enPagina ? <Suspense fallback={<CocoLoading title="Cargando tu página…" size={72} />}>
              <OrganizacionPage own embedded ownerRole={tipoOrg} />
            </Suspense> : contenido}
          </div>
        ) : <div className="cta-panel">{contenido}</div>}
      </div>
    </main>
  )
}

type Pestana = 'cuenta' | 'pagina'
const PESTANAS: Pestana[] = ['cuenta', 'pagina']

function Pestanas({ tipo, activa, onChange }: { tipo: 'fundacion' | 'tienda'; activa: Pestana; onChange: (p: Pestana) => void }) {
  const etiquetas: Record<Pestana, string> = { cuenta: 'Mi cuenta', pagina: tipo === 'tienda' ? 'Mi tienda' : 'Mi página pública' }
  function teclas(event: KeyboardEvent<HTMLDivElement>) {
    const i = PESTANAS.indexOf(activa)
    const destino = event.key === 'ArrowRight' ? PESTANAS[(i + 1) % PESTANAS.length]
      : event.key === 'ArrowLeft' ? PESTANAS[(i + PESTANAS.length - 1) % PESTANAS.length]
        : event.key === 'Home' ? PESTANAS[0] : event.key === 'End' ? PESTANAS[PESTANAS.length - 1] : null
    if (!destino) return
    event.preventDefault()
    onChange(destino)
    document.getElementById(`cta-tab-${destino}`)?.focus()
  }
  return (
    <div className="cta-tabs" role="tablist" aria-label="Secciones de tu cuenta" onKeyDown={teclas}>
      {PESTANAS.map((p) => (
        <button key={p} type="button" role="tab" id={`cta-tab-${p}`} className="cta-tab"
          aria-selected={activa === p} aria-controls={`cta-panel-${p}`} tabIndex={activa === p ? 0 : -1}
          onClick={() => onChange(p)}>
          {etiquetas[p]}
        </button>
      ))}
    </div>
  )
}

/** Lee una vez; `null` mientras carga, `undefined` si falló (la sección se omite). */
function useLectura<T>(leer: () => Promise<T>, deps: unknown[]) {
  const [valor, setValor] = useState<{ clave: string; dato: T | undefined } | null>(null)
  const clave = JSON.stringify(deps)
  useEffect(() => {
    let vigente = true
    leer()
      .then((dato) => vigente && setValor({ clave, dato }))
      .catch(() => vigente && setValor({ clave, dato: undefined }))
    return () => {
      vigente = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clave])
  return valor?.clave === clave ? valor.dato : null
}

function Seccion({ titulo, children, accion }: { titulo: string; children: ReactNode; accion?: ReactNode }) {
  return (
    <section className="cta-section" aria-label={titulo}>
      <div className="cta-section__head">
        <h2 className="section-title">{titulo}</h2>
        {accion}
      </div>
      {children}
    </section>
  )
}

function Salir() {
  const { signOut } = useSession()
  const [saliendo, setSaliendo] = useState(false)
  return (
    <div className="cta-signout">
      <Button variant="outline" block disabled={saliendo}
        onClick={() => {
          setSaliendo(true)
          void signOut().catch(() => {}).finally(() => setSaliendo(false))
        }}>
        {saliendo ? 'Saliendo…' : 'Cerrar sesión'}
      </Button>
    </div>
  )
}

/* Organización (fundación o tienda) */

interface OrgCuenta {
  id: string
  nombre: string
  categoria: string | null
  verificada: boolean
  suspendida: boolean
  logo_url: string | null
}

// "Miembros leen la propia" (RLS de T02): incluye categoría y estado.
async function cargarOrgCuenta(id: string): Promise<OrgCuenta> {
  if (!supabase) throw new Error('El servicio no está configurado.')
  const { data, error } = await supabase
    .from('organizaciones')
    .select('id, nombre, categoria, verificada, suspendida, logo_url')
    .eq('id', id)
    .single()
  if (error) throw error
  return data as OrgCuenta
}

function Organizacion({ organizacionId, tipo, onEditar }: { organizacionId: string; tipo: 'fundacion' | 'tienda'; onEditar: () => void }) {
  const org = useLectura(() => cargarOrgCuenta(organizacionId), [organizacionId])
  if (org === null) return <CocoLoading title="Cargando tu organización…" size={72} />
  if (org === undefined) return null
  const categoria = categoriasFundacion.find((c) => c.valor === org.categoria)?.etiqueta
  return (
    <Seccion titulo={tipo === 'tienda' ? 'Tu tienda' : 'Tu fundación'}>
      <Card className="cta-hero">
        <div className="cta-hero__row">
          <OrganizationAvatar name={org.nombre} src={org.logo_url} />
          <div className="cta-hero__copy">
            <h3 className="cta-hero__name">{org.nombre}</h3>
            <div className="wrap-row">
              <Chip tone="ink">{roleLabels[tipo]}</Chip>
              {org.suspendida ? <Chip tone="red">Suspendida</Chip>
                : org.verificada ? <Chip tone="lime">✓ Verificada</Chip> : <Chip tone="yellow">Verificación pendiente</Chip>}
              {categoria ? <Chip tone="outline">{categoria}</Chip> : null}
            </div>
          </div>
        </div>
        <Button variant="outline" onClick={onEditar}>{tipo === 'tienda' ? 'Editar mi tienda' : 'Editar mi página pública'}</Button>
      </Card>
    </Seccion>
  )
}

function CobroCuenta({ organizacionId }: { organizacionId: string }) {
  const cobro = useLectura(cargarMiCobro, [organizacionId])
  const vista = vistaCobro(cobro)
  return (
    <Seccion titulo="Cuenta de cobro">
      <Card className="cta-hero" tone={vista.advertencia ? 'yellow' : 'surface'} role="status">
        <strong>{vista.titulo}</strong>
        <p className="cta-muted">{vista.texto}</p>
      </Card>
    </Seccion>
  )
}

/* Comprador, invitado y alta */

function Invitacion() {
  return (
    <Seccion titulo="¿Fundación o tienda?">
      <Card className="cta-invite">
        <Coco size={72} pose="saludando" />
        <p>Crea una cuenta y solicita tu alta. El equipo de Ágora la revisa antes de publicar nada.</p>
        <div className="cta-shortcuts">
          {(['fundacion', 'tienda'] as const).map((r) => (
            <Button key={r} variant="outline" href={registroPaths.registroRol(r)}>{roleLabels[r]}</Button>
          ))}
        </div>
      </Card>
    </Seccion>
  )
}

function Comprador() {
  const { demoEnabled, authEnabled } = useSession()
  return (
    <>
      <Card className="cta-hero">
        <p>Para donar e inscribirte necesitas una cuenta con correo confirmado.</p>
        {authEnabled ? (
          <div className="cta-shortcuts">
            <Button href={registroPaths.entrar}>Entrar</Button>
            <Button variant="outline" href={registroPaths.crearCuenta}>Crear cuenta</Button>
          </div>
        ) : null}
      </Card>
      <Invitacion />
      {demoEnabled ? <AccesoDemo /> : null}
    </>
  )
}

function AccesoDemo() {
  const { signInDemo, loading } = useSession()
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const entrar = async (rol: Role) => {
    setOcupado(true)
    setFallo(null)
    try {
      await signInDemo(rol)
      window.location.hash = rol === 'comprador' ? paths.cuenta : `#${roleNavigation[rol][0].path}`
    } catch (e) {
      setFallo(e instanceof Error ? e.message : 'No se pudo entrar.')
    } finally {
      setOcupado(false)
    }
  }
  return (
    <Seccion titulo="Probar con una cuenta demo">
      <Card className="cta-invite">
        <SampleBadge />
        <div className="cta-shortcuts" role="group" aria-label="Entrar con un rol demo">
          {demoAccounts.map((a) => (
            <Button key={a.role} variant="outline" disabled={ocupado || loading} onClick={() => void entrar(a.role)}>
              {a.label}
            </Button>
          ))}
        </div>
        {fallo ? <p className="cta-error" role="alert">{fallo}</p> : null}
      </Card>
    </Seccion>
  )
}

const ETIQUETA_ALTA = { pendiente: 'En revisión', aprobada: 'Aprobada', rechazada: 'No aprobada' } as const

function SinPerfil({ userId }: { userId: string }) {
  const alta = useMiSolicitud(userId)
  const solicitud = alta.solicitud

  return (
    <>
      {alta.carga === 'cargando' ? <CocoLoading title="Consultando tu solicitud…" size={64} /> : null}
      {solicitud ? (
        // Resumen; el detalle y las acciones viven en #/registro (T23).
        <Seccion titulo="Tu solicitud de alta">
          <Card href={registroPaths.registro} className="cta-row" tone={solicitud.estado === 'rechazada' ? 'yellow' : 'surface'}>
            <div className="cta-row__copy">
              <strong>{roleLabels[solicitud.rol]}{solicitud.org_nombre ? ` · ${solicitud.org_nombre}` : ''}</strong>
              <span className="cta-muted">
                {solicitud.estado === 'pendiente' ? 'El equipo de Ágora la está revisando.'
                  : solicitud.estado === 'rechazada' ? 'Revisa el motivo y envíala de nuevo.'
                    : 'Lista. Vuelve a entrar para usar tu cuenta.'}
              </span>
            </div>
            <Chip tone={solicitud.estado === 'aprobada' ? 'lime' : solicitud.estado === 'rechazada' ? 'red' : 'yellow'}>
              {ETIQUETA_ALTA[solicitud.estado]}
            </Chip>
          </Card>
        </Seccion>
      ) : null}

      {alta.carga === 'listo' && !solicitud ? (
        <Seccion titulo="Termina de configurar tu cuenta">
          <Card className="cta-invite">
            <Coco size={72} pose="saludando" />
            <p>Elige ahora si quieres donar o solicitar tu alta como fundación o tienda.</p>
            <div className="cta-shortcuts">
              <Button variant="ink" href={registroPaths.registro}>Elegir tipo de cuenta</Button>
            </div>
          </Card>
        </Seccion>
      ) : null}
    </>
  )
}
