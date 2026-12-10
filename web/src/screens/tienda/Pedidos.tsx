import { useEffect, useMemo, useRef, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Chip } from '../../components/ui/Chip'
import { Coco } from '../../components/ui/Coco'
import { EmptyState } from '../../components/ui/EmptyState'
import { IconCheck } from '../../components/ui/icons'
import { Fila, Filtros, Hero, Lista, Mosaico, PanelRiel, Seccion, Tablero } from '../../components/dash/Dash'
import type { OpcionFiltro } from '../../components/dash/Dash'
import { categoryFor } from '../../features/requests/data'
import { requestVisual } from '../../lib/request-visuals'
import { formatoPesos } from '../fundacion/api'
import { vistaCobro } from '../cuenta/vista'
import { cargarMiCobro, cargarMiTienda, cargarPedidos, marcarListo } from './api'
import type { MiCobro, MiTienda, Pedido } from './api'
import { Recogida } from './Recogida'

type FiltroPedidos = 'preparando' | 'listo' | 'entregados' | 'todos'

const ESTADO: Record<Pedido['estado'], string> = {
  preparando: 'Por preparar', listo: 'Listo', recogido: 'Recogido', entregado: 'Entregado',
}

const VACIO_FILTRO: Record<FiltroPedidos, { titulo: string; texto: string }> = {
  preparando: { titulo: 'Nada por preparar', texto: 'Cuando alguien pague un pedido, aparece aquí para que lo prepares.' },
  listo: { titulo: 'Ningún pedido listo', texto: 'Al marcar un pedido como listo, queda esperando que la fundación lo recoja.' },
  entregados: { titulo: 'Aún no hay entregas', texto: 'Los pedidos aparecen aquí cuando confirmas su recogida.' },
  todos: { titulo: 'Sin pedidos por ahora', texto: 'Cuando alguien pague, el pedido aparece aquí.' },
}

const unidades = (p: Pedido) => p.articulos.reduce((n, a) => n + a.unidades, 0)
const esHoy = (iso: string) => new Date(iso).toDateString() === new Date().toDateString()
const fechaCorta = (iso: string) => new Date(iso).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

function pertenece(p: Pedido, f: FiltroPedidos) {
  if (f === 'todos') return true
  if (f === 'entregados') return p.estado === 'recogido' || p.estado === 'entregado'
  return p.estado === f
}

export function Pedidos({ tiendaId }: { tiendaId: string }) {
  const [tienda, setTienda] = useState<MiTienda | null>(null)
  const [pedidos, setPedidos] = useState<Pedido[] | null>(null)
  const [error, setError] = useState(false)
  const [intento, setIntento] = useState(0)
  const [actualizando, setActualizando] = useState(false)
  const [marcando, setMarcando] = useState<string | null>(null)
  const [fallo, setFallo] = useState<{ id: string; texto: string } | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const [filtro, setFiltro] = useState<FiltroPedidos>('preparando')
  const [recogiendo, setRecogiendo] = useState<string | null>(null)
  const [lecturaCobro, setLecturaCobro] = useState<{ tiendaId: string; dato: MiCobro | undefined } | null>(null)
  const cobro = lecturaCobro?.tiendaId === tiendaId ? lecturaCobro.dato : null
  const estadoCobro = vistaCobro(cobro)
  const lista = useRef<HTMLDivElement>(null)
  const riel = useRef<HTMLDivElement>(null)

  // TiendaArea monta Pedidos solo con el rol tienda. Un fallo del cobro no tapa los pedidos.
  useEffect(() => {
    let vigente = true
    cargarMiCobro()
      .then((dato) => vigente && setLecturaCobro({ tiendaId, dato }))
      .catch(() => vigente && setLecturaCobro({ tiendaId, dato: undefined }))
    return () => { vigente = false }
  }, [tiendaId, intento])

  useEffect(() => {
    let vigente = true
    Promise.all([cargarMiTienda(tiendaId), cargarPedidos()])
      .then(([t, p]) => {
        if (!vigente) return
        setTienda(t)
        setPedidos(p)
        setError(false)
        setActualizando(false)
      })
      .catch(() => {
        if (!vigente) return
        setError(true)
        setActualizando(false)
      })
    return () => {
      vigente = false
    }
  }, [tiendaId, intento])

  // Actualiza la lista cada 5 s para ver pedidos nuevos sin recargar; un fallo aquí no tapa la lista.
  useEffect(() => {
    let vigente = true
    const id = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return
      cargarPedidos()
        .then((p) => vigente && setPedidos(p))
        .catch(() => undefined)
    }, 5000)
    return () => {
      vigente = false
      window.clearInterval(id)
    }
  }, [tiendaId])

  const marcar = async (p: Pedido) => {
    setFallo(null)
    setAviso(null)
    setMarcando(p.id)
    try {
      await marcarListo(p.id)
      setAviso(`Listo: ${p.solicitud_titulo}. Confirma su recogida cuando llegue la fundación.`)
      // Recarga para traer el estado de recogida.
      setIntento((n) => n + 1)
    } catch (e) {
      setFallo({ id: p.id, texto: e instanceof Error ? e.message : 'No se pudo marcar.' })
    } finally {
      setMarcando(null)
    }
  }

  const resumen = useMemo(() => {
    const todos = pedidos ?? []
    const hoy = todos.filter((p) => esHoy(p.creado_en))
    return {
      porPreparar: todos.filter((p) => p.estado === 'preparando'),
      listos: todos.filter((p) => p.estado === 'listo'),
      entregados: todos.filter((p) => p.estado === 'recogido' || p.estado === 'entregado'),
      ventasHoy: hoy.reduce((n, p) => n + p.total_centavos, 0),
      pedidosHoy: hoy.length,
    }
  }, [pedidos])

  const visibles = useMemo(() => {
    const orden: Record<Pedido['estado'], number> = { preparando: 0, listo: 1, recogido: 2, entregado: 2 }
    return (pedidos ?? []).filter((p) => pertenece(p, filtro)).sort((a, b) =>
      orden[a.estado] - orden[b.estado]
      || (a.estado === 'preparando' ? a.creado_en.localeCompare(b.creado_en) : b.creado_en.localeCompare(a.creado_en)))
  }, [pedidos, filtro])

  const opciones: OpcionFiltro[] = [
    { valor: 'preparando', etiqueta: 'Por preparar', cuenta: resumen.porPreparar.length },
    { valor: 'listo', etiqueta: 'Listos', cuenta: resumen.listos.length },
    { valor: 'entregados', etiqueta: 'Entregados', cuenta: resumen.entregados.length },
    { valor: 'todos', etiqueta: 'Todos', cuenta: pedidos?.length ?? 0 },
  ]

  const irA = (f: FiltroPedidos) => {
    setFiltro(f)
    lista.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  const abrirRecogida = (id: string) => {
    setRecogiendo(id)
    riel.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  const actualizar = () => {
    setActualizando(true)
    setIntento((n) => n + 1)
  }

  const n = resumen.porPreparar.length
  const hero = pedidos === null
    ? { titulo: 'Tus pedidos', texto: error ? 'No pudimos cargarlos en este momento.' : tienda?.nombre ?? 'Cargando…', accion: null as null | { texto: string; ir: FiltroPedidos } }
    : n > 0
      ? { titulo: `Tienes ${n} ${n === 1 ? 'pedido' : 'pedidos'} por preparar`, texto: `${tienda?.nombre ?? 'Tu tienda'}. Marca cada pedido como listo cuando lo tengas empacado.`, accion: { texto: 'Ver por preparar', ir: 'preparando' as FiltroPedidos } }
      : resumen.listos.length > 0
        ? { titulo: 'Nada por preparar', texto: `${resumen.listos.length} ${resumen.listos.length === 1 ? 'pedido espera' : 'pedidos esperan'} a que la fundación llegue por ellos.`, accion: { texto: 'Ver listos', ir: 'listo' as FiltroPedidos } }
        : { titulo: 'Todo al día', texto: 'Cuando alguien pague, el pedido aparece aquí.', accion: null }

  const panelResumen = (
    <PanelRiel titulo="Resumen del día">
      <dl className="tda-resumen">
        <div><dt>Por preparar</dt><dd>{pedidos ? resumen.porPreparar.length : '…'}</dd></div>
        <div><dt>Listos para recoger</dt><dd>{pedidos ? resumen.listos.length : '…'}</dd></div>
        <div><dt>Pedidos de hoy</dt><dd>{pedidos ? resumen.pedidosHoy : '…'}</dd></div>
        <div className="tda-resumen__total"><dt>Ventas de hoy</dt><dd>{pedidos ? formatoPesos(resumen.ventasHoy) : '…'}</dd></div>
      </dl>
    </PanelRiel>
  )

  const panelRecogidas = (
    <PanelRiel titulo="Recogidas">
      {pedidos === null ? (
        <p className="tda-muted">{error ? 'No disponible por ahora.' : 'Cargando…'}</p>
      ) : resumen.listos.length === 0 ? (
        <p className="tda-muted">Cuando marques un pedido como listo, aquí confirmas la recogida con el código de la fundación.</p>
      ) : (
        <ul className="tda-compacta">
          {resumen.listos.map((p) => (
            <li key={p.id}>
              <div className="tda-compacta__txt">
                <strong>{p.organizacion_nombre}</strong>
                <span className="tda-muted">{p.solicitud_titulo}</span>
              </div>
              <Recogida pedido={p} abierto={recogiendo === p.id}
                onAbrir={() => setRecogiendo(p.id)} onCerrar={() => setRecogiendo(null)}
                onConfirmada={() => { setRecogiendo(null); setAviso('Recogida confirmada.'); setIntento((x) => x + 1) }} />
            </li>
          ))}
        </ul>
      )}
    </PanelRiel>
  )

  return (
    <Tablero etiquetaRiel="Resumen y recogidas" riel={<div ref={riel} className="tda-riel">{panelResumen}{panelRecogidas}</div>}>
      <Hero
        titulo={hero.titulo}
        texto={hero.texto}
        tono="rojo"
        accion={hero.accion ? <Button onClick={() => irA(hero.accion!.ir)}>{hero.accion.texto}</Button> : null}
        ilustracion={<Coco pose={n > 0 || pedidos === null ? 'caja-suministros' : 'pulgar-arriba'} size={168} />}
      />

      {tienda?.suspendida ? (
        <div className="tda-aviso" role="status">
          <Chip tone="yellow">Suspendida</Chip>
          <div>
            <strong>Tu tienda está suspendida</strong>
            <p>No recibirás pedidos nuevos hasta que el equipo de Ágora la reactive.</p>
          </div>
        </div>
      ) : null}

      {estadoCobro.advertencia ? (
        <div className="tda-aviso" role="status">
          <div>
            <strong>{estadoCobro.titulo}</strong>
            <p>{estadoCobro.texto}</p>
          </div>
        </div>
      ) : cobro === undefined ? <p className="tda-muted" role="status">{estadoCobro.texto}</p> : null}

      <div ref={lista} className="tda-ancla">
        <Seccion id="tda-pedidos" titulo="Pedidos"
          accion={<Button variant="outline" className="tda-refresh" disabled={actualizando} onClick={actualizar}>
            {actualizando ? 'Actualizando…' : 'Actualizar'}
          </Button>}>
          {pedidos ? <Filtros etiqueta="Estado del pedido" opciones={opciones} valor={filtro} onCambio={(v) => setFiltro(v as FiltroPedidos)} /> : null}
          {aviso ? <p className="tda-ok" role="status">{aviso}</p> : null}

          {error ? (
            <EmptyState title="No se pudieron cargar los pedidos" description="Revisa tu conexión y vuelve a intentar."
              action={<Button variant="ink" onClick={() => setIntento((x) => x + 1)}>Reintentar</Button>} />
          ) : pedidos === null ? (
            <ul className="dash-lista" aria-busy="true" aria-label="Cargando pedidos">
              {[0, 1, 2].map((i) => <li key={i} className="dash-fila tda-skel" aria-hidden="true"><span /><div><i /><i /></div></li>)}
            </ul>
          ) : visibles.length === 0 ? (
            <EmptyState pose="caja-suministros" title={VACIO_FILTRO[filtro].titulo} description={VACIO_FILTRO[filtro].texto}
              action={filtro !== 'todos' && pedidos.length > 0 ? <Button variant="outline" onClick={() => setFiltro('todos')}>Ver todos los pedidos</Button> : undefined} />
          ) : (
            <Lista>
              {visibles.map((p) => (
                <Fila key={p.id}
                  miniatura={<Mosaico tono={p.estado === 'preparando' ? 'amarillo' : 'crema'}>
                    <img src={requestVisual(categoryFor(p.solicitud_articulos))} alt="" loading="lazy" />
                  </Mosaico>}
                  titulo={p.solicitud_titulo}
                  meta={<>
                    <span className="tda-linea">{p.organizacion_nombre}</span>
                    <span className="tda-linea">{unidades(p)} {unidades(p) === 1 ? 'unidad' : 'unidades'} · <strong className="tda-monto">{formatoPesos(p.total_centavos)}</strong></span>
                  </>}
                  extra={<>
                    <p className="tda-detalle">{p.articulos.map((a) => `${a.unidades} × ${a.nombre}`).join(', ')} · {fechaCorta(p.creado_en)}</p>
                    {fallo?.id === p.id ? <p className="tda-error" role="alert">{fallo.texto}</p> : null}
                  </>}
                  estado={<Chip tone={p.estado === 'preparando' ? 'yellow' : p.estado === 'listo' ? 'lime' : 'outline'}>{ESTADO[p.estado]}</Chip>}
                  accion={p.estado === 'preparando' ? (
                    <Button variant="ink" icon={<IconCheck />} disabled={marcando !== null} onClick={() => void marcar(p)}>
                      {marcando === p.id ? 'Marcando…' : 'Marcar listo'}
                    </Button>
                  ) : p.estado === 'listo' && !p.bloqueada ? (
                    <Button variant="outline" onClick={() => abrirRecogida(p.id)}>Confirmar recogida</Button>
                  ) : null} />
              ))}
            </Lista>
          )}
        </Seccion>
      </div>
    </Tablero>
  )
}
