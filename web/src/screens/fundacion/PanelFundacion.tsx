import { useState } from 'react'
import type { ReactNode } from 'react'
import { Button } from '../../components/ui/Button'
import { Chip, SampleBadge } from '../../components/ui/Chip'
import { Coco } from '../../components/ui/Coco'
import { CocoLoading } from '../../components/ui/CocoLoading'
import { ProgressBar } from '../../components/ui/Progress'
import { IconBox, IconHeart, IconList, IconPin, IconPlus } from '../../components/ui/icons'
import { Fila, Filtros, Hero, Lista, Mosaico, PanelRiel, Seccion } from '../../components/dash/Dash'
import type { OpcionFiltro } from '../../components/dash/Dash'
import { paths } from '../../lib/router'
import { cargarMisJornadas, formatoHorario } from '../jornadas/api'
import type { JornadaConInscripciones } from '../jornadas/api'
import { cargarMiOrganizacion, cargarMisSolicitudes, formatoPesos } from './api'
import type { MiSolicitud } from './api'
import { avanceDe, categoriaDe, contarProximas, esProxima, estadoVisible, fraseDeEstado, ordenarJornadas, resumenSolicitudes } from './panel'
import type { EstadoVisible, FiltroPanel } from './panel'
import { FilaRecogida, PendienteRecogida } from './Recepciones'
import { useRecogidas } from './useRecogidas'
import { useLectura } from './useLectura'
import './fundacion.css'
import './tablero.css'

const ESTADOS: Record<EstadoVisible, { texto: string; tono: 'lime' | 'yellow' | 'surface' | 'outline' }> = {
  abierta: { texto: 'Abierta', tono: 'lime' },
  'en-curso': { texto: 'En curso', tono: 'yellow' },
  completa: { texto: 'Completada', tono: 'surface' },
  borrador: { texto: 'Borrador', tono: 'outline' },
  cancelada: { texto: 'Cancelada', tono: 'outline' },
}

/** Cuántas filas de cada tipo se ven en "Todo"; cada vista propia las muestra todas. */
const RESUMEN = 4

/**
 * Panel de la fundación: banner con lo pendiente, filtros que separan cada tipo de cosa
 * (solicitudes, voluntariado, recogidas) y, a la derecha, el resumen y lo que hay por hacer.
 */
export function PanelFundacion({ organizacionId }: { organizacionId: string }) {
  const org = useLectura(() => cargarMiOrganizacion(organizacionId), [organizacionId])
  const solicitudes = useLectura(() => cargarMisSolicitudes(organizacionId), [organizacionId])
  const jornadas = useLectura(() => cargarMisJornadas(organizacionId), [organizacionId])
  const recogidas = useRecogidas()
  const [filtro, setFiltro] = useState<FiltroPanel>('todo')
  const [ahora] = useState(() => Date.now())

  const puedePublicar = org.dato ? org.dato.verificada && !org.dato.suspendida : true
  const bloqueo = puedePublicar ? {} : { 'aria-disabled': true as const }
  const resumen = solicitudes.dato ? resumenSolicitudes(solicitudes.dato) : null
  const proximas = jornadas.dato ? contarProximas(jornadas.dato, ahora) : null
  const porRevisar = jornadas.dato ? jornadas.dato.reduce((n, j) => n + (j.inscripciones_jornada ?? []).filter((i) => i.estado === 'pendiente').length, 0) : 0
  const pendientes = recogidas.pendientes
  const jornadasOrdenadas = jornadas.dato ? ordenarJornadas(jornadas.dato, ahora) : []

  const cargado = solicitudes.dato !== undefined && jornadas.dato !== undefined && !recogidas.cargando
  const frase = cargado
    ? fraseDeEstado({ abiertas: resumen?.abiertas ?? 0, recogidas: pendientes.length, porRevisar })
    : 'Preparando tu resumen…'

  const opciones: OpcionFiltro[] = [
    { valor: 'todo', etiqueta: 'Todo', icono: <IconList />, cuenta: (solicitudes.dato?.length ?? 0) + (jornadas.dato?.length ?? 0) + pendientes.length },
    { valor: 'solicitudes', etiqueta: 'Solicitudes', icono: <IconHeart />, cuenta: solicitudes.dato?.length ?? 0 },
    { valor: 'voluntariado', etiqueta: 'Voluntariado', icono: <IconPin />, cuenta: jornadas.dato?.length ?? 0 },
    { valor: 'recogidas', etiqueta: 'Recogidas', icono: <IconBox />, cuenta: pendientes.length },
  ]

  const actualizar = () => {
    solicitudes.reintentar()
    jornadas.reintentar()
    recogidas.actualizar()
  }
  const limite = filtro === 'todo' ? RESUMEN : undefined
  const verTodo = (destino: FiltroPanel) => (
    <Button variant="ghost" className="fnd-btn-sm" onClick={() => setFiltro(destino)}>Ver todo</Button>
  )

  const secRecogidas = (
    <Seccion id="pf-recogidas" titulo="Recogidas por confirmar" nota="Muestra el código en la tienda; la tienda lo teclea para confirmar.">
      {recogidas.error ? <Fallo texto="No se pudieron consultar las recogidas." onReintentar={recogidas.actualizar} />
        : recogidas.cargando ? <CocoLoading title="Consultando recogidas…" size={56} />
        : pendientes.length === 0 ? <Vacio texto="No tienes recogidas pendientes. Aparecen cuando una tienda prepara un pedido tuyo." />
        : <Lista>{pendientes.map((r) => <FilaRecogida key={r.id} recogida={r} />)}</Lista>}
    </Seccion>
  )

  const lista = solicitudes.dato ?? []
  const filasSolicitudes = limite ? lista.slice(0, limite) : lista
  const secSolicitudes = (
    <Seccion
      id="pf-solicitudes"
      titulo="Solicitudes"
      nota="Lo que pides a las tiendas para tu fundación."
      accion={filtro === 'todo' && lista.length > RESUMEN ? verTodo('solicitudes') : <Button variant="outline" className="fnd-btn-sm" href={paths.tiendas} {...bloqueo}>Nueva solicitud</Button>}
    >
      {solicitudes.error ? <Fallo texto="No se pudieron cargar tus solicitudes." onReintentar={solicitudes.reintentar} />
        : !solicitudes.dato ? <CocoLoading title="Cargando solicitudes…" size={56} />
        : lista.length === 0 ? <Vacio texto="Aún no pides nada. Elige una tienda, escoge artículos de su catálogo y publícalos." accion={<Button variant="outline" className="fnd-btn-sm" href={paths.tiendas} {...bloqueo}>Elegir una tienda</Button>} />
        : <Lista>{filasSolicitudes.map((s) => <FilaSolicitud key={s.id} solicitud={s} />)}</Lista>}
    </Seccion>
  )

  const filasJornadas = limite ? jornadasOrdenadas.slice(0, limite) : jornadasOrdenadas
  const secJornadas = (
    <Seccion
      id="pf-jornadas"
      titulo="Voluntariado"
      nota="Jornadas que convocaste y sus cupos."
      accion={filtro === 'todo' && jornadasOrdenadas.length > RESUMEN ? verTodo('voluntariado') : <Button variant="outline" className="fnd-btn-sm" href={paths.fundacionJornadas}>Gestionar</Button>}
    >
      {jornadas.error ? <Fallo texto="No se pudieron cargar tus jornadas." onReintentar={jornadas.reintentar} />
        : !jornadas.dato ? <CocoLoading title="Cargando jornadas…" size={56} />
        : jornadasOrdenadas.length === 0 ? <Vacio texto="Aún no convocas voluntariado. Abre una jornada con fecha, lugar y cupos." accion={<Button variant="outline" className="fnd-btn-sm" href={paths.fundacionVoluntariado} {...bloqueo}>Convocar voluntariado</Button>} />
        : <Lista>{filasJornadas.map((j) => <FilaJornada key={j.id} jornada={j} ahora={ahora} />)}</Lista>}
    </Seccion>
  )

  const hayTodo = cargado && (lista.length > 0 || jornadasOrdenadas.length > 0 || pendientes.length > 0)

  return (
    <main className="screen dash pf">
      <div className="pf__hero">
        <Hero
          titulo={org.dato ? `Hola, ${org.dato.nombre}` : 'Hola'}
          texto={frase}
          accion={<Button href={paths.fundacionPublicar} icon={<IconPlus />} {...bloqueo}>Publicar</Button>}
          ilustracion={<Coco pose="saludando" size={168} />}
        />
        {org.dato && !puedePublicar ? (
          <div className="fnd-aviso" role="status">
            <Chip tone="yellow">{org.dato.suspendida ? 'Suspendida' : 'En revisión'}</Chip>
            <p><strong>{org.dato.suspendida ? 'Tu fundación está suspendida.' : 'Verificación pendiente.'}</strong> Podrás publicar cuando el equipo de Ágora la active.</p>
          </div>
        ) : null}
      </div>

      <aside className="dash__riel pf__riel" aria-label="Resumen y pendientes">
        <PanelRiel titulo="Resumen" pie={<Button variant="ghost" className="fnd-btn-sm" href={paths.fundacionJornadas}>Gestionar jornadas</Button>}>
          <dl className="pf-resumen">
            <Dato etiqueta="Solicitudes abiertas" valor={resumen?.abiertas} />
            <Dato etiqueta="En curso" valor={resumen?.enCurso} />
            <Dato etiqueta="Completadas" valor={resumen?.completadas} />
            <Dato etiqueta="Próximas jornadas" valor={proximas} />
          </dl>
        </PanelRiel>
        <PanelRiel titulo="Por hacer" pie={<Button variant="outline" className="fnd-btn-sm" onClick={actualizar}>Actualizar</Button>}>
          {pendientes.length === 0 && porRevisar === 0 ? (
            <p className="pf-nota">{cargado ? 'Nada pendiente por ahora.' : 'Consultando…'}</p>
          ) : (
            <ul className="pf-pendientes">
              {pendientes.map((r) => <PendienteRecogida key={r.id} recogida={r} />)}
              {porRevisar > 0 ? (
                <li className="pf-pendiente">
                  <span className="pf-pendiente__icono pf-pendiente__icono--azul" aria-hidden="true"><IconPin /></span>
                  <div className="pf-pendiente__texto">
                    <strong>{porRevisar} {porRevisar === 1 ? 'inscripción' : 'inscripciones'} por revisar</strong>
                    <span>Voluntarios esperando tu respuesta</span>
                  </div>
                  <Button variant="outline" className="fnd-btn-sm" href={paths.fundacionJornadas}>Revisar</Button>
                </li>
              ) : null}
            </ul>
          )}
        </PanelRiel>
      </aside>

      <div className="pf__lista">
        <Filtros etiqueta="Ver por categoría" opciones={opciones} valor={filtro} onCambio={(v) => setFiltro(v as FiltroPanel)} />
        {filtro === 'todo' ? (
          cargado && !hayTodo ? (
            <Vacio
              grande
              texto="Aún no hay nada por aquí. Pide artículos a una tienda o convoca voluntarios para empezar."
              accion={<Button variant="outline" href={paths.fundacionPublicar} {...bloqueo}>Ver cómo publicar</Button>}
            />
          ) : (
            <>
              {pendientes.length > 0 || recogidas.error ? secRecogidas : null}
              {secSolicitudes}
              {secJornadas}
            </>
          )
        ) : filtro === 'solicitudes' ? secSolicitudes : filtro === 'voluntariado' ? secJornadas : secRecogidas}
      </div>
    </main>
  )
}

function FilaSolicitud({ solicitud: s }: { solicitud: MiSolicitud }) {
  const { total, pagadas, monto } = avanceDe(s)
  const estado = ESTADOS[estadoVisible(s)]
  const publica = s.estado === 'publicada' || s.estado === 'cerrada'
  const categoria = categoriaDe(s.titulo, ...s.solicitud_articulos.map((a) => a.nombre))
  return (
    <Fila
      miniatura={
        <Mosaico tono={categoria ? 'amarillo' : 'rojo'}>
          {categoria ? <img src={`/illustrations/${categoria}.svg`} alt="" /> : s.titulo.trim().charAt(0).toUpperCase() || 'S'}
        </Mosaico>
      }
      titulo={s.titulo}
      href={publica ? paths.request(s.id) : undefined}
      meta={<><span className="pf-tipo"><IconHeart />Solicitud</span>{s.tienda?.nombre ?? 'Tienda'} · {formatoPesos(monto)}</>}
      estado={<Chip tone={estado.tono}>{estado.texto}</Chip>}
      extra={
        <div className="pf-avance">
          <ProgressBar value={pagadas} max={Math.max(total, 1)} label="Unidades pagadas" detail={`${pagadas} de ${total}`} tone="ink" size="sm" />
          {s.es_ejemplo ? <SampleBadge /> : null}
        </div>
      }
    />
  )
}

function FilaJornada({ jornada: j, ahora }: { jornada: JornadaConInscripciones; ahora: number }) {
  const porRevisar = (j.inscripciones_jornada ?? []).filter((i) => i.estado === 'pendiente').length
  const proxima = esProxima(j, ahora)
  return (
    <Fila
      miniatura={<Mosaico tono="azul"><IconPin /></Mosaico>}
      titulo={j.titulo}
      meta={<><span className="pf-tipo"><IconPin />Voluntariado</span>{formatoHorario(j.inicia_en, j.termina_en)}</>}
      estado={
        <div className="pf-chips">
          <Chip tone={proxima ? 'lime' : 'surface'}>{proxima ? 'Próxima' : 'Realizada'}</Chip>
          {porRevisar > 0 ? <Chip tone="yellow">{porRevisar} por revisar</Chip> : null}
        </div>
      }
      extra={
        <div className="pf-avance">
          <ProgressBar value={j.ocupados} max={Math.max(j.cupos, 1)} label="Cupos" detail={`${j.ocupados} de ${j.cupos}`} tone="ink" size="sm" />
          {j.es_ejemplo ? <SampleBadge /> : null}
        </div>
      }
    />
  )
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: number | null | undefined }) {
  return (
    <div className="pf-dato">
      <dt>{etiqueta}</dt>
      <dd>{valor ?? '·'}</dd>
    </div>
  )
}

function Vacio({ texto, accion, grande }: { texto: string; accion?: ReactNode; grande?: boolean }) {
  return (
    <div className={`pf-vacio${grande ? ' pf-vacio--grande' : ''}`}>
      {grande ? <Coco pose="caja-suministros" size={120} /> : null}
      <p>{texto}</p>
      {accion}
    </div>
  )
}

function Fallo({ texto, onReintentar }: { texto: string; onReintentar: () => void }) {
  return (
    <div className="fnd-fallo" role="alert">
      <p>{texto}</p>
      <Button variant="outline" className="fnd-btn-sm" onClick={onReintentar}>Reintentar</Button>
    </div>
  )
}
