import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { registroPaths } from '../../auth/registro-routes'
import { useSession } from '../../auth/useSession'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Chip } from '../../components/ui/Chip'
import { CocoLoading } from '../../components/ui/CocoLoading'
import { EmptyState } from '../../components/ui/EmptyState'
import { Field, FormModal } from '../../components/ui/FormModal'
import { describe } from '../../components/ui/describe'
import { paths } from '../../lib/router'
import { supabase } from '../../lib/supabase'
import { Marco } from '../fundacion/Marco'
import {
  ModeracionError,
  createModeracionApi,
  esperaLarga,
  filtrarAltas,
  filtrarBloqueados,
  ordenarAltas,
  resumenModeracion,
  textoEspera,
  validarMotivo,
} from './api'
import type { AltaPendiente, ContactoAlta, CuentaBloqueada, FiltroAltas, ModeracionApi } from './api'
import './moderacion.css'

type VistaModeracion = 'resumen' | 'altas' | 'bloqueos'

interface DatosPanel {
  altas: AltaPendiente[]
  bloqueados: CuentaBloqueada[]
}

interface Aviso {
  tono: 'ok' | 'error'
  texto: string
  /** Página donde ocurrió la acción; `null` se muestra en cualquiera (fallos de carga). */
  vista: VistaModeracion | null
}

/** Lo que cada página necesita del panel: datos cargados y utilidades compartidas. */
interface ContextoVista {
  api: ModeracionApi
  datos: DatosPanel
  ocupado: boolean
  ejecutar: (tarea: () => Promise<void>) => Promise<void>
  avisar: (tono: 'ok' | 'error', texto: string) => void
  recargar: () => void
}

const CATEGORIAS: Record<string, string> = {
  albergue: 'Albergue',
  asilo: 'Asilo',
  refugio_animales: 'Refugio de animales',
  colectivo_busqueda: 'Colectivo de búsqueda',
}

const ENCABEZADOS: Record<VistaModeracion, { titulo: string; texto: string }> = {
  resumen: {
    titulo: 'Moderación',
    texto: 'Lo que necesita tu revisión ahora. Cada consulta de contacto y decisión queda registrada.',
  },
  altas: {
    titulo: 'Altas pendientes',
    texto: 'Fundaciones y tiendas que esperan aprobación. Consulta su contacto antes de decidir.',
  },
  bloqueos: {
    titulo: 'Cuentas bloqueadas',
    texto: 'Cuentas con la actividad suspendida. Puedes desbloquearlas o bloquear una nueva.',
  },
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fecha = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' })
const api = supabase ? createModeracionApi(supabase) : null

function plural(n: number, uno: string, varios: string) {
  return n === 1 ? `1 ${uno}` : `${n} ${varios}`
}

function categoriaDe(alta: AltaPendiente) {
  return alta.org_categoria ? CATEGORIAS[alta.org_categoria] ?? alta.org_categoria : 'Sin categoría'
}

function rolDe(alta: Pick<AltaPendiente, 'rol'>) {
  return alta.rol === 'tienda' ? 'Tienda' : 'Fundación'
}

export default function ModeracionArea({ vista }: { vista: VistaModeracion }) {
  const { user, status, error, retry, signOut } = useSession()

  if (status === 'loading') {
    return (
      <Marco>
        <div className="mod-estado">
          <CocoLoading title="Comprobando sesión…" size={88} />
        </div>
      </Marco>
    )
  }

  if (status === 'error') {
    return (
      <Marco>
        <div className="mod-estado">
          <EmptyState
            title="No pudimos cargar tu sesión"
            description={error ?? undefined}
            action={
              <div className="wrap-row">
                <Button variant="ink" onClick={() => void retry()}>Reintentar</Button>
                <Button variant="ghost" onClick={() => void signOut().catch(() => {})}>Salir</Button>
              </div>
            }
          />
        </div>
      </Marco>
    )
  }

  if (!user || !api) {
    return (
      <Marco>
        <div className="mod-estado">
          <EmptyState
            title="Moderación"
            description="Entra con tu cuenta del equipo de Ágora."
            action={<Button variant="ink" href={registroPaths.entrar}>Entrar</Button>}
          />
        </div>
      </Marco>
    )
  }

  return (
    <Marco>
      <Panel key={user.id} api={api} vista={vista} />
    </Marco>
  )
}

function Panel({ api, vista }: { api: ModeracionApi; vista: VistaModeracion }) {
  const [datos, setDatos] = useState<DatosPanel | null>(null)
  const [errorCarga, setErrorCarga] = useState<string | null>(null)
  const [revision, setRevision] = useState(0)
  const [aviso, setAviso] = useState<Aviso | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const avisoRef = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    if (!aviso) return
    avisoRef.current?.focus({ preventScroll: true })
    avisoRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [aviso])

  useEffect(() => {
    let vigente = true
    Promise.all([api.pendientes(), api.bloqueados()])
      .then(([altas, bloqueados]) => {
        if (!vigente) return
        setErrorCarga(null)
        setDatos({ altas, bloqueados })
      })
      .catch((e: unknown) => {
        if (!vigente) return
        const mensaje = e instanceof ModeracionError && e.sinAcceso
          ? e.message
          : 'No se pudo cargar. Comprueba tu conexión y la verificación en dos pasos.'
        setDatos((prev) => {
          if (prev) setAviso({ tono: 'error', texto: mensaje, vista: null })
          else setErrorCarga(mensaje)
          return prev
        })
      })
    return () => {
      vigente = false
    }
  }, [api, revision])

  async function ejecutar(tarea: () => Promise<void>) {
    if (ocupado) return
    setOcupado(true)
    setAviso(null)
    try {
      await tarea()
    } finally {
      setOcupado(false)
    }
  }

  const encabezado = ENCABEZADOS[vista]
  const contexto: ContextoVista | null = datos
    ? {
        api,
        datos,
        ocupado,
        ejecutar,
        avisar: (tono, texto) => setAviso({ tono, texto, vista }),
        recargar: () => setRevision((n) => n + 1),
      }
    : null

  return (
    <div className="mod-panel">
      <header className="mod-header">
        <div className="mod-header__copy">
          <h1 className="page-title">{encabezado.titulo}</h1>
          <p className="page-lead">{encabezado.texto}</p>
        </div>
        <Button variant="outline" disabled={ocupado || !datos} onClick={() => setRevision((n) => n + 1)}>
          Actualizar
        </Button>
      </header>

      {aviso && (aviso.vista === null || aviso.vista === vista) ? (
        <p
          ref={avisoRef}
          tabIndex={-1}
          className={`mod-banner mod-banner--${aviso.tono}`}
          role={aviso.tono === 'error' ? 'alert' : 'status'}
        >
          {aviso.texto}
        </p>
      ) : null}

      {errorCarga && !datos ? (
        <EmptyState
          title="No se pudo cargar"
          description={errorCarga}
          action={<Button variant="ink" onClick={() => setRevision((n) => n + 1)}>Reintentar</Button>}
        />
      ) : !contexto ? (
        <CocoLoading title="Cargando moderación…" size={88} />
      ) : vista === 'altas' ? (
        <Altas {...contexto} />
      ) : vista === 'bloqueos' ? (
        <Bloqueos {...contexto} />
      ) : (
        <Resumen datos={contexto.datos} />
      )}
    </div>
  )
}

/* ---------- Resumen ---------- */

function Resumen({ datos }: { datos: DatosPanel }) {
  const { altas, bloqueados } = datos
  const resumen = resumenModeracion(altas, bloqueados)
  const [ahora] = useState(() => new Date())
  const siguientes = ordenarAltas(altas).slice(0, 4)
  const recientes = [...bloqueados]
    .sort((a, b) => new Date(b.creado_en).getTime() - new Date(a.creado_en).getTime())
    .slice(0, 3)

  return (
    <>
      <section className="mod-stats" aria-label="Contadores">
        <Card href={paths.moderacionAltas} className="mod-stat">
          <div className="mod-stat__head">
            <span className="mod-stat__label">Altas pendientes</span>
            <Chip tone={resumen.pendientes > 0 ? 'yellow' : 'lime'}>
              {resumen.pendientes > 0 ? 'Por revisar' : 'Al día'}
            </Chip>
          </div>
          <strong className="mod-stat__value">{resumen.pendientes}</strong>
          <span className="mod-stat__detail">
            {resumen.pendientes === 0
              ? 'No hay solicitudes esperando'
              : `${plural(resumen.fundaciones, 'fundación', 'fundaciones')} · ${plural(resumen.tiendas, 'tienda', 'tiendas')}`}
          </span>
          {resumen.reincidentes > 0 ? (
            <span className="mod-stat__detail mod-stat__detail--alerta">
              {plural(resumen.reincidentes, 'con rechazo previo', 'con rechazos previos')}
            </span>
          ) : null}
          <span className="mod-stat__cta" aria-hidden="true">Ver altas →</span>
        </Card>

        <Card href={paths.moderacionBloqueos} className="mod-stat">
          <div className="mod-stat__head">
            <span className="mod-stat__label">Cuentas bloqueadas</span>
            <Chip tone={resumen.bloqueadas > 0 ? 'red' : 'lime'}>
              {resumen.bloqueadas > 0 ? 'Restringidas' : 'Sin bloqueos'}
            </Chip>
          </div>
          <strong className="mod-stat__value">{resumen.bloqueadas}</strong>
          <span className="mod-stat__detail">
            {resumen.bloqueadas === 0 ? 'No hay suspensiones activas' : 'Con la actividad suspendida'}
          </span>
          <span className="mod-stat__cta" aria-hidden="true">Ver bloqueos →</span>
        </Card>
      </section>

      <div className="mod-columnas">
        <section className="mod-bloque" aria-labelledby="mod-sig-titulo">
          <div className="mod-section-head">
            <h2 id="mod-sig-titulo" className="mod-section">Siguientes por revisar</h2>
            <a className="mod-link" href={paths.moderacionAltas}>Ver todas</a>
          </div>
          {siguientes.length === 0 ? (
            <p className="mod-vacio">Sin solicitudes por revisar. Todo al día.</p>
          ) : (
            <ul className="mod-mini">
              {siguientes.map((a) => (
                <li key={a.id} className="mod-mini__item">
                  <div className="mod-mini__copy">
                    <span className="mod-mini__title">{a.org_nombre ?? 'Organización sin nombre'}</span>
                    <span className="mod-muted">
                      {categoriaDe(a)} · {textoEspera(a.creada_en, ahora)}
                    </span>
                  </div>
                  <Chip tone={a.rol === 'tienda' ? 'outline' : 'surface'}>{rolDe(a)}</Chip>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="mod-bloque" aria-labelledby="mod-rec-titulo">
          <div className="mod-section-head">
            <h2 id="mod-rec-titulo" className="mod-section">Bloqueos recientes</h2>
            <a className="mod-link" href={paths.moderacionBloqueos}>Ver todos</a>
          </div>
          {recientes.length === 0 ? (
            <p className="mod-vacio">Sin cuentas bloqueadas.</p>
          ) : (
            <ul className="mod-mini">
              {recientes.map((b) => (
                <li key={b.usuario_id} className="mod-mini__item">
                  <div className="mod-mini__copy">
                    <span className="mod-mini__title">{b.correo}</span>
                    <span className="mod-muted">{fecha.format(new Date(b.creado_en))}</span>
                  </div>
                  <Chip tone="red">Bloqueada</Chip>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </>
  )
}

/* ---------- Altas ---------- */

function Altas({ api, datos, ocupado, ejecutar, avisar, recargar }: ContextoVista) {
  const [filtro, setFiltro] = useState<FiltroAltas>({ rol: 'todas', soloReincidentes: false })
  const [detalle, setDetalle] = useState<{ id: string; contacto: ContactoAlta } | null>(null)
  const [consultandoId, setConsultandoId] = useState<string | null>(null)
  const [accion, setAccion] = useState<{ tipo: 'aprobar' | 'rechazar'; alta: AltaPendiente } | null>(null)

  const resumen = resumenModeracion(datos.altas, datos.bloqueados)
  const visibles = filtrarAltas(ordenarAltas(datos.altas), filtro)
  const [ahora] = useState(() => new Date())
  const filtrando = filtro.rol !== 'todas' || filtro.soloReincidentes

  function abrir(id: string) {
    void ejecutar(async () => {
      setDetalle(null)
      setConsultandoId(id)
      try {
        setDetalle({ id, contacto: await api.contacto(id) })
      } catch (e) {
        avisar('error', e instanceof Error ? e.message : 'No se pudo consultar.')
      } finally {
        setConsultandoId(null)
      }
    })
  }

  if (datos.altas.length === 0) {
    return (
      <EmptyState
        pose="saludando"
        title="Sin altas pendientes"
        description="No hay fundaciones ni tiendas esperando revisión en este momento."
      />
    )
  }

  return (
    <>
      <div className="mod-filtros" role="group" aria-label="Filtrar solicitudes">
        <Chip
          selected={filtro.rol === 'todas'}
          onClick={() => setFiltro((f) => ({ ...f, rol: 'todas' }))}
        >
          Todas · {resumen.pendientes}
        </Chip>
        <Chip
          selected={filtro.rol === 'fundacion'}
          onClick={() => setFiltro((f) => ({ ...f, rol: 'fundacion' }))}
        >
          Fundaciones · {resumen.fundaciones}
        </Chip>
        <Chip
          selected={filtro.rol === 'tienda'}
          onClick={() => setFiltro((f) => ({ ...f, rol: 'tienda' }))}
        >
          Tiendas · {resumen.tiendas}
        </Chip>
        {resumen.reincidentes > 0 ? (
          <Chip
            selected={filtro.soloReincidentes}
            onClick={() => setFiltro((f) => ({ ...f, soloReincidentes: !f.soloReincidentes }))}
          >
            Con rechazos previos · {resumen.reincidentes}
          </Chip>
        ) : null}
      </div>

      <p className="mod-muted mod-conteo" role="status">
        {filtrando
          ? `Mostrando ${visibles.length} de ${plural(datos.altas.length, 'solicitud', 'solicitudes')}`
          : plural(datos.altas.length, 'solicitud', 'solicitudes')}
        {' · La más antigua primero'}
      </p>

      {visibles.length === 0 ? (
        <div className="mod-vacio-filtro">
          <p className="mod-vacio">Ninguna solicitud coincide con el filtro.</p>
          <Button variant="outline" onClick={() => setFiltro({ rol: 'todas', soloReincidentes: false })}>
            Quitar filtros
          </Button>
        </div>
      ) : (
        <ul className="mod-list mod-list--altas">
          {visibles.map((a) => {
            const abierta = detalle?.id === a.id
            return (
              <li key={a.id}>
                <Card className="mod-alta">
                  <div className="mod-alta__info">
                    <div className="mod-head">
                      <div className="mod-copy">
                        <h2 className="mod-title">{a.org_nombre ?? 'Organización sin nombre'}</h2>
                        <span className="mod-muted">{categoriaDe(a)}</span>
                      </div>
                      <div className="mod-badges">
                        <Chip tone={a.rol === 'tienda' ? 'outline' : 'surface'}>{rolDe(a)}</Chip>
                        {a.rechazos_previos > 0 ? (
                          <Chip tone="yellow">{plural(a.rechazos_previos, 'rechazo previo', 'rechazos previos')}</Chip>
                        ) : null}
                      </div>
                    </div>

                    <p className="mod-muted">
                      Recibida {fecha.format(new Date(a.creada_en))}
                      {' · '}
                      <span className={esperaLarga(a.creada_en, ahora) ? 'mod-espera--larga' : undefined}>
                        {textoEspera(a.creada_en, ahora)}
                      </span>
                    </p>

                    {a.org_descripcion ? <p className="mod-texto">{a.org_descripcion}</p> : null}

                    {a.enlace ? (
                      <a className="mod-link" href={a.enlace} target="_blank" rel="noopener noreferrer">
                        Ver enlace de verificación
                      </a>
                    ) : null}
                  </div>

                  {abierta ? (
                    <div className="mod-contact-box">
                      <h3 className="mod-contact-box__title">Datos de contacto</h3>
                      <dl className="mod-datos">
                        <dt>Contacto</dt><dd>{detalle.contacto.nombre_contacto}</dd>
                        <dt>Correo</dt><dd>{detalle.contacto.correo}</dd>
                        <dt>Teléfono</dt><dd>{detalle.contacto.telefono}</dd>
                        <dt>Ciudad</dt><dd>{detalle.contacto.ciudad}</dd>
                        {detalle.contacto.rfc ? <><dt>RFC</dt><dd>{detalle.contacto.rfc}</dd></> : null}
                      </dl>
                    </div>
                  ) : null}

                  {abierta ? (
                    <div className="mod-acciones mod-alta__decision">
                      <Button variant="primary" disabled={ocupado} onClick={() => setAccion({ tipo: 'aprobar', alta: a })}>
                        Aprobar
                      </Button>
                      <Button variant="outline" disabled={ocupado} onClick={() => setAccion({ tipo: 'rechazar', alta: a })}>
                        Rechazar
                      </Button>
                      <Button variant="ghost" disabled={ocupado} onClick={() => setDetalle(null)}>
                        Ocultar contacto
                      </Button>
                    </div>
                  ) : (
                    <div className="mod-acciones--paso mod-alta__decision">
                      <Button variant="outline" disabled={ocupado} onClick={() => abrir(a.id)}>
                        {consultandoId === a.id ? 'Consultando contacto…' : 'Consultar contacto'}
                      </Button>
                      <p className="mod-hint">Para aprobar o rechazar, primero consulta el contacto. La consulta queda registrada.</p>
                    </div>
                  )}
                </Card>
              </li>
            )
          })}
        </ul>
      )}

      {accion ? (
        <ModalDecisionAlta
          accion={accion}
          onClose={() => setAccion(null)}
          onConfirmar={async (motivo) => {
            if (accion.tipo === 'aprobar') {
              await api.aprobar(accion.alta.id)
              avisar(
                'ok',
                accion.alta.rol === 'tienda'
                  ? 'Tienda aprobada. Administración debe habilitar su cobro por separado.'
                  : 'Fundación aprobada.',
              )
            } else {
              await api.rechazar(accion.alta.id, motivo)
              avisar('ok', 'Solicitud rechazada.')
            }
            setAccion(null)
            setDetalle(null)
            recargar()
          }}
        />
      ) : null}
    </>
  )
}

/* ---------- Bloqueos ---------- */

function Bloqueos({ api, datos, ocupado, ejecutar, avisar, recargar }: ContextoVista) {
  const [busqueda, setBusqueda] = useState('')
  const [formAbierto, setFormAbierto] = useState(false)
  const [desbloqueandoId, setDesbloqueandoId] = useState<string | null>(null)
  const [cuenta, setCuenta] = useState('')
  const [motivo, setMotivo] = useState('')
  const [tocado, setTocado] = useState(false)
  const [confirmando, setConfirmando] = useState(false)

  const cuentaLimpia = cuenta.trim()
  const errorCuenta = !cuentaLimpia
    ? 'Escribe el identificador de la cuenta.'
    : UUID_RE.test(cuentaLimpia)
      ? null
      : 'Usa un identificador UUID válido de 36 caracteres.'
  const errorMotivo = validarMotivo(motivo)

  const bloqueados = datos.bloqueados
  const visibles = filtrarBloqueados(bloqueados, busqueda)
  const conBuscador = bloqueados.length >= 5

  function cerrarFormulario() {
    setFormAbierto(false)
    setCuenta('')
    setMotivo('')
    setTocado(false)
  }

  function desbloquear(usuarioId: string) {
    void ejecutar(async () => {
      setDesbloqueandoId(usuarioId)
      try {
        await api.desbloquear(usuarioId)
        avisar('ok', 'Cuenta desbloqueada.')
        recargar()
      } catch (e) {
        avisar('error', e instanceof Error ? e.message : 'No se pudo completar.')
      } finally {
        setDesbloqueandoId(null)
      }
    })
  }

  return (
    <>
      <div className="mod-toolbar">
        {conBuscador ? (
          <div className="mod-buscar">
            <label htmlFor="mod-buscar-bloqueos" className="mod-buscar__label">Buscar cuenta</label>
            <input
              id="mod-buscar-bloqueos"
              type="search"
              value={busqueda}
              onChange={(e) => setBusqueda(e.target.value)}
              placeholder="Correo, identificador o motivo"
              autoComplete="off"
              spellCheck={false}
            />
          </div>
        ) : (
          <p className="mod-muted mod-conteo">{plural(bloqueados.length, 'cuenta bloqueada', 'cuentas bloqueadas')}</p>
        )}
        <Button
          variant={formAbierto ? 'outline' : 'primary'}
          aria-expanded={formAbierto}
          aria-controls="mod-bloquear-panel"
          onClick={() => (formAbierto ? cerrarFormulario() : setFormAbierto(true))}
        >
          {formAbierto ? 'Cancelar' : 'Bloquear una cuenta'}
        </Button>
      </div>

      {formAbierto ? (
        <section id="mod-bloquear-panel" aria-labelledby="mod-bloquear-titulo">
          <Card className="mod-bloquear" padding="lg">
            <div className="mod-bloquear__head">
              <h2 id="mod-bloquear-titulo" className="mod-section">Bloquear una cuenta</h2>
              <p className="mod-muted">
                La cuenta no podrá donar, publicar, operar ni inscribirse mientras esté bloqueada. Queda registrado en auditoría.
              </p>
            </div>
            <form
              className="mod-form"
              noValidate
              onSubmit={(e: FormEvent) => {
                e.preventDefault()
                setTocado(true)
                if (!errorCuenta && !errorMotivo && !ocupado) setConfirmando(true)
              }}
            >
              <div className="mod-field">
                <label htmlFor="mod-bloqueo-cuenta">Identificador de cuenta</label>
                <input
                  {...describe('mod-bloqueo-cuenta', 'ayuda', tocado ? errorCuenta : null)}
                  value={cuenta}
                  onChange={(e) => setCuenta(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="00000000-0000-0000-0000-000000000000"
                  required
                  autoFocus
                  pattern="[0-9a-fA-F-]{36}"
                  className="mod-mono-input"
                />
                <p id="mod-bloqueo-cuenta-ayuda" className="mod-field__hint">
                  UUID de 36 caracteres visible en Mi cuenta.
                </p>
                {tocado && errorCuenta ? (
                  <p id="mod-bloqueo-cuenta-error" className="mod-field__error" role="alert">{errorCuenta}</p>
                ) : null}
              </div>

              <div className="mod-field">
                <label htmlFor="mod-bloqueo-motivo">Motivo</label>
                <textarea
                  {...describe('mod-bloqueo-motivo', 'ayuda', tocado ? errorMotivo : null)}
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                  required
                  minLength={5}
                  maxLength={500}
                  rows={3}
                />
                <p id="mod-bloqueo-motivo-ayuda" className="mod-field__hint">
                  De 5 a 500 caracteres ({motivo.trim().length}/500).
                </p>
                {tocado && errorMotivo ? (
                  <p id="mod-bloqueo-motivo-error" className="mod-field__error" role="alert">{errorMotivo}</p>
                ) : null}
              </div>

              <div className="mod-acciones">
                <Button type="submit" disabled={ocupado}>Revisar bloqueo</Button>
                <Button variant="ghost" onClick={cerrarFormulario}>Cancelar</Button>
              </div>
            </form>
          </Card>
        </section>
      ) : null}

      {bloqueados.length === 0 ? (
        <EmptyState
          pose="volando-garrafon"
          title="Sin cuentas bloqueadas"
          description="Cuando bloquees una cuenta, aparecerá aquí para poder revisarla o desbloquearla."
        />
      ) : visibles.length === 0 ? (
        <div className="mod-vacio-filtro">
          <p className="mod-vacio">Ninguna cuenta coincide con la búsqueda.</p>
          <Button variant="outline" onClick={() => setBusqueda('')}>Quitar búsqueda</Button>
        </div>
      ) : (
        <ul className="mod-list mod-list--bloqueos">
          {visibles.map((b) => (
            <li key={b.usuario_id}>
              <Card className="mod-bloqueada">
                <div className="mod-head">
                  <div className="mod-copy">
                    <h2 className="mod-title">{b.correo}</h2>
                    <code className="mod-uuid">{b.usuario_id}</code>
                  </div>
                  <Chip tone="red">Bloqueada</Chip>
                </div>
                <p className="mod-muted">
                  {fecha.format(new Date(b.creado_en))}
                  {b.bloqueado_por ? ` · por ${b.bloqueado_por}` : ''}
                </p>
                <p className="mod-texto">{b.motivo ? `Motivo: ${b.motivo}` : 'Sin motivo registrado.'}</p>
                <div className="mod-acciones">
                  <Button variant="outline" disabled={ocupado} onClick={() => desbloquear(b.usuario_id)}>
                    {desbloqueandoId === b.usuario_id ? 'Desbloqueando…' : 'Desbloquear'}
                  </Button>
                </div>
              </Card>
            </li>
          ))}
        </ul>
      )}

      {confirmando ? (
        <ModalBloqueo
          cuenta={cuentaLimpia}
          motivo={motivo.trim()}
          onClose={() => setConfirmando(false)}
          onConfirmar={async () => {
            await api.bloquear(cuentaLimpia, motivo)
            setConfirmando(false)
            cerrarFormulario()
            avisar('ok', 'Cuenta bloqueada. Se detuvo su actividad.')
            recargar()
          }}
        />
      ) : null}
    </>
  )
}

function ModalBloqueo({
  cuenta,
  motivo,
  onClose,
  onConfirmar,
}: {
  cuenta: string
  motivo: string
  onClose: () => void
  onConfirmar: () => Promise<void>
}) {
  const [enviando, setEnviando] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)

  const enviar = async () => {
    if (enviando) return
    setEnviando(true)
    setFallo(null)
    try {
      await onConfirmar()
    } catch (e) {
      setFallo(e instanceof Error ? e.message : 'No se pudo completar.')
      setEnviando(false)
    }
  }

  return (
    <FormModal
      open
      onClose={() => { if (!enviando) onClose() }}
      title="Confirmar bloqueo"
      description="Esta cuenta no podrá donar, publicar, operar ni inscribirse mientras esté bloqueada."
      submitLabel="Bloquear cuenta"
      submittingLabel="Bloqueando…"
      submitting={enviando}
      onSubmit={() => void enviar()}
    >
      <div className="fm-form">
        <p>Cuenta: <code className="mod-uuid">{cuenta}</code></p>
        <p>Motivo: {motivo}</p>
        {fallo ? <p className="fm-alert" role="alert">{fallo}</p> : null}
      </div>
    </FormModal>
  )
}

function ModalDecisionAlta({
  accion,
  onClose,
  onConfirmar,
}: {
  accion: { tipo: 'aprobar' | 'rechazar'; alta: AltaPendiente }
  onClose: () => void
  onConfirmar: (motivo: string) => Promise<void>
}) {
  const [motivo, setMotivo] = useState('')
  const [tocado, setTocado] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)

  const esAprobar = accion.tipo === 'aprobar'
  const errorMotivo = esAprobar ? null : validarMotivo(motivo)
  const rolTexto = rolDe(accion.alta)
  const nombre = accion.alta.org_nombre ?? 'Organización'

  const enviar = async () => {
    if (enviando) return
    if (!esAprobar) {
      setTocado(true)
      if (errorMotivo) return
    }
    setEnviando(true)
    setFallo(null)
    try {
      await onConfirmar(motivo)
    } catch (e) {
      setFallo(e instanceof Error ? e.message : 'No se pudo completar.')
      setEnviando(false)
    }
  }

  return (
    <FormModal
      open
      onClose={onClose}
      title={esAprobar ? 'Confirmar aprobación' : 'Motivo del rechazo'}
      description={`${nombre} · ${rolTexto}`}
      submitLabel={esAprobar ? 'Aprobar solicitud' : 'Rechazar solicitud'}
      submittingLabel={esAprobar ? 'Aprobando…' : 'Rechazando…'}
      submitting={enviando}
      formId={esAprobar ? undefined : 'mod-rechazar-form'}
      onSubmit={esAprobar ? () => void enviar() : undefined}
    >
      {esAprobar ? (
        <div className="fm-form">
          <p className="mod-modal-copy">
            Confirmo que revisé la evidencia y que represento al equipo de Ágora.
          </p>
          {accion.alta.rol === 'tienda' ? (
            <p className="fm-hint">
              Administración deberá habilitar el cobro de esta tienda por separado.
            </p>
          ) : null}
          {fallo ? <p className="fm-alert" role="alert">{fallo}</p> : null}
        </div>
      ) : (
        <form
          id="mod-rechazar-form"
          className="fm-form"
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            void enviar()
          }}
        >
          <Field
            id="mod-rechazo-motivo"
            label="Motivo del rechazo"
            hint={`De 5 a 500 caracteres (${motivo.trim().length}/500). La persona solicitante verá este motivo.`}
            error={tocado ? errorMotivo : null}
          >
            <textarea
              {...describe('mod-rechazo-motivo', 'ayuda', tocado ? errorMotivo : null)}
              value={motivo}
              onChange={(e) => setMotivo(e.target.value)}
              onBlur={() => setTocado(true)}
              minLength={5}
              maxLength={500}
              rows={4}
              required
              autoFocus
            />
          </Field>
          {accion.alta.rechazos_previos > 0 ? (
            <p className="fm-hint">
              Acumula {accion.alta.rechazos_previos}{' '}
              {accion.alta.rechazos_previos === 1 ? 'rechazo previo' : 'rechazos previos'}. Con 3 rechazos ya no podrá volver a solicitar.
            </p>
          ) : null}
          {fallo ? <p className="fm-alert" role="alert">{fallo}</p> : null}
        </form>
      )}
    </FormModal>
  )
}
