import { useEffect, useState } from 'react'
import { RequireRole } from '../../auth/RequireRole'
import { useSession } from '../../auth/useSession'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Chip, SampleBadge } from '../../components/ui/Chip'
import { CocoLoading } from '../../components/ui/CocoLoading'
import { EmptyState } from '../../components/ui/EmptyState'
import { ProgressBar } from '../../components/ui/Progress'
import { IconPlus } from '../../components/ui/icons'
import { paths } from '../../lib/router'
import { cambiarEstado, cargarMisJornadas, formatoHorario } from './api'
import type { EstadoInscripcion, Inscripcion, JornadaConInscripciones } from './api'
import { Encabezado, Pagina } from '../fundacion/Pagina'
import { EstadoChip } from './JornadasArea'
import './jornadas.css'

/** Jornadas de la fundación (T18). Protegida con RequireRole; RLS autoriza cada dato. */
export default function JornadasFundacion() {
  const { status, organizationId } = useSession()
  return (
    <RequireRole
      allowed={['fundacion']}
      pending={<Pagina><CocoLoading title="Cargando sesión…" size={88} /></Pagina>}
      fallback={
        <Pagina>
          <EmptyState
            title="Solo para fundaciones"
            description={status === 'error' ? 'Reintenta o cierra sesión desde el panel de acceso.' : 'Entra con la cuenta de tu fundación.'}
            action={<Button variant="ink" href={paths.jornadas}>Ver jornadas públicas</Button>}
          />
        </Pagina>
      }
    >
      {organizationId ? <Gestion organizacionId={organizationId} /> : null}
    </RequireRole>
  )
}

function Gestion({ organizacionId }: { organizacionId: string }) {
  const [jornadas, setJornadas] = useState<JornadaConInscripciones[] | null>(null)
  const [error, setError] = useState(false)
  const [intento, setIntento] = useState(0)

  useEffect(() => {
    let vigente = true
    cargarMisJornadas(organizacionId)
      .then((j) => {
        if (!vigente) return
        setJornadas(j)
        setError(false)
      })
      .catch(() => vigente && setError(true))
    return () => {
      vigente = false
    }
  }, [organizacionId, intento])

  const recargar = () => setIntento((n) => n + 1)

  return (
    <Pagina ancho="ancha" atras={paths.fundacion}>
      <Encabezado
        titulo="Mis jornadas"
        descripcion="Revisa las inscripciones de tus voluntarios."
        accion={<Button href={paths.fundacionVoluntariado} icon={<IconPlus />}>Convocar voluntariado</Button>}
      />

      {error ? (
        <EmptyState title="No se pudieron cargar" action={<Button variant="ink" onClick={recargar}>Reintentar</Button>} />
      ) : jornadas === null ? (
        <CocoLoading title="Cargando jornadas…" size={88} />
      ) : jornadas.length === 0 ? (
        <EmptyState
          title="Aún no hay jornadas"
          description="Abre una con fecha, lugar y cupos."
          pose="saludando"
          action={<Button href={paths.fundacionVoluntariado} icon={<IconPlus />}>Convocar voluntariado</Button>}
        />
      ) : (
        <ul className="jor-list">
          {jornadas.map((j) => (
            <li key={j.id}>
              <TarjetaJornada jornada={j} onCambio={recargar} />
            </li>
          ))}
        </ul>
      )}
    </Pagina>
  )
}

function TarjetaJornada({ jornada, onCambio }: { jornada: JornadaConInscripciones; onCambio: () => void }) {
  const inscripciones = [...(jornada.inscripciones_jornada ?? [])].sort((a, b) => a.creada_en.localeCompare(b.creada_en))
  const porRevisar = inscripciones.filter((i) => i.estado === 'pendiente').length
  return (
    <Card className="jor-item">
      <div className="jor-item__head">
        <h2 className="jor-item__title">{jornada.titulo}</h2>
        {porRevisar > 0 ? <Chip tone="yellow">{porRevisar} por revisar</Chip> : null}
      </div>
      {jornada.es_ejemplo ? <SampleBadge /> : null}
      <p className="jor-muted">{formatoHorario(jornada.inicia_en, jornada.termina_en)}</p>
      <ProgressBar
        value={jornada.ocupados}
        max={jornada.cupos}
        label="Cupos"
        detail={`${jornada.ocupados} de ${jornada.cupos}`}
        tone="ink"
        size="sm"
      />
      {inscripciones.length === 0 ? (
        <p className="jor-muted">Sin inscripciones todavía.</p>
      ) : (
        <ul className="jor-list jor-list--tight">
          {inscripciones.map((i) => (
            <FilaInscripcion key={i.id} inscripcion={i} onCambio={onCambio} />
          ))}
        </ul>
      )}
    </Card>
  )
}

const ACCIONES: Partial<Record<EstadoInscripcion, { estado: EstadoInscripcion; texto: string; variante: 'ink' | 'outline' }[]>> = {
  pendiente: [
    { estado: 'confirmada', texto: 'Aceptar', variante: 'ink' },
    { estado: 'rechazada', texto: 'Rechazar', variante: 'outline' },
  ],
  confirmada: [
    { estado: 'asistio', texto: 'Asistió', variante: 'ink' },
    { estado: 'no_asistio', texto: 'No asistió', variante: 'outline' },
  ],
}

function FilaInscripcion({ inscripcion, onCambio }: { inscripcion: Inscripcion; onCambio: () => void }) {
  const [enviando, setEnviando] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const acciones = ACCIONES[inscripcion.estado] ?? []

  const cambiar = async (estado: EstadoInscripcion) => {
    setFallo(null)
    setEnviando(true)
    try {
      await cambiarEstado(inscripcion.id, estado)
      onCambio()
    } catch (e) {
      setFallo(e instanceof Error ? e.message : 'No se pudo guardar.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <li className="jor-row">
      <div className="jor-item__head">
        <div className="jor-row__copy">
          <strong>{inscripcion.nombre_contacto}</strong>
          <span className="jor-muted">
            {inscripcion.asistentes} {inscripcion.asistentes === 1 ? 'persona' : 'personas'} · {inscripcion.contacto}
          </span>
        </div>
        <EstadoChip estado={inscripcion.estado} fundacion />
      </div>
      {acciones.length > 0 ? (
        <div className="jor-actions">
          {acciones.map((a) => (
            <Button key={a.estado} variant={a.variante} disabled={enviando} onClick={() => void cambiar(a.estado)}>
              {a.texto}
            </Button>
          ))}
        </div>
      ) : null}
      {inscripcion.estado === 'asistio' ? (
        <a className="section-link" href={paths.folio(inscripcion.id)}>Ver constancia para compartir</a>
      ) : null}
      {fallo ? <p className="jor-error" role="alert">{fallo}</p> : null}
    </li>
  )
}
