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
import { supabase } from '../../lib/supabase'
import { Marco } from '../fundacion/Marco'
import { createModeracionApi, resumenModeracion, validarMotivo } from './api'
import type { AltaPendiente, ContactoAlta, CuentaBloqueada } from './api'
import { MfaModeracion } from './MfaModeracion'
import './moderacion.css'

type VistaPanel = 'todo' | 'altas' | 'bloqueos'

interface DatosPanel {
  altas: AltaPendiente[]
  bloqueados: CuentaBloqueada[]
}

const CATEGORIAS: Record<string, string> = {
  albergue: 'Albergue',
  asilo: 'Asilo',
  refugio_animales: 'Refugio de animales',
  colectivo_busqueda: 'Colectivo de búsqueda',
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const fecha = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' })
const api = supabase ? createModeracionApi(supabase) : null

export default function ModeracionArea() {
  const { user, status, error, retry, signOut } = useSession()

  if (status === 'loading') {
    return (
      <Marco>
        <div className="mod-gate">
          <CocoLoading title="Comprobando sesión…" size={88} />
        </div>
      </Marco>
    )
  }

  if (status === 'error') {
    return (
      <Marco>
        <div className="mod-gate">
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
        <div className="mod-gate">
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
      <MfaModeracion key={user.id}>
        <Panel key={user.id} />
      </MfaModeracion>
    </Marco>
  )
}

function Panel() {
  const [datos, setDatos] = useState<DatosPanel | null>(null)
  const [errorCarga, setErrorCarga] = useState<string | null>(null)
  const [revision, setRevision] = useState(0)
  const [vista, setVista] = useState<VistaPanel>('todo')
  const [detalle, setDetalle] = useState<{ id: string; contacto: ContactoAlta } | null>(null)
  const [consultandoId, setConsultandoId] = useState<string | null>(null)
  const [desbloqueandoId, setDesbloqueandoId] = useState<string | null>(null)
  const [aviso, setAviso] = useState<{ tono: 'ok' | 'error'; texto: string } | null>(null)
  const avisoRef = useRef<HTMLParagraphElement>(null)
  const [ocupado, setOcupado] = useState(false)
  const [accion, setAccion] = useState<{ tipo: 'aprobar' | 'rechazar'; alta: AltaPendiente } | null>(null)

  const [cuenta, setCuenta] = useState('')
  const [motivoBloqueo, setMotivoBloqueo] = useState('')
  const [tocadoBloqueo, setTocadoBloqueo] = useState(false)
  const [confirmandoBloqueo, setConfirmandoBloqueo] = useState(false)

  useEffect(() => {
    if (!aviso || confirmandoBloqueo || accion) return
    avisoRef.current?.focus({ preventScroll: true })
    avisoRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [aviso, confirmandoBloqueo, accion])

  useEffect(() => {
    let vigente = true
    Promise.all([api!.pendientes(), api!.bloqueados()])
      .then(([altas, bloqueados]) => {
        if (!vigente) return
        setDetalle(null)
        setErrorCarga(null)
        setDatos({ altas, bloqueados })
      })
      .catch(() => {
        if (!vigente) return
        const mensaje = 'No se pudo cargar. Comprueba el acceso y la verificación en dos pasos.'
        setDatos((prev) => {
          if (prev) setAviso({ tono: 'error', texto: mensaje })
          else setErrorCarga(mensaje)
          return prev
        })
      })
    return () => {
      vigente = false
    }
  }, [revision])

  async function abrir(id: string) {
    if (ocupado) return
    setDetalle(null)
    setOcupado(true)
    setConsultandoId(id)
    setAviso(null)
    try {
      const contacto = await api!.contacto(id)
      setDetalle({ id, contacto })
    } catch (e) {
      setAviso({ tono: 'error', texto: e instanceof Error ? e.message : 'No se pudo consultar.' })
    } finally {
      setConsultandoId(null)
      setOcupado(false)
    }
  }

  async function desbloquear(usuarioId: string) {
    if (ocupado) return
    setOcupado(true)
    setDesbloqueandoId(usuarioId)
    setAviso(null)
    try {
      await api!.desbloquear(usuarioId)
      setAviso({ tono: 'ok', texto: 'Cuenta desbloqueada.' })
      setRevision((n) => n + 1)
    } catch (e) {
      setAviso({ tono: 'error', texto: e instanceof Error ? e.message : 'No se pudo completar.' })
    } finally {
      setDesbloqueandoId(null)
      setOcupado(false)
    }
  }

  const cuentaLimpia = cuenta.trim()
  const errorCuenta = !cuentaLimpia
    ? 'Escribe el identificador de la cuenta.'
    : UUID_RE.test(cuentaLimpia)
      ? null
      : 'Usa un identificador UUID válido de 36 caracteres.'
  const errorMotivoBloqueo = validarMotivo(motivoBloqueo)

  async function bloquearCuenta() {
    if (errorCuenta || errorMotivoBloqueo || ocupado) return
    setOcupado(true)
    setAviso(null)
    try {
      await api!.bloquear(cuentaLimpia, motivoBloqueo)
      setCuenta('')
      setMotivoBloqueo('')
      setTocadoBloqueo(false)
      setConfirmandoBloqueo(false)
      setAviso({ tono: 'ok', texto: 'Cuenta bloqueada. Se detuvo su actividad.' })
      setRevision((n) => n + 1)
    } catch (err) {
      setAviso({ tono: 'error', texto: err instanceof Error ? err.message : 'No se pudo completar.' })
    } finally {
      setOcupado(false)
    }
  }

  const altas = datos?.altas ?? []
  const bloqueados = datos?.bloqueados ?? []
  const resumen = resumenModeracion(altas, bloqueados)
  const desgloseAltas = resumen.pendientes === 0
    ? 'Sin solicitudes por revisar'
    : `${resumen.fundaciones === 1 ? '1 fundación' : `${resumen.fundaciones} fundaciones`} · ${resumen.tiendas === 1 ? '1 tienda' : `${resumen.tiendas} tiendas`}`

  return (
    <div className="mod-panel">
      <div className="mod-header">
        <div className="mod-header__copy">
          <h1 className="page-title">Panel de moderación</h1>
          <p className="page-lead">Resumen de altas pendientes y cuentas bloqueadas. Cada consulta de contacto y decisión queda registrada.</p>
        </div>
        <div className="mod-header__actions">
          <Button variant="ghost" disabled={ocupado} onClick={() => setRevision((n) => n + 1)}>
            Actualizar
          </Button>
        </div>
      </div>

      {aviso ? (
        <p ref={avisoRef} tabIndex={-1} className={`mod-banner mod-banner--${aviso.tono}`} role={aviso.tono === 'error' ? 'alert' : 'status'}>
          {aviso.texto}
        </p>
      ) : null}

      {errorCarga && !datos ? (
        <EmptyState
          title="No se pudo cargar"
          description={errorCarga}
          action={<Button variant="ink" onClick={() => setRevision((n) => n + 1)}>Reintentar</Button>}
        />
      ) : !datos ? (
        <CocoLoading title="Cargando moderación…" size={88} />
      ) : (
        <>
          <section className="mod-summary" aria-label="Resumen de moderación">
            <Card className="mod-stat">
              <div className="mod-stat__head">
                <span className="mod-stat__label">Altas pendientes</span>
                <Chip tone={resumen.pendientes > 0 ? 'yellow' : 'surface'}>
                  {resumen.pendientes > 0 ? 'Por revisar' : 'Al día'}
                </Chip>
              </div>
              <strong className="mod-stat__value">{resumen.pendientes}</strong>
              <span className="mod-stat__detail">{desgloseAltas}</span>
            </Card>
            <Card className="mod-stat">
              <div className="mod-stat__head">
                <span className="mod-stat__label">Cuentas bloqueadas</span>
                <Chip tone={resumen.bloqueadas > 0 ? 'red' : 'surface'}>
                  {resumen.bloqueadas > 0 ? 'Restringidas' : 'Sin bloqueos'}
                </Chip>
              </div>
              <strong className="mod-stat__value">{resumen.bloqueadas}</strong>
              <span className="mod-stat__detail">
                {resumen.bloqueadas === 0 ? 'Sin suspensiones activas' : 'Con actividad suspendida'}
              </span>
            </Card>
          </section>

          <div className="mod-tabs" role="group" aria-label="Filtrar secciones del panel">
            <Chip selected={vista === 'todo'} onClick={() => setVista('todo')}>
              Todo
            </Chip>
            <Chip selected={vista === 'altas'} onClick={() => setVista('altas')}>
              Altas pendientes · {resumen.pendientes}
            </Chip>
            <Chip selected={vista === 'bloqueos'} onClick={() => setVista('bloqueos')}>
              Cuentas bloqueadas · {resumen.bloqueadas}
            </Chip>
          </div>

          {vista === 'todo' || vista === 'altas' ? (
            <section className="mod-section-wrap" aria-labelledby="mod-altas-titulo">
              <div className="mod-section-head">
                <h2 id="mod-altas-titulo" className="mod-section">Altas pendientes</h2>
                <span className="mod-muted">
                  {altas.length === 1 ? '1 solicitud por revisar' : `${altas.length} solicitudes por revisar`}
                </span>
              </div>

              {altas.length === 0 ? (
                <EmptyState
                  pose="saludando"
                  title="Sin altas pendientes"
                  description="No hay fundaciones ni tiendas esperando revisión en este momento."
                />
              ) : (
                <ul className="mod-list">
                  {altas.map((a) => {
                    const abierta = detalle?.id === a.id
                    const categoria = a.org_categoria ? CATEGORIAS[a.org_categoria] ?? a.org_categoria : 'Sin categoría'
                    return (
                      <li key={a.id}>
                        <Card className="mod-row">
                          <div className="mod-row__main">
                            <div className="mod-head">
                              <div className="mod-copy">
                                <h3 className="mod-title">{a.org_nombre ?? 'Organización sin nombre'}</h3>
                                <span className="mod-muted">
                                  {categoria} · {fecha.format(new Date(a.creada_en))}
                                </span>
                              </div>
                              <div className="mod-badges">
                                <Chip tone={a.rol === 'tienda' ? 'outline' : 'surface'}>
                                  {a.rol === 'tienda' ? 'Tienda' : 'Fundación'}
                                </Chip>
                                {a.rechazos_previos > 0 ? (
                                  <Chip tone="yellow">
                                    {a.rechazos_previos === 1 ? '1 rechazo previo' : `${a.rechazos_previos} rechazos previos`}
                                  </Chip>
                                ) : null}
                              </div>
                            </div>

                            {a.org_descripcion ? <p className="mod-texto">{a.org_descripcion}</p> : null}

                            {a.enlace ? (
                              <a className="mod-link" href={a.enlace} target="_blank" rel="noopener noreferrer">
                                Ver enlace de verificación
                              </a>
                            ) : null}
                          </div>

                          <div className="mod-row__actions">
                            {!abierta ? (
                              <Button variant="outline" disabled={ocupado} onClick={() => void abrir(a.id)}>
                                {consultandoId === a.id ? 'Consultando contacto…' : 'Consultar contacto'}
                              </Button>
                            ) : (
                              <>
                                <Button variant="outline" disabled={ocupado} onClick={() => setDetalle(null)}>
                                  Ocultar contacto
                                </Button>
                                <Button
                                  variant="primary"
                                  disabled={ocupado}
                                  onClick={() => setAccion({ tipo: 'aprobar', alta: a })}
                                >
                                  Aprobar
                                </Button>
                                <Button
                                  variant="ghost"
                                  disabled={ocupado}
                                  onClick={() => setAccion({ tipo: 'rechazar', alta: a })}
                                >
                                  Rechazar
                                </Button>
                              </>
                            )}
                          </div>

                          {abierta ? (
                            <div className="mod-contact-box mod-row__detail">
                              <div className="mod-contact-box__head">
                                <h4 className="mod-contact-box__title">Datos de contacto</h4>
                              </div>
                              <dl className="mod-datos">
                                <dt>Contacto</dt><dd>{detalle.contacto.nombre_contacto}</dd>
                                <dt>Correo</dt><dd>{detalle.contacto.correo}</dd>
                                <dt>Teléfono</dt><dd>{detalle.contacto.telefono}</dd>
                                <dt>Ciudad</dt><dd>{detalle.contacto.ciudad}</dd>
                                {detalle.contacto.rfc ? <><dt>RFC</dt><dd>{detalle.contacto.rfc}</dd></> : null}
                              </dl>
                            </div>
                          ) : null}
                        </Card>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
          ) : null}

          {vista === 'todo' || vista === 'bloqueos' ? (
            <div className="mod-bloqueos">
              <section className="mod-section-wrap" aria-labelledby="mod-bloqueados-titulo">
                <div className="mod-section-head">
                  <h2 id="mod-bloqueados-titulo" className="mod-section">Cuentas bloqueadas</h2>
                  <span className="mod-muted">
                    {bloqueados.length === 1 ? '1 cuenta bloqueada' : `${bloqueados.length} cuentas bloqueadas`}
                  </span>
                </div>

                {bloqueados.length === 0 ? (
                  <EmptyState
                    pose="volando-garrafon"
                    title="Sin cuentas bloqueadas"
                    description="Cuando bloquees una cuenta, aparecerá aquí para poder revisarla o desbloquearla."
                  />
                ) : (
                  <ul className="mod-list">
                    {bloqueados.map((b) => (
                      <li key={b.usuario_id}>
                        <Card className="mod-row">
                          <div className="mod-row__main">
                            <div className="mod-head">
                              <div className="mod-copy">
                                <code className="mod-uuid">{b.usuario_id}</code>
                                <span className="mod-muted">
                                  {fecha.format(new Date(b.creado_en))}
                                  {b.bloqueado_por ? ` · por ${b.bloqueado_por}` : ''}
                                </span>
                              </div>
                              <Chip tone="red">Bloqueada</Chip>
                            </div>
                            <p className="mod-texto">{b.motivo ? `Motivo: ${b.motivo}` : 'Sin motivo registrado.'}</p>
                          </div>
                          <div className="mod-row__actions">
                            <Button
                              variant="outline"
                              disabled={ocupado}
                              onClick={() => void desbloquear(b.usuario_id)}
                            >
                              {desbloqueandoId === b.usuario_id ? 'Desbloqueando…' : 'Desbloquear'}
                            </Button>
                          </div>
                        </Card>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              <section className="mod-section-wrap" aria-labelledby="mod-bloquear-titulo">
                <h2 id="mod-bloquear-titulo" className="mod-section">Bloquear una cuenta</h2>
                <Card>
                  <form className="mod-form" noValidate onSubmit={(e: FormEvent) => {
                    e.preventDefault()
                    setTocadoBloqueo(true)
                    if (!errorCuenta && !errorMotivoBloqueo && !ocupado) setConfirmandoBloqueo(true)
                  }}>
                    <div className="mod-field">
                      <label htmlFor="mod-bloqueo-cuenta">Identificador de cuenta</label>
                      <input
                        {...describe('mod-bloqueo-cuenta', 'ayuda', tocadoBloqueo ? errorCuenta : null)}
                        value={cuenta}
                        onChange={(e) => setCuenta(e.target.value)}
                        autoComplete="off"
                        spellCheck={false}
                        placeholder="00000000-0000-0000-0000-000000000000"
                        required
                        pattern="[0-9a-fA-F-]{36}"
                        className="mod-mono-input"
                      />
                      <p id="mod-bloqueo-cuenta-ayuda" className="mod-field__hint">
                        UUID de 36 caracteres visible en Mi cuenta.
                      </p>
                      {tocadoBloqueo && errorCuenta ? (
                        <p id="mod-bloqueo-cuenta-error" className="mod-field__error" role="alert">{errorCuenta}</p>
                      ) : null}
                    </div>

                    <div className="mod-field">
                      <label htmlFor="mod-bloqueo-motivo">Motivo</label>
                      <textarea
                        {...describe('mod-bloqueo-motivo', 'ayuda', tocadoBloqueo ? errorMotivoBloqueo : null)}
                        value={motivoBloqueo}
                        onChange={(e) => setMotivoBloqueo(e.target.value)}
                        required
                        minLength={5}
                        maxLength={500}
                        rows={3}
                      />
                      <p id="mod-bloqueo-motivo-ayuda" className="mod-field__hint">
                        De 5 a 500 caracteres ({motivoBloqueo.trim().length}/500). Queda registrado en auditoría.
                      </p>
                      {tocadoBloqueo && errorMotivoBloqueo ? (
                        <p id="mod-bloqueo-motivo-error" className="mod-field__error" role="alert">
                          {errorMotivoBloqueo}
                        </p>
                      ) : null}
                    </div>

                    <Button type="submit" size="lg" block disabled={ocupado}>
                      Confirmar bloqueo de actividad
                    </Button>
                  </form>
                </Card>
              </section>
            </div>
          ) : null}
        </>
      )}

      {accion ? (
        <ModalDecisionAlta
          accion={accion}
          onClose={() => setAccion(null)}
          onConfirmar={async (motivo) => {
            if (accion.tipo === 'aprobar') {
              await api!.aprobar(accion.alta.id)
              setAviso({
                tono: 'ok',
                texto: accion.alta.rol === 'tienda'
                  ? 'Tienda aprobada. Administración debe habilitar su cobro por separado.'
                  : 'Fundación aprobada.',
              })
            } else {
              await api!.rechazar(accion.alta.id, motivo)
              setAviso({ tono: 'ok', texto: 'Solicitud rechazada.' })
            }
            setAccion(null)
            setRevision((n) => n + 1)
          }}
        />
      ) : null}
      {confirmandoBloqueo ? <FormModal
        open
        onClose={() => { if (!ocupado) setConfirmandoBloqueo(false) }}
        title="Confirmar bloqueo"
        description="Esta cuenta no podrá donar, publicar, operar ni inscribirse mientras esté bloqueada."
        submitLabel="Bloquear cuenta"
        submittingLabel="Bloqueando…"
        submitting={ocupado}
        onSubmit={() => void bloquearCuenta()}
      >
        <div className="fm-form">
          <p>Cuenta: <code className="mod-uuid">{cuentaLimpia}</code></p>
          <p>Motivo: {motivoBloqueo.trim()}</p>
          {aviso?.tono === 'error' ? <p className="fm-alert" role="alert">{aviso.texto}</p> : null}
        </div>
      </FormModal> : null}
    </div>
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
  const rolTexto = accion.alta.rol === 'tienda' ? 'Tienda' : 'Fundación'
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
