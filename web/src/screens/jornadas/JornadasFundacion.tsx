import { useEffect, useState } from 'react'
import { RequireRole } from '../../auth/RequireRole'
import { useSession } from '../../auth/useSession'
import { Button } from '../../components/ui/Button'
import { SampleBadge } from '../../components/ui/Chip'
import { Coco } from '../../components/ui/Coco'
import { CocoLoading } from '../../components/ui/CocoLoading'
import { EmptyState } from '../../components/ui/EmptyState'
import { ProgressBar } from '../../components/ui/Progress'
import { IconPlus } from '../../components/ui/icons'
import { Fila, Filtros, Hero, Lista, Mosaico, PanelRiel, Seccion } from '../../components/dash/Dash'
import { paths } from '../../lib/router'
import { cambiarEstado, cargarMisJornadas, formatoHorario } from './api'
import type { EstadoInscripcion, Inscripcion, JornadaConInscripciones } from './api'
import { Pagina } from '../fundacion/Pagina'
import { EstadoChip } from './JornadasArea'
import { coincide, contarPorFiltro, filtroInicial } from './inscripciones'
import type { FiltroInscripciones } from './inscripciones'
import './jornadas-fundacion.css'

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
  const [filtro, setFiltro] = useState<FiltroInscripciones | null>(null)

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
  const todas = (jornadas ?? []).flatMap((j) => j.inscripciones_jornada ?? [])
  const cuentas = contarPorFiltro(todas)
  // Mientras la persona no elija, se abre donde hay trabajo pendiente.
  const activo = filtro ?? filtroInicial(cuentas)
  const elegir = (f: FiltroInscripciones) => setFiltro(f)

  return (
    <main className="screen dash dash--riel jf">
      <div className="dash__main">
        <Hero
          tono="amarillo"
          titulo="Mis jornadas"
          texto={jornadas ? (cuentas['por-revisar'] > 0 ? `${cuentas['por-revisar']} ${cuentas['por-revisar'] === 1 ? 'inscripción espera' : 'inscripciones esperan'} tu respuesta.` : 'Estás al día con tus voluntarios.') : 'Revisa las inscripciones de tus voluntarios.'}
          accion={<Button variant="ink" href={paths.fundacionVoluntariado} icon={<IconPlus />}>Convocar voluntariado</Button>}
          ilustracion={<Coco pose="pulgar-arriba" size={168} />}
        />
        {error ? (
          <EmptyState title="No se pudieron cargar" action={<Button variant="ink" onClick={recargar}>Reintentar</Button>} />
        ) : jornadas === null ? (
          <CocoLoading title="Cargando jornadas…" size={88} />
        ) : jornadas.length === 0 ? (
          <EmptyState
            title="Aún no hay jornadas"
            description="Abre una con fecha, lugar y cupos para que lleguen voluntarios."
            pose="saludando"
            action={<Button href={paths.fundacionVoluntariado} icon={<IconPlus />}>Convocar voluntariado</Button>}
          />
        ) : (
          <>
            <Filtros
              etiqueta="Filtrar inscripciones"
              valor={activo}
              onCambio={(v) => elegir(v as FiltroInscripciones)}
              opciones={[
                { valor: 'por-revisar', etiqueta: 'Por revisar', cuenta: cuentas['por-revisar'] },
                { valor: 'aceptadas', etiqueta: 'Aceptadas', cuenta: cuentas.aceptadas },
                { valor: 'todas', etiqueta: 'Todas', cuenta: cuentas.todas },
              ]}
            />
            {jornadas.every((j) => !(j.inscripciones_jornada ?? []).some((i) => coincide(i, activo))) ? (
              <div className="jf-vacio">
                <p>
                  {activo === 'por-revisar' ? 'No hay inscripciones por revisar. Cuando alguien se inscriba, la verás aquí.'
                    : activo === 'aceptadas' ? 'Todavía no has aceptado inscripciones.'
                    : 'Aún no hay inscripciones en tus jornadas.'}
                </p>
                {activo !== 'todas' ? <Button variant="outline" className="fnd-btn-sm" onClick={() => elegir('todas')}>Ver todas</Button> : null}
              </div>
            ) : jornadas.map((j) => <SeccionJornada key={j.id} jornada={j} filtro={activo} onCambio={recargar} />)}
          </>
        )}
      </div>

      <aside className="dash__riel" aria-label="Resumen de jornadas">
        <PanelRiel titulo="Tus jornadas" pie={<Button variant="ghost" className="fnd-btn-sm" href={paths.fundacion}>Volver al panel</Button>}>
          {jornadas === null ? <p className="jf-nota">{error ? 'No disponible.' : 'Consultando…'}</p>
            : jornadas.length === 0 ? <p className="jf-nota">Aún no tienes jornadas.</p>
            : <ul className="jf-resumen">
              {jornadas.map((j) => {
                const porRevisar = (j.inscripciones_jornada ?? []).filter((i) => i.estado === 'pendiente').length
                return (
                  <li key={j.id}>
                    <a href={`#jornada-${j.id}`} onClick={(e) => { e.preventDefault(); document.getElementById(`jornada-${j.id}`)?.scrollIntoView({ block: 'start' }) }}>{j.titulo}</a>
                    <span>{j.ocupados} de {j.cupos} cupos{porRevisar > 0 ? ` · ${porRevisar} por revisar` : ''}</span>
                  </li>
                )
              })}
            </ul>}
        </PanelRiel>
      </aside>
    </main>
  )
}

function SeccionJornada({ jornada, filtro, onCambio }: { jornada: JornadaConInscripciones; filtro: FiltroInscripciones; onCambio: () => void }) {
  const todas = [...(jornada.inscripciones_jornada ?? [])].sort((a, b) => a.creada_en.localeCompare(b.creada_en))
  const visibles = todas.filter((i) => coincide(i, filtro))
  if (visibles.length === 0 && filtro !== 'todas') return null
  return (
    <div id={`jornada-${jornada.id}`} className="jf-jornada">
      <Seccion
        id={`jf-titulo-${jornada.id}`}
        titulo={jornada.titulo}
        nota={formatoHorario(jornada.inicia_en, jornada.termina_en)}
        accion={jornada.es_ejemplo ? <SampleBadge /> : undefined}
      >
        <div className="jf-cupos">
          <ProgressBar value={jornada.ocupados} max={Math.max(jornada.cupos, 1)} label="Cupos" detail={`${jornada.ocupados} de ${jornada.cupos}`} tone="ink" size="sm" />
        </div>
        {visibles.length === 0 ? <p className="jf-nota">Sin inscripciones todavía.</p> : (
          <Lista>
            {visibles.map((i) => <FilaInscripcion key={i.id} inscripcion={i} onCambio={onCambio} />)}
          </Lista>
        )}
      </Seccion>
    </div>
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
    <Fila
      miniatura={<Mosaico tono={inscripcion.estado === 'pendiente' ? 'amarillo' : 'lima'}>{inscripcion.nombre_contacto.trim().charAt(0).toUpperCase() || '?'}</Mosaico>}
      titulo={inscripcion.nombre_contacto}
      meta={`${inscripcion.asistentes} ${inscripcion.asistentes === 1 ? 'persona' : 'personas'} · ${inscripcion.contacto}`}
      estado={<EstadoChip estado={inscripcion.estado} fundacion />}
      accion={acciones.length > 0 ? (
        <div className="jf-acciones">
          {acciones.map((a) => (
            <Button key={a.estado} variant={a.variante} className="fnd-btn-sm" disabled={enviando} onClick={() => void cambiar(a.estado)}>
              {a.texto}
            </Button>
          ))}
        </div>
      ) : undefined}
      extra={
        <>
          {inscripcion.estado === 'asistio' ? <a className="section-link" href={paths.folio(inscripcion.id)}>Ver constancia para compartir</a> : null}
          {fallo ? <p className="jf-error" role="alert">{fallo}</p> : null}
        </>
      }
    />
  )
}
