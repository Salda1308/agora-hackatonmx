import { useEffect, useMemo, useState } from 'react'
import { registroPaths } from '../../auth/registro-routes'
import { useSession } from '../../auth/useSession'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Chip } from '../../components/ui/Chip'
import { CocoLoading } from '../../components/ui/CocoLoading'
import { EmptyState } from '../../components/ui/EmptyState'
import { Field, FormModal } from '../../components/ui/FormModal'
import { paths } from '../../lib/router'
import { supabase } from '../../lib/supabase'
import { Marco } from '../fundacion/Marco'
import { createModeracionApi, ModeracionError, validarMotivo } from './api'
import type { AccionComentario, AltaPendiente, ComentarioReportado, CuentaBloqueada, ModeracionApi } from './api'
import './moderacion.css'

type Pestana = 'altas' | 'comentarios' | 'bloqueos'

interface Datos {
  altas: AltaPendiente[]
  comentarios: ComentarioReportado[]
  bloqueados: CuentaBloqueada[]
}

/** Acción que pide motivo antes de enviarse. */
type Pendiente =
  | { tipo: 'rechazar'; alta: AltaPendiente }
  | { tipo: 'comentario'; accion: AccionComentario; comentario: ComentarioReportado }
  | { tipo: 'bloquear'; comentario: ComentarioReportado }

const rolTexto = { fundacion: 'Fundación', tienda: 'Tienda', repartidor: 'Repartidor' } as const
const tipoTexto = { publicacion: 'Publicación', solicitud: 'Solicitud', jornada: 'Jornada' } as const
const accionTexto = {
  ocultar: { titulo: 'Ocultar comentario', boton: 'Ocultar', enviando: 'Ocultando…' },
  restaurar: { titulo: 'Restaurar comentario', boton: 'Restaurar', enviando: 'Restaurando…' },
  borrar: { titulo: 'Borrar comentario', boton: 'Borrar', enviando: 'Borrando…' },
} as const

const fecha = new Intl.DateTimeFormat('es-MX', { dateStyle: 'medium', timeStyle: 'short' })
const api = supabase ? createModeracionApi(supabase) : null

/**
 * Panel de moderación (AGO-35). Se carga aparte (lazy). La base decide quién entra:
 * cada función revisa privado.moderadores y responde 42501 a las demás cuentas.
 */
export default function ModeracionArea() {
  const { status, user } = useSession()
  if (status === 'loading') return <Marco><CocoLoading title="Cargando sesión…" size={88} /></Marco>
  if (!api || !user) {
    return (
      <Marco>
        <EmptyState title="Moderación" description="Entra con tu cuenta del equipo de moderación."
          action={<Button variant="ink" href={registroPaths.entrar}>Entrar</Button>} />
      </Marco>
    )
  }
  return <Panel key={user.id} api={api} />
}

function Panel({ api }: { api: ModeracionApi }) {
  const [datos, setDatos] = useState<Datos | null>(null)
  const [fallo, setFallo] = useState<ModeracionError | null>(null)
  const [intento, setIntento] = useState(0)
  const [pestana, setPestana] = useState<Pestana>('altas')
  const [ocupado, setOcupado] = useState<string | null>(null)
  const [aviso, setAviso] = useState<{ tono: 'ok' | 'error'; texto: string } | null>(null)
  const [pendiente, setPendiente] = useState<Pendiente | null>(null)

  useEffect(() => {
    let vigente = true
    Promise.all([api.pendientes(), api.comentarios(), api.bloqueados()])
      .then(([altas, comentarios, bloqueados]) => {
        if (!vigente) return
        setDatos({ altas, comentarios, bloqueados })
        setFallo(null)
      })
      .catch((e) => vigente && setFallo(e instanceof ModeracionError ? e : new ModeracionError('No se pudo cargar.')))
    return () => {
      vigente = false
    }
  }, [api, intento])

  const recargar = () => setIntento((n) => n + 1)

  // Corre la acción; al terminar (bien o mal) recarga para que la lista refleje la base.
  const actuar = async (clave: string, accion: () => Promise<unknown>, exito: string) => {
    setAviso(null)
    setOcupado(clave)
    try {
      await accion()
      setAviso({ tono: 'ok', texto: exito })
      return true
    } catch (e) {
      setAviso({ tono: 'error', texto: e instanceof Error ? e.message : 'No se pudo completar.' })
      return false
    } finally {
      setOcupado(null)
      recargar()
    }
  }

  if (fallo?.sinAcceso) {
    return (
      <Marco>
        <EmptyState title="No tienes acceso" description="Esta pantalla es solo para el equipo de moderación."
          action={<Button variant="ink" href={paths.home}>Ir al inicio</Button>} />
      </Marco>
    )
  }

  const aprobar = (alta: AltaPendiente) => void actuar(alta.id, () => api.aprobar(alta.id),
    alta.rol === 'tienda'
      ? 'Tienda aprobada. Aún no cobra: falta su fila en tiendas_cobro (ver MODERACION.md).'
      : 'Solicitud aprobada.')

  return (
    <Marco>
      <div>
        <h1 className="page-title">Moderación</h1>
        <p className="page-lead">Revisa altas, comentarios reportados y cuentas bloqueadas.</p>
      </div>

      <div className="mod-tabs" role="group" aria-label="Sección">
        <Chip selected={pestana === 'altas'} onClick={() => setPestana('altas')}>
          Altas{datos ? ` (${datos.altas.length})` : ''}
        </Chip>
        <Chip selected={pestana === 'comentarios'} onClick={() => setPestana('comentarios')}>
          Comentarios{datos ? ` (${datos.comentarios.length})` : ''}
        </Chip>
        <Chip selected={pestana === 'bloqueos'} onClick={() => setPestana('bloqueos')}>
          Bloqueos{datos ? ` (${datos.bloqueados.length})` : ''}
        </Chip>
      </div>

      {aviso ? (
        <p className={aviso.tono === 'error' ? 'mod-error' : 'mod-ok'} role={aviso.tono === 'error' ? 'alert' : 'status'}>
          {aviso.texto}
        </p>
      ) : null}

      {fallo ? (
        <EmptyState title="No se pudo cargar" description={fallo.message}
          action={<Button variant="ink" onClick={recargar}>Reintentar</Button>} />
      ) : datos === null ? (
        <CocoLoading title="Cargando pendientes…" size={88} />
      ) : pestana === 'altas' ? (
        <Altas altas={datos.altas} ocupado={ocupado} onAprobar={aprobar}
          onRechazar={(alta) => setPendiente({ tipo: 'rechazar', alta })} />
      ) : pestana === 'comentarios' ? (
        <Comentarios comentarios={datos.comentarios} ocupado={ocupado}
          onAccion={(comentario, accion) => setPendiente({ tipo: 'comentario', accion, comentario })}
          onBloquear={(comentario) => setPendiente({ tipo: 'bloquear', comentario })} />
      ) : (
        <Bloqueos bloqueados={datos.bloqueados} ocupado={ocupado}
          onDesbloquear={(b) => void actuar(b.usuario_id, () => api.desbloquear(b.usuario_id), 'Cuenta desbloqueada.')} />
      )}

      <Button variant="ghost" onClick={recargar}>Actualizar</Button>

      {pendiente ? (
        <Motivo pendiente={pendiente} onClose={() => setPendiente(null)}
          onEnviar={async (motivo) => {
            const p = pendiente
            const ok = p.tipo === 'rechazar'
              ? await actuar(p.alta.id, () => api.rechazar(p.alta.id, motivo), 'Solicitud rechazada.')
              : p.tipo === 'comentario'
                ? await actuar(p.comentario.id, () => api.resolverComentario(p.comentario.id, p.accion, motivo),
                  `Comentario: ${accionTexto[p.accion].boton.toLowerCase()} listo.`)
                : await actuar(p.comentario.autor_id, () => api.bloquear(p.comentario.autor_id, motivo),
                  'Cuenta bloqueada.')
            if (ok) setPendiente(null)
          }} />
      ) : null}
    </Marco>
  )
}

function Altas({ altas, ocupado, onAprobar, onRechazar }: {
  altas: AltaPendiente[]
  ocupado: string | null
  onAprobar: (alta: AltaPendiente) => void
  onRechazar: (alta: AltaPendiente) => void
}) {
  if (altas.length === 0) {
    return <EmptyState pose="volando-garrafon" title="Sin altas pendientes" description="Cuando alguien solicite alta, aparece aquí." />
  }
  return (
    <ul className="mod-list">
      {altas.map((a) => (
        <li key={a.id}>
          <Card className="mod-stack">
            <div className="mod-head">
              <div className="mod-copy">
                <h2 className="mod-title">{a.org_nombre ?? a.nombre_contacto}</h2>
                <span className="mod-muted">{fecha.format(new Date(a.creada_en))}</span>
              </div>
              <Chip tone={a.rol === 'fundacion' ? 'lime' : a.rol === 'tienda' ? 'yellow' : 'blue'}>{rolTexto[a.rol]}</Chip>
            </div>
            <dl className="mod-datos">
              {a.org_categoria ? <><dt>Categoría</dt><dd>{a.org_categoria.replace(/_/g, ' ')}</dd></> : null}
              <dt>Contacto</dt><dd>{a.nombre_contacto}</dd>
              <dt>Teléfono</dt><dd><a href={`tel:${a.telefono}`}>{a.telefono}</a></dd>
              <dt>Correo</dt><dd>{a.correo}</dd>
              <dt>Ciudad</dt><dd>{a.ciudad}</dd>
              {a.rfc ? <><dt>RFC</dt><dd>{a.rfc}</dd></> : null}
              {a.enlace ? (
                <><dt>Enlace</dt><dd><a href={a.enlace} target="_blank" rel="noopener noreferrer nofollow">{a.enlace}</a></dd></>
              ) : null}
            </dl>
            {a.org_descripcion ? <p className="mod-texto">{a.org_descripcion}</p> : null}
            {a.rechazos_previos > 0 ? (
              <p className="mod-muted">Rechazos previos de esta cuenta: <strong>{a.rechazos_previos}</strong></p>
            ) : null}
            {a.rol === 'tienda' ? (
              <p className="mod-muted">Al aprobarla aún no cobra: falta su fila en tiendas_cobro.</p>
            ) : null}
            <div className="mod-acciones">
              <Button disabled={ocupado !== null} onClick={() => onAprobar(a)}>
                {ocupado === a.id ? 'Aprobando…' : 'Aprobar'}
              </Button>
              <Button variant="outline" disabled={ocupado !== null} onClick={() => onRechazar(a)}>Rechazar</Button>
            </div>
          </Card>
        </li>
      ))}
    </ul>
  )
}

function enlaceObjetivo(c: ComentarioReportado) {
  if (c.tipo === 'solicitud') return paths.request(c.objetivo_id)
  if (c.tipo === 'jornada') return paths.jornada(c.objetivo_id)
  return null
}

function Comentarios({ comentarios, ocupado, onAccion, onBloquear }: {
  comentarios: ComentarioReportado[]
  ocupado: string | null
  onAccion: (c: ComentarioReportado, accion: AccionComentario) => void
  onBloquear: (c: ComentarioReportado) => void
}) {
  if (comentarios.length === 0) {
    return <EmptyState pose="volando-garrafon" title="Sin reportes abiertos" description="Los comentarios reportados aparecen aquí." />
  }
  return (
    <ul className="mod-list">
      {comentarios.map((c) => {
        const enlace = enlaceObjetivo(c)
        return (
          <li key={c.id}>
            <Card className="mod-stack">
              <div className="mod-head">
                <div className="mod-copy">
                  <span className="mod-muted">
                    {tipoTexto[c.tipo]} · {fecha.format(new Date(c.creado_en))}
                    {enlace ? <> · <a href={enlace}>Ver</a></> : null}
                  </span>
                  <span className="mod-muted">{c.autor_correo}{c.autor_bloqueado ? ' (bloqueada)' : ''}</span>
                </div>
                <Chip tone={c.oculto ? 'red' : 'yellow'}>{c.oculto ? 'Oculto' : 'Visible'}</Chip>
              </div>
              <p className="mod-texto">{c.texto}</p>
              <p className="mod-muted">
                {c.reportes} {c.reportes === 1 ? 'reporte' : 'reportes'}: {c.motivos.join(' · ')}
              </p>
              <div className="mod-acciones">
                {c.oculto ? (
                  <Button variant="outline" disabled={ocupado !== null} onClick={() => onAccion(c, 'restaurar')}>Restaurar</Button>
                ) : (
                  <Button variant="outline" disabled={ocupado !== null} onClick={() => onAccion(c, 'ocultar')}>Ocultar</Button>
                )}
                <Button variant="outline" disabled={ocupado !== null} onClick={() => onAccion(c, 'borrar')}>Borrar</Button>
                {c.autor_bloqueado ? null : (
                  <Button variant="ghost" disabled={ocupado !== null} onClick={() => onBloquear(c)}>Bloquear cuenta</Button>
                )}
              </div>
            </Card>
          </li>
        )
      })}
    </ul>
  )
}

function Bloqueos({ bloqueados, ocupado, onDesbloquear }: {
  bloqueados: CuentaBloqueada[]
  ocupado: string | null
  onDesbloquear: (b: CuentaBloqueada) => void
}) {
  if (bloqueados.length === 0) {
    return <EmptyState pose="volando-garrafon" title="Sin cuentas bloqueadas" description="Bloquea desde un comentario reportado." />
  }
  return (
    <ul className="mod-list">
      {bloqueados.map((b) => (
        <li key={b.usuario_id}>
          <Card className="mod-stack">
            <div className="mod-copy">
              <h2 className="mod-title">{b.correo}</h2>
              <span className="mod-muted">
                {fecha.format(new Date(b.creado_en))}{b.bloqueado_por ? ` · por ${b.bloqueado_por}` : ''}
              </span>
            </div>
            {b.motivo ? <p className="mod-texto">{b.motivo}</p> : null}
            <div className="mod-acciones">
              <Button variant="outline" disabled={ocupado !== null} onClick={() => onDesbloquear(b)}>
                {ocupado === b.usuario_id ? 'Desbloqueando…' : 'Desbloquear'}
              </Button>
            </div>
          </Card>
        </li>
      ))}
    </ul>
  )
}

function Motivo({ pendiente, onClose, onEnviar }: {
  pendiente: Pendiente
  onClose: () => void
  onEnviar: (motivo: string) => Promise<void>
}) {
  const [motivo, setMotivo] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [tocado, setTocado] = useState(false)
  const error = validarMotivo(motivo)

  const textos = useMemo(() => {
    if (pendiente.tipo === 'rechazar') {
      return {
        titulo: 'Rechazar solicitud',
        descripcion: 'La persona ve este motivo en la app. Con 3 rechazos ya no puede volver a solicitar.',
        boton: 'Rechazar', enviando: 'Rechazando…',
      }
    }
    if (pendiente.tipo === 'bloquear') {
      return {
        titulo: 'Bloquear cuenta',
        descripcion: `${pendiente.comentario.autor_correo} no podrá comentar, dar me gusta ni reportar, y sus comentarios dejan de mostrarse.`,
        boton: 'Bloquear', enviando: 'Bloqueando…',
      }
    }
    const t = accionTexto[pendiente.accion]
    return { titulo: t.titulo, descripcion: 'El motivo queda en el registro de moderación.', boton: t.boton, enviando: t.enviando }
  }, [pendiente])

  const enviar = async () => {
    setTocado(true)
    if (error) return
    setEnviando(true)
    try {
      await onEnviar(motivo)
    } finally {
      setEnviando(false)
    }
  }

  return (
    <FormModal open onClose={onClose} title={textos.titulo} description={textos.descripcion}
      submitLabel={textos.boton} submittingLabel={textos.enviando} submitting={enviando}
      onSubmit={() => void enviar()}>
      <Field id="mod-motivo" label="Motivo" hint="De 5 a 500 caracteres." error={tocado ? error : null}>
        <textarea id="mod-motivo" value={motivo} maxLength={500} rows={4} required autoFocus
          aria-describedby={tocado && error ? 'mod-motivo-error' : 'mod-motivo-ayuda'}
          onChange={(e) => setMotivo(e.target.value)} onBlur={() => setTocado(true)} />
      </Field>
    </FormModal>
  )
}
