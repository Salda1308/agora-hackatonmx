import { useEffect, useRef, useState } from 'react'
import type { FormEvent, ReactNode, RefObject } from 'react'
import { registroPaths } from '../../auth/registro-routes'
import { useSession } from '../../auth/useSession'
import { Button } from '../../components/ui/Button'
import { Chip } from '../../components/ui/Chip'
import { CocoLoading } from '../../components/ui/CocoLoading'
import { EmptyState } from '../../components/ui/EmptyState'
import { describe } from '../../components/ui/describe'
import { Fila, Filtros, Hero, Lista, Mosaico, PanelRiel, Seccion, Tablero } from '../../components/dash/Dash'
import type { OpcionFiltro } from '../../components/dash/Dash'
import { paths } from '../../lib/router'
import { supabase } from '../../lib/supabase'
import { Marco } from '../fundacion/Marco'
import {
  ModeracionError,
  createModeracionApi,
  esperaLarga,
  filtrarAltas,
  filtrarBloqueados,
  fraseEstado,
  inicialDe,
  ordenarAltas,
  resumenModeracion,
  saludo,
  textoEspera,
  urgenciaAlta,
  validarMotivo,
} from './api'
import type { AltaPendiente, ContactoAlta, CuentaBloqueada, FiltroAltas, FiltroRol, ModeracionApi } from './api'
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

/** Lo que cada página necesita del panel: datos cargados, utilidades y las piezas compartidas de la cabecera. */
interface ContextoVista {
  api: ModeracionApi
  datos: DatosPanel
  ocupado: boolean
  ejecutar: (tarea: () => Promise<void>) => Promise<void>
  avisar: (tono: 'ok' | 'error', texto: string) => void
  recargar: () => void
  banner: ReactNode
  actualizar: ReactNode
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

/** Alta elegida en el Resumen para que Altas la abra ya seleccionada (la ruta no lleva parámetros). */
let preseleccion: string | null = null

function plural(n: number, uno: string, varios: string) {
  return n === 1 ? `1 ${uno}` : `${n} ${varios}`
}

function categoriaDe(alta: AltaPendiente) {
  return alta.org_categoria ? CATEGORIAS[alta.org_categoria] ?? alta.org_categoria : 'Sin categoría'
}

function rolDe(alta: Pick<AltaPendiente, 'rol'>) {
  return alta.rol === 'tienda' ? 'Tienda' : 'Fundación'
}

function nombreDe(alta: Pick<AltaPendiente, 'org_nombre'>) {
  return alta.org_nombre ?? 'Organización sin nombre'
}

/** Desplaza al elemento solo en pantallas sin riel lateral (menos de 1024 px), respetando movimiento reducido. */
function llevarA(el: HTMLElement | null) {
  if (!el || window.matchMedia('(min-width: 1024px)').matches) return
  const reducido = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  el.scrollIntoView({ block: 'start', behavior: reducido ? 'auto' : 'smooth' })
  el.focus({ preventScroll: true })
}

/* ---------- Iconos de los filtros ---------- */

const trazo = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const

function IconoTodas() {
  return (
    <svg viewBox="0 0 24 24" {...trazo}><rect x="4" y="4" width="7" height="7" rx="2" /><rect x="13" y="4" width="7" height="7" rx="2" /><rect x="4" y="13" width="7" height="7" rx="2" /><rect x="13" y="13" width="7" height="7" rx="2" /></svg>
  )
}

function IconoFundacion() {
  return (
    <svg viewBox="0 0 24 24" {...trazo}><path d="M3 11 12 4l9 7" /><path d="M5 10v10h14V10" /><path d="M12 17c-2.5-1.6-3.5-2.7-3.5-4a2 2 0 0 1 3.5-1.2A2 2 0 0 1 15.5 13c0 1.3-1 2.4-3.5 4Z" /></svg>
  )
}

function IconoTienda() {
  return (
    <svg viewBox="0 0 24 24" {...trazo}><path d="M5 8h14l-1 12H6L5 8Z" /><path d="M9 8V7a3 3 0 0 1 6 0v1" /></svg>
  )
}

function IconoRepetida() {
  return (
    <svg viewBox="0 0 24 24" {...trazo}><path d="M4 12a8 8 0 0 1 14-5.3L20 9" /><path d="M20 4v5h-5" /><path d="M20 12a8 8 0 0 1-14 5.3L4 15" /><path d="M4 20v-5h5" /></svg>
  )
}

function opcionesRol(resumen: ReturnType<typeof resumenModeracion>): OpcionFiltro[] {
  return [
    { valor: 'todas', etiqueta: 'Todas', cuenta: resumen.pendientes, icono: <IconoTodas /> },
    { valor: 'fundacion', etiqueta: 'Fundaciones', cuenta: resumen.fundaciones, icono: <IconoFundacion /> },
    { valor: 'tienda', etiqueta: 'Tiendas', cuenta: resumen.tiendas, icono: <IconoTienda /> },
  ]
}

/* ---------- Piezas compartidas ---------- */

function Urgencia({ creada, ahora }: { creada: string; ahora: Date }) {
  const u = urgenciaAlta(creada, ahora)
  if (u === 'urgente') return <Chip tone="red">Urgente</Chip>
  if (u === 'pronto') return <Chip tone="yellow">Pronto</Chip>
  return <Chip tone="lime">Reciente</Chip>
}

function Espera({ creada, ahora }: { creada: string; ahora: Date }) {
  const texto = textoEspera(creada, ahora)
  return esperaLarga(creada, ahora) ? <span className="mod-espera--larga">{texto}</span> : <>{texto}</>
}

function Cabecera({ vista, actualizar, extra }: { vista: VistaModeracion; actualizar: ReactNode; extra?: ReactNode }) {
  const encabezado = ENCABEZADOS[vista]
  return (
    <header className="mod-header">
      <div className="mod-header__copy">
        <h1 className="page-title">{encabezado.titulo}</h1>
        <p className="page-lead">{encabezado.texto}</p>
      </div>
      <div className="mod-header__acciones">
        {extra}
        {actualizar}
      </div>
    </header>
  )
}

/* ---------- Sesión ---------- */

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

  return <Panel key={user.id} api={api} vista={vista} />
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

  const banner = aviso && (aviso.vista === null || aviso.vista === vista) ? (
    <p
      ref={avisoRef}
      tabIndex={-1}
      className={`mod-banner mod-banner--${aviso.tono}`}
      role={aviso.tono === 'error' ? 'alert' : 'status'}
    >
      {aviso.texto}
    </p>
  ) : null

  const actualizar = (
    <Button variant="outline" disabled={ocupado || !datos} onClick={() => setRevision((n) => n + 1)}>
      Actualizar
    </Button>
  )

  if (!datos) {
    return (
      <Tablero>
        <Cabecera vista={vista} actualizar={actualizar} />
        {banner}
        {errorCarga ? (
          <EmptyState
            title="No se pudo cargar"
            description={errorCarga}
            action={<Button variant="ink" onClick={() => setRevision((n) => n + 1)}>Reintentar</Button>}
          />
        ) : (
          <CocoLoading title="Cargando moderación…" size={88} />
        )}
      </Tablero>
    )
  }

  const contexto: ContextoVista = {
    api,
    datos,
    ocupado,
    ejecutar,
    avisar: (tono, texto) => setAviso({ tono, texto, vista }),
    recargar: () => setRevision((n) => n + 1),
    banner,
    actualizar,
  }

  return vista === 'altas' ? <Altas {...contexto} /> : vista === 'bloqueos' ? <Bloqueos {...contexto} /> : <Resumen {...contexto} />
}

/* ---------- Resumen: banner, cola priorizada y riel de contexto ---------- */

const COLA_MAXIMA = 6

function Resumen({ datos, banner, actualizar }: ContextoVista) {
  const { altas, bloqueados } = datos
  const resumen = resumenModeracion(altas, bloqueados)
  const [ahora] = useState(() => new Date())
  const [tipo, setTipo] = useState<FiltroRol>('todas')

  const cola = filtrarAltas(ordenarAltas(altas), { rol: tipo, soloReincidentes: false })
  const visibles = cola.slice(0, COLA_MAXIMA)
  const reincidentes = ordenarAltas(altas).filter((a) => a.rechazos_previos > 0)
  const recientes = [...bloqueados]
    .sort((a, b) => new Date(b.creado_en).getTime() - new Date(a.creado_en).getTime())
    .slice(0, 3)
  const maximo = Math.max(resumen.fundaciones, resumen.tiendas, 1)

  const riel = (
    <>
      <PanelRiel titulo="Pendientes por rol" pie={<a className="mod-link" href={paths.moderacionAltas}>Ver todas las altas</a>}>
        <ul className="mod-barras">
          {[
            { clave: 'fundacion', etiqueta: 'Fundaciones', n: resumen.fundaciones },
            { clave: 'tienda', etiqueta: 'Tiendas', n: resumen.tiendas },
          ].map((r) => (
            <li key={r.clave} className="mod-barras__item">
              <span className="mod-barras__etiqueta">{r.etiqueta}</span>
              <span className="mod-barras__n">{r.n}</span>
              <span className="mod-barras__pista" aria-hidden="true">
                <span className={`mod-barras__relleno mod-barras__relleno--${r.clave}`} style={{ width: `${(r.n / maximo) * 100}%` }} />
              </span>
            </li>
          ))}
        </ul>
      </PanelRiel>

      <PanelRiel titulo="Reincidentes">
        {reincidentes.length === 0 ? (
          <p className="mod-muted">Nadie con rechazos previos en la cola.</p>
        ) : (
          <ul className="mod-compacta">
            {reincidentes.slice(0, 4).map((a) => (
              <li key={a.id} className="mod-compacta__item">
                <a className="mod-compacta__nombre" href={paths.moderacionAltas} onClick={() => { preseleccion = a.id }}>
                  {nombreDe(a)}
                </a>
                <span className="mod-muted">
                  {rolDe(a)} · {plural(a.rechazos_previos, 'rechazo previo', 'rechazos previos')}
                </span>
              </li>
            ))}
          </ul>
        )}
      </PanelRiel>

      <PanelRiel
        titulo="Bloqueos recientes"
        pie={<a className="mod-link" href={paths.moderacionBloqueos}>{plural(resumen.bloqueadas, 'cuenta bloqueada', 'cuentas bloqueadas')}: ver todas</a>}
      >
        {recientes.length === 0 ? (
          <p className="mod-muted">Sin cuentas bloqueadas.</p>
        ) : (
          <ul className="mod-compacta">
            {recientes.map((b) => (
              <li key={b.usuario_id} className="mod-compacta__item">
                <span className="mod-compacta__nombre">{b.correo}</span>
                <span className="mod-muted">{fecha.format(new Date(b.creado_en))}</span>
              </li>
            ))}
          </ul>
        )}
      </PanelRiel>
    </>
  )

  return (
    <Tablero riel={riel} etiquetaRiel="Contexto de moderación">
      {banner}
      <Hero
        tono="tinta"
        titulo={`${saludo(ahora.getHours())}, equipo`}
        texto={fraseEstado(altas, ahora)}
        accion={
          <>
            {resumen.pendientes > 0 ? <Button variant="primary" href={paths.moderacionAltas}>Revisar altas</Button> : null}
            {actualizar}
          </>
        }
        ilustracion={<img src="/coco/saludando.webp" alt="" width={168} height={168} />}
      />

      <Seccion
        id="mod-cola-titulo"
        titulo="Cola de revisión"
        nota="La solicitud más antigua va primero."
        accion={cola.length > COLA_MAXIMA ? <a className="mod-link" href={paths.moderacionAltas}>Ver las {cola.length}</a> : undefined}
      >
        <Filtros etiqueta="Filtrar por tipo" valor={tipo} onCambio={(v) => setTipo(v as FiltroRol)} opciones={opcionesRol(resumen)} />
        {visibles.length === 0 ? (
          <p className="mod-vacio-bloque">
            {altas.length === 0 ? 'Sin solicitudes por revisar. Todo al día.' : 'Ninguna solicitud de este tipo.'}
          </p>
        ) : (
          <Lista>
            {visibles.map((a) => (
              <Fila
                key={a.id}
                miniatura={<Mosaico tono={a.rol === 'tienda' ? 'azul' : 'amarillo'}>{inicialDe(a.org_nombre)}</Mosaico>}
                titulo={nombreDe(a)}
                meta={<>{rolDe(a)} · {categoriaDe(a)} · <Espera creada={a.creada_en} ahora={ahora} /></>}
                estado={<Urgencia creada={a.creada_en} ahora={ahora} />}
                accion={
                  <Button
                    variant="outline"
                    href={paths.moderacionAltas}
                    aria-label={`Revisar ${nombreDe(a)}`}
                    onClick={() => { preseleccion = a.id }}
                  >
                    Revisar
                  </Button>
                }
              />
            ))}
          </Lista>
        )}
      </Seccion>
    </Tablero>
  )
}

/* ---------- Altas: lista a la izquierda, detalle y decisión en el riel ---------- */

function Altas({ api, datos, ocupado, ejecutar, avisar, recargar, banner, actualizar }: ContextoVista) {
  const [filtro, setFiltro] = useState<FiltroAltas>({ rol: 'todas', soloReincidentes: false })
  const [seleccion, setSeleccion] = useState<string | null>(() => {
    const id = preseleccion
    preseleccion = null
    return id
  })
  const [ahora] = useState(() => new Date())

  const resumen = resumenModeracion(datos.altas, datos.bloqueados)
  const visibles = filtrarAltas(ordenarAltas(datos.altas), filtro)
  const filtrando = filtro.rol !== 'todas' || filtro.soloReincidentes
  const elegida = datos.altas.find((a) => a.id === seleccion) ?? null

  const conteo = filtrando
    ? `Mostrando ${visibles.length} de ${plural(datos.altas.length, 'solicitud', 'solicitudes')}`
    : plural(datos.altas.length, 'solicitud', 'solicitudes')

  const riel = elegida ? (
    <DetalleAlta
      key={elegida.id}
      alta={elegida}
      ahora={ahora}
      api={api}
      ocupado={ocupado}
      ejecutar={ejecutar}
      avisar={avisar}
      onTerminar={() => {
        setSeleccion(null)
        recargar()
      }}
    />
  ) : (
    <PanelRiel titulo="Detalle de la alta">
      <p className="mod-muted">Elige una solicitud de la lista para ver sus datos y decidir.</p>
      <ol className="mod-pasos">
        <li>Revisa los datos y el enlace de verificación.</li>
        <li>Consulta el contacto. La consulta queda registrada.</li>
        <li>Aprueba, o rechaza con un motivo.</li>
      </ol>
    </PanelRiel>
  )

  return (
    <Tablero riel={datos.altas.length === 0 ? undefined : riel} etiquetaRiel="Detalle de la alta">
      <Cabecera vista="altas" actualizar={actualizar} />
      {banner}

      {datos.altas.length === 0 ? (
        <EmptyState
          pose="saludando"
          title="Sin altas pendientes"
          description="No hay fundaciones ni tiendas esperando revisión en este momento."
        />
      ) : (
        <Seccion id="mod-lista-altas" titulo="Solicitudes" nota="La más antigua primero.">
          <div className="mod-filtrado">
            <Filtros
              etiqueta="Filtrar solicitudes"
              valor={filtro.rol}
              onCambio={(v) => setFiltro((f) => ({ ...f, rol: v as FiltroRol }))}
              opciones={opcionesRol(resumen)}
            />
            {resumen.reincidentes > 0 ? (
              <button
                type="button"
                className="dash-filtro"
                aria-pressed={filtro.soloReincidentes}
                onClick={() => setFiltro((f) => ({ ...f, soloReincidentes: !f.soloReincidentes }))}
              >
                <span className="dash-filtro__icono" aria-hidden="true"><IconoRepetida /></span>
                <span>Con rechazos previos</span>
                <span className="dash-filtro__cuenta">{resumen.reincidentes}</span>
              </button>
            ) : null}
          </div>

          <p className="mod-sr" role="status">{conteo}</p>

          {visibles.length === 0 ? (
            <div className="mod-vacio-filtro">
              <p className="mod-vacio-bloque">Ninguna solicitud coincide con el filtro.</p>
              <Button variant="outline" onClick={() => setFiltro({ rol: 'todas', soloReincidentes: false })}>
                Quitar filtros
              </Button>
            </div>
          ) : (
            <div className="mod-selectora">
              <Lista>
                {visibles.map((a) => {
                  const activa = a.id === seleccion
                  return (
                    <Fila
                      key={a.id}
                      miniatura={<Mosaico tono={a.rol === 'tienda' ? 'azul' : 'amarillo'}>{inicialDe(a.org_nombre)}</Mosaico>}
                      titulo={
                        <button
                          type="button"
                          className="mod-fila__abrir"
                          aria-pressed={activa}
                          onClick={() => setSeleccion(a.id)}
                        >
                          {nombreDe(a)}
                        </button>
                      }
                      meta={<>{rolDe(a)} · {categoriaDe(a)} · <Espera creada={a.creada_en} ahora={ahora} /></>}
                      estado={
                        <span className="mod-estado-fila">
                          {a.rechazos_previos > 0 ? <Chip tone="outline">{plural(a.rechazos_previos, 'rechazo previo', 'rechazos previos')}</Chip> : null}
                          <Urgencia creada={a.creada_en} ahora={ahora} />
                        </span>
                      }
                      accion={<span className="mod-fila__ir" aria-hidden="true">›</span>}
                    />
                  )
                })}
              </Lista>
            </div>
          )}
        </Seccion>
      )}
    </Tablero>
  )
}

function DetalleAlta({
  alta,
  ahora,
  api,
  ocupado,
  ejecutar,
  avisar,
  onTerminar,
}: {
  alta: AltaPendiente
  ahora: Date
  api: ModeracionApi
  ocupado: boolean
  ejecutar: (tarea: () => Promise<void>) => Promise<void>
  avisar: (tono: 'ok' | 'error', texto: string) => void
  onTerminar: () => void
}) {
  const [contacto, setContacto] = useState<ContactoAlta | null>(null)
  const [consultando, setConsultando] = useState(false)
  const [paso, setPaso] = useState<'ver' | 'aprobar' | 'rechazar'>('ver')
  const [motivo, setMotivo] = useState('')
  const [tocado, setTocado] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const raiz = useRef<HTMLDivElement>(null)
  const confirmacion = useRef<HTMLDivElement>(null)

  // En móvil el detalle queda debajo de la lista: se lleva a la vista al elegir una alta.
  useEffect(() => llevarA(raiz.current), [])
  useEffect(() => {
    if (paso === 'aprobar') confirmacion.current?.focus()
  }, [paso])

  const errorMotivo = validarMotivo(motivo)
  const esTienda = alta.rol === 'tienda'

  function consultar() {
    void ejecutar(async () => {
      setContacto(null)
      setConsultando(true)
      try {
        setContacto(await api.contacto(alta.id))
      } catch (e) {
        avisar('error', e instanceof Error ? e.message : 'No se pudo consultar.')
      } finally {
        setConsultando(false)
      }
    })
  }

  async function confirmar() {
    if (enviando) return
    if (paso === 'rechazar') {
      setTocado(true)
      if (errorMotivo) return
    }
    setEnviando(true)
    setFallo(null)
    try {
      if (paso === 'aprobar') {
        await api.aprobar(alta.id)
        avisar('ok', esTienda ? 'Tienda aprobada. Administración debe habilitar su cobro por separado.' : 'Fundación aprobada.')
      } else {
        await api.rechazar(alta.id, motivo)
        avisar('ok', 'Solicitud rechazada.')
      }
      onTerminar()
    } catch (e) {
      setFallo(e instanceof Error ? e.message : 'No se pudo completar.')
      setEnviando(false)
    }
  }

  function volver() {
    setPaso('ver')
    setFallo(null)
    setTocado(false)
  }

  const decision =
    paso === 'aprobar' ? (
      <div ref={confirmacion} tabIndex={-1} className="mod-decision">
        <h3>Confirmar aprobación</h3>
        <p>Confirmo que revisé la evidencia y que represento al equipo de Ágora.</p>
        {esTienda ? <p className="mod-muted">Administración deberá habilitar el cobro de esta tienda por separado.</p> : null}
        {fallo ? <p className="mod-field__error" role="alert">{fallo}</p> : null}
        <div className="mod-acciones">
          <Button disabled={enviando} onClick={() => void confirmar()}>{enviando ? 'Aprobando…' : 'Aprobar solicitud'}</Button>
          <Button variant="ghost" disabled={enviando} onClick={volver}>Volver</Button>
        </div>
      </div>
    ) : paso === 'rechazar' ? (
      <form
        className="mod-decision"
        noValidate
        onSubmit={(e: FormEvent) => {
          e.preventDefault()
          void confirmar()
        }}
      >
        <h3>Motivo del rechazo</h3>
        <div className="mod-field">
          <label htmlFor="mod-rechazo-motivo">La persona solicitante verá este motivo</label>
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
          <p id="mod-rechazo-motivo-ayuda" className="mod-field__hint">De 5 a 500 caracteres ({motivo.trim().length}/500).</p>
          {tocado && errorMotivo ? <p id="mod-rechazo-motivo-error" className="mod-field__error" role="alert">{errorMotivo}</p> : null}
        </div>
        {alta.rechazos_previos > 0 ? (
          <p className="mod-muted">
            Acumula {plural(alta.rechazos_previos, 'rechazo previo', 'rechazos previos')}. Con 3 rechazos ya no podrá volver a solicitar.
          </p>
        ) : null}
        {fallo ? <p className="mod-field__error" role="alert">{fallo}</p> : null}
        <div className="mod-acciones">
          <Button type="submit" disabled={enviando}>{enviando ? 'Rechazando…' : 'Rechazar solicitud'}</Button>
          <Button variant="ghost" disabled={enviando} onClick={volver}>Volver</Button>
        </div>
      </form>
    ) : (
      <div className="mod-decision">
        <h3>Decisión</h3>
        {contacto ? null : <p className="mod-muted">Para aprobar o rechazar, primero consulta el contacto.</p>}
        <div className="mod-acciones">
          <Button variant={contacto ? 'primary' : 'outline'} disabled={!contacto || ocupado} onClick={() => setPaso('aprobar')}>Aprobar</Button>
          <Button variant="outline" disabled={!contacto || ocupado} onClick={() => setPaso('rechazar')}>Rechazar</Button>
        </div>
      </div>
    )

  return (
    <div ref={raiz} tabIndex={-1} className="mod-detalle">
      <PanelRiel
        titulo={nombreDe(alta)}
        pie={
          <>
            {decision}
            <Button
              variant="ghost"
              className="mod-solo-movil"
              onClick={() => document.getElementById('mod-lista-altas')?.scrollIntoView({ block: 'start' })}
            >
              Volver a la lista
            </Button>
          </>
        }
      >
        <div className="mod-badges">
          <Chip tone={esTienda ? 'blue' : 'yellow'}>{rolDe(alta)}</Chip>
          <Chip tone="outline">{categoriaDe(alta)}</Chip>
          <Urgencia creada={alta.creada_en} ahora={ahora} />
        </div>

        <dl className="mod-datos">
          <dt>Recibida</dt><dd>{fecha.format(new Date(alta.creada_en))}</dd>
          <dt>Espera</dt><dd><Espera creada={alta.creada_en} ahora={ahora} /></dd>
          {alta.rechazos_previos > 0 ? <><dt>Historial</dt><dd>{plural(alta.rechazos_previos, 'rechazo previo', 'rechazos previos')}</dd></> : null}
          {alta.org_descripcion ? <><dt>Descripción</dt><dd className="mod-texto">{alta.org_descripcion}</dd></> : null}
          {alta.enlace ? (
            <>
              <dt>Verificación</dt>
              <dd><a className="mod-link" href={alta.enlace} target="_blank" rel="noopener noreferrer">Ver enlace de verificación</a></dd>
            </>
          ) : null}
        </dl>

        <div className="mod-contacto">
          <h3>Contacto</h3>
          {contacto ? (
            <dl className="mod-datos">
              <dt>Persona</dt><dd>{contacto.nombre_contacto}</dd>
              <dt>Correo</dt><dd>{contacto.correo}</dd>
              <dt>Teléfono</dt><dd>{contacto.telefono}</dd>
              <dt>Ciudad</dt><dd>{contacto.ciudad}</dd>
              {contacto.rfc ? <><dt>RFC</dt><dd>{contacto.rfc}</dd></> : null}
            </dl>
          ) : (
            <>
              <p className="mod-muted">Está oculto. Consultarlo queda registrado.</p>
              <Button variant="primary" disabled={ocupado} onClick={consultar}>
                {consultando ? 'Consultando contacto…' : 'Consultar contacto'}
              </Button>
            </>
          )}
        </div>
      </PanelRiel>
    </div>
  )
}

/* ---------- Bloqueos: cuentas en la lista, alta de bloqueo en el riel ---------- */

function Bloqueos({ api, datos, ocupado, ejecutar, avisar, recargar, banner, actualizar }: ContextoVista) {
  const [busqueda, setBusqueda] = useState('')
  const [desbloqueandoId, setDesbloqueandoId] = useState<string | null>(null)
  const cuentaRef = useRef<HTMLInputElement>(null)

  const bloqueados = datos.bloqueados
  const visibles = filtrarBloqueados(bloqueados, busqueda)
  const conBuscador = bloqueados.length >= 5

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

  const irAlFormulario = (
    <Button
      variant="primary"
      className="mod-solo-movil"
      onClick={() => {
        document.getElementById('mod-bloquear-panel')?.scrollIntoView({ block: 'start' })
        cuentaRef.current?.focus({ preventScroll: true })
      }}
    >
      Bloquear una cuenta
    </Button>
  )

  return (
    <Tablero
      riel={<BloquearCuenta api={api} ocupado={ocupado} avisar={avisar} recargar={recargar} cuentaRef={cuentaRef} />}
      etiquetaRiel="Bloquear una cuenta"
    >
      <Cabecera vista="bloqueos" actualizar={actualizar} extra={irAlFormulario} />
      {banner}

      {bloqueados.length === 0 ? (
        <EmptyState
          pose="volando-garrafon"
          title="Sin cuentas bloqueadas"
          description="Cuando bloquees una cuenta, aparecerá aquí para poder revisarla o desbloquearla."
        />
      ) : (
        <Seccion id="mod-lista-bloqueos" titulo="Cuentas con actividad suspendida" nota={plural(bloqueados.length, 'cuenta bloqueada', 'cuentas bloqueadas')}>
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
          ) : null}

          {visibles.length === 0 ? (
            <div className="mod-vacio-filtro">
              <p className="mod-vacio-bloque">Ninguna cuenta coincide con la búsqueda.</p>
              <Button variant="outline" onClick={() => setBusqueda('')}>Quitar búsqueda</Button>
            </div>
          ) : (
            <Lista>
              {visibles.map((b) => (
                <Fila
                  key={b.usuario_id}
                  miniatura={<Mosaico tono="rojo">{inicialDe(b.correo)}</Mosaico>}
                  titulo={<span className="mod-correo">{b.correo}</span>}
                  meta={`${fecha.format(new Date(b.creado_en))}${b.bloqueado_por ? ` · por ${b.bloqueado_por}` : ''}`}
                  extra={
                    <>
                      <p className="mod-motivo">{b.motivo ? b.motivo : 'Sin motivo registrado.'}</p>
                      <code className="mod-uuid">{b.usuario_id}</code>
                    </>
                  }
                  accion={
                    <Button
                      variant="outline"
                      disabled={ocupado}
                      aria-label={`Desbloquear ${b.correo}`}
                      onClick={() => desbloquear(b.usuario_id)}
                    >
                      {desbloqueandoId === b.usuario_id ? 'Desbloqueando…' : 'Desbloquear'}
                    </Button>
                  }
                />
              ))}
            </Lista>
          )}
        </Seccion>
      )}
    </Tablero>
  )
}

function BloquearCuenta({
  api,
  ocupado,
  avisar,
  recargar,
  cuentaRef,
}: {
  api: ModeracionApi
  ocupado: boolean
  avisar: (tono: 'ok' | 'error', texto: string) => void
  recargar: () => void
  cuentaRef: RefObject<HTMLInputElement | null>
}) {
  const [cuenta, setCuenta] = useState('')
  const [motivo, setMotivo] = useState('')
  const [tocado, setTocado] = useState(false)
  const [confirmando, setConfirmando] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const confirmacion = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (confirmando) confirmacion.current?.focus()
  }, [confirmando])

  const cuentaLimpia = cuenta.trim()
  const errorCuenta = !cuentaLimpia
    ? 'Escribe el identificador de la cuenta.'
    : UUID_RE.test(cuentaLimpia)
      ? null
      : 'Usa un identificador UUID válido de 36 caracteres.'
  const errorMotivo = validarMotivo(motivo)

  async function bloquear() {
    if (enviando) return
    setEnviando(true)
    setFallo(null)
    try {
      await api.bloquear(cuentaLimpia, motivo)
      setCuenta('')
      setMotivo('')
      setTocado(false)
      setConfirmando(false)
      avisar('ok', 'Cuenta bloqueada. Se detuvo su actividad.')
      recargar()
    } catch (e) {
      setFallo(e instanceof Error ? e.message : 'No se pudo completar.')
    } finally {
      setEnviando(false)
    }
  }

  return (
    <div id="mod-bloquear-panel" className="mod-bloquear">
      <PanelRiel titulo="Bloquear una cuenta">
        <p className="mod-muted">
          La cuenta no podrá donar, publicar, operar ni inscribirse mientras esté bloqueada. Queda registrado en auditoría.
        </p>

        {confirmando ? (
          <div ref={confirmacion} tabIndex={-1} className="mod-decision">
            <h3>Confirmar bloqueo</h3>
            <dl className="mod-datos">
              <dt>Cuenta</dt><dd><code className="mod-uuid">{cuentaLimpia}</code></dd>
              <dt>Motivo</dt><dd>{motivo.trim()}</dd>
            </dl>
            {fallo ? <p className="mod-field__error" role="alert">{fallo}</p> : null}
            <div className="mod-acciones">
              <Button disabled={enviando} onClick={() => void bloquear()}>{enviando ? 'Bloqueando…' : 'Bloquear cuenta'}</Button>
              <Button variant="ghost" disabled={enviando} onClick={() => { setConfirmando(false); setFallo(null) }}>Editar</Button>
            </div>
          </div>
        ) : (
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
                ref={cuentaRef}
                value={cuenta}
                onChange={(e) => setCuenta(e.target.value)}
                autoComplete="off"
                spellCheck={false}
                placeholder="00000000-0000-0000-0000-000000000000"
                required
                pattern="[0-9a-fA-F-]{36}"
                className="mod-mono-input"
              />
              <p id="mod-bloqueo-cuenta-ayuda" className="mod-field__hint">UUID de 36 caracteres visible en Mi cuenta.</p>
              {tocado && errorCuenta ? <p id="mod-bloqueo-cuenta-error" className="mod-field__error" role="alert">{errorCuenta}</p> : null}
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
              <p id="mod-bloqueo-motivo-ayuda" className="mod-field__hint">De 5 a 500 caracteres ({motivo.trim().length}/500).</p>
              {tocado && errorMotivo ? <p id="mod-bloqueo-motivo-error" className="mod-field__error" role="alert">{errorMotivo}</p> : null}
            </div>

            <Button type="submit" disabled={ocupado}>Revisar bloqueo</Button>
          </form>
        )}
      </PanelRiel>
    </div>
  )
}
