import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode, Ref } from 'react'
import { Lista, Fila, PanelRiel, Seccion, Tablero } from '../../components/dash/Dash'
import { Button } from '../../components/ui/Button'
import { SampleBadge } from '../../components/ui/Chip'
import { Coco } from '../../components/ui/Coco'
import { CocoLoading } from '../../components/ui/CocoLoading'
import { EmptyState } from '../../components/ui/EmptyState'
import { Field } from '../../components/ui/FormModal'
import { OrganizationAvatar } from '../../components/ui/OrganizationAvatar'
import { IconPin, IconPlus, IconSearch } from '../../components/ui/icons'
import { Stepper } from '../../components/ui/Stepper'
import { describe } from '../../components/ui/describe'
import { useSession } from '../../auth/useSession'
import { paths } from '../../lib/router'
import { cargarCatalogo, cargarMiOrganizacion, formatoPesos, publicarSolicitud } from '../fundacion/api'
import type { ArticuloCatalogo } from '../fundacion/api'
import { useLectura } from '../fundacion/useLectura'
import { cargarTienda } from './api'
import { descripcionDe, portadaDe } from './directorio'
import type { TiendaPublica } from './directorio'
import {
  borradorDe, buscarArticulos, cambiarCantidad, DESCRIPCION_MAX, elegidosDe, etiquetaUnidades, guardarBorrador,
  hayErrores, ilustracionDe, limpiarBorrador, MAX_UNIDADES, PASOS, puedePublicar, TITULO_MAX, totalCentavos,
  totalUnidades, validarImagen, validarPaso,
} from './solicitud'
import type { Cantidades, ErroresPaso, Paso } from './solicitud'

/** Pasos 2 a 4 de la solicitud, en la página de la tienda. Carga la tienda y comprueba que la fundación pueda publicar. */
export function SolicitudFlujo({ slug }: { slug: string }) {
  const { organizationId } = useSession()
  const tienda = useLectura(() => cargarTienda(slug), [slug])
  const org = useLectura(() => (organizationId ? cargarMiOrganizacion(organizationId) : Promise.resolve(null)), [organizationId])

  const fallo = tienda.error || org.error
  if (fallo) {
    return (
      <Tablero>
        <EmptyState title="No se pudo cargar la tienda" action={<Button variant="ink" onClick={() => { tienda.reintentar(); org.reintentar() }}>Reintentar</Button>} />
      </Tablero>
    )
  }
  if (tienda.dato === undefined || org.dato === undefined || (tienda.dato && tienda.dato.slug !== slug)) {
    return <Tablero><CocoLoading title="Abriendo la tienda…" size={88} /></Tablero>
  }
  if (tienda.dato === null) {
    return (
      <Tablero>
        <EmptyState title="No encontramos esta tienda" description="Puede que ya no esté disponible." action={<Button variant="ink" href={paths.tiendas}>Ver tiendas</Button>} />
      </Tablero>
    )
  }
  if (!organizationId || !org.dato || !puedePublicar(org.dato)) {
    return (
      <Tablero>
        <EmptyState
          title={org.dato?.suspendida ? 'Tu fundación está suspendida' : 'Verificación pendiente'}
          description="Podrás publicar solicitudes cuando el equipo de Ágora active tu fundación."
          action={<Button variant="ink" href={paths.fundacion}>Ir a mi panel</Button>}
        />
      </Tablero>
    )
  }
  return <Solicitud key={tienda.dato.id} tienda={tienda.dato} organizacionId={organizationId} />
}

function Solicitud({ tienda, organizacionId }: { tienda: TiendaPublica; organizacionId: string }) {
  const previo = borradorDe(organizacionId, tienda.id)
  const [paso, setPaso] = useState<Paso>(2)
  const [cantidades, setCantidades] = useState<Cantidades>(previo?.cantidades ?? {})
  const [titulo, setTitulo] = useState(previo?.titulo ?? '')
  const [descripcion, setDescripcion] = useState(previo?.descripcion ?? '')
  const [mananaISO] = useState(() => new Date(Date.now() + 86400000).toLocaleDateString('en-CA'))
  const [topeISO] = useState(() => new Date(Date.now() + 20 * 86400000).toLocaleDateString('en-CA'))
  const [fechaLimite, setFechaLimite] = useState(previo?.fechaLimite && previo.fechaLimite >= mananaISO && previo.fechaLimite <= topeISO ? previo.fechaLimite : topeISO)
  const [imagen, setImagen] = useState<File | null>(previo?.imagen ?? null)
  const [errorImagen, setErrorImagen] = useState<string | null>(null)
  const [errores, setErrores] = useState<ErroresPaso>({})
  const [publicando, setPublicando] = useState(false)
  const [errorPublicar, setErrorPublicar] = useState<string | null>(null)
  const [publicada, setPublicada] = useState(false)
  const catalogo = useLectura(() => cargarCatalogo(tienda.id), [tienda.id])

  useEffect(() => {
    if (!publicada) guardarBorrador({ organizacionId, tiendaId: tienda.id, cantidades, titulo, descripcion, imagen, fechaLimite })
  }, [organizacionId, tienda.id, cantidades, titulo, descripcion, imagen, fechaLimite, publicada])

  const primero = useRef(true)
  useEffect(() => {
    if (primero.current) {
      primero.current = false
      return
    }
    window.scrollTo(0, 0)
    document.getElementById('sol-h1')?.focus()
  }, [paso, publicada])

  const lista = useMemo(() => catalogo.dato ?? [], [catalogo.dato])
  const elegidos = useMemo(() => elegidosDe(lista, cantidades), [lista, cantidades])
  const unidades = totalUnidades(elegidos)
  const total = totalCentavos(elegidos)
  const datos = { cantidades, catalogo: lista, titulo, descripcion, errorImagen }

  const ir = (siguiente: Paso) => {
    setErrores({})
    setPaso(siguiente)
  }
  const avanzar = (desde: 2 | 3) => {
    const encontrados = validarPaso(desde, datos)
    if (hayErrores(encontrados)) {
      setErrores(encontrados)
      return
    }
    ir((desde + 1) as Paso)
  }

  const elegirImagen = (archivo: File | undefined) => {
    if (!archivo) return
    const problema = validarImagen(archivo)
    setErrorImagen(problema)
    if (!problema) setImagen(archivo)
  }

  const publicar = async () => {
    if (publicando) return
    const encontrados = validarPaso(4, datos)
    if (hayErrores(encontrados)) {
      setErrores(encontrados)
      return
    }
    setPublicando(true)
    setErrorPublicar(null)
    try {
      await publicarSolicitud({
        tiendaId: tienda.id,
        titulo: titulo.trim(),
        descripcion: descripcion.trim(),
        articulos: elegidos.map((a) => ({ articulo_id: a.id, cantidad: a.cantidad })),
        imagen,
        fechaLimite,
      })
      limpiarBorrador()
      setPublicada(true)
    } catch (e) {
      setErrorPublicar(e instanceof Error ? e.message : 'No se pudo publicar.')
    } finally {
      setPublicando(false)
    }
  }

  if (publicada) {
    return (
      <Tablero>
        <div className="sol-raiz sol-exito">
          <Coco size={120} />
          <h1 id="sol-h1" tabIndex={-1} className="page-title">¡Solicitud publicada!</h1>
          <p className="page-lead">Ya aparece en el directorio de donaciones. Te avisamos cuando lleguen aportes.</p>
          <div className="sol-nav">
            <Button size="lg" href={paths.fundacion}>Ir a mi panel</Button>
            <Button variant="outline" href={paths.tiendas}>Pedir otra cosa</Button>
          </div>
        </div>
      </Tablero>
    )
  }

  const riel = (
    <div id="sol-riel">
      <PanelRiel
        titulo="Tu solicitud"
        pie={
          <>
            <dl className="sol-totales">
              <div><dt>{etiquetaUnidades(unidades)}</dt><dd>{unidades} u</dd></div>
              <div className="sol-totales__total"><dt>Total</dt><dd>{formatoPesos(total)}</dd></div>
            </dl>
            {paso === 2 ? (
              <>
                <Button size="lg" disabled={unidades === 0} onClick={() => avanzar(2)} className="sol-riel__continuar">Continuar</Button>
                {unidades === 0 ? <p className="sol-nota">Agrega artículos del catálogo para continuar.</p> : null}
              </>
            ) : (
              <Button variant="ghost" onClick={() => ir(2)}>Editar artículos</Button>
            )}
          </>
        }
      >
        <p className="sol-riel__tienda">{tienda.nombre}</p>
        {elegidos.length === 0 ? (
          <p className="sol-vacio">Aún no eliges nada.</p>
        ) : (
          <ul className="sol-lineas">
            {elegidos.map((a) => (
              <li key={a.id}>
                <div className="sol-lineas__texto">
                  <span className="sol-lineas__nombre">{a.nombre}</span>
                  <span className="sol-lineas__sub">{formatoPesos(a.precio_centavos)} / {a.unidad}</span>
                </div>
                {paso === 2 ? (
                  <Cantidad nombre={a.nombre} valor={a.cantidad} onCambio={(d) => setCantidades((c) => cambiarCantidad(c, a.id, d))} compacta />
                ) : (
                  <span className="sol-lineas__cant">{a.cantidad} u</span>
                )}
                <span className="sol-lineas__total">{formatoPesos(a.cantidad * a.precio_centavos)}</span>
              </li>
            ))}
          </ul>
        )}
      </PanelRiel>
    </div>
  )

  return (
    <>
      <Tablero riel={riel} etiquetaRiel="Tu solicitud">
        <div className="sol-raiz">
          <Stepper current={paso} total={PASOS.length} title={PASOS[paso - 1]} />
          {paso === 2 ? (
            <Menu
              tienda={tienda}
              catalogo={catalogo.dato}
              error={catalogo.error}
              reintentar={catalogo.reintentar}
              cantidades={cantidades}
              onCambio={(id, delta) => setCantidades((c) => cambiarCantidad(c, id, delta))}
            />
          ) : null}
          {paso === 3 ? (
            <Detalles
              fechaLimite={fechaLimite} mananaISO={mananaISO} topeISO={topeISO} onFechaLimite={setFechaLimite}
              titulo={titulo} descripcion={descripcion} imagen={imagen} errorImagen={errorImagen} errores={errores}
              onTitulo={setTitulo} onDescripcion={setDescripcion} onImagen={elegirImagen}
              onQuitarImagen={() => { setImagen(null); setErrorImagen(null) }}
              onAtras={() => ir(2)} onSiguiente={() => avanzar(3)}
            />
          ) : null}
          {paso === 4 ? (
            <Revisar
              tienda={tienda} titulo={titulo} descripcion={descripcion} imagen={imagen} fechaLimite={fechaLimite}
              error={errorPublicar} publicando={publicando}
              onEditar={ir} onAtras={() => ir(3)} onPublicar={() => void publicar()}
            />
          ) : null}
        </div>
      </Tablero>
      {paso === 2 && unidades > 0 ? (
        <div className="sol-barra" role="region" aria-label="Resumen de tu solicitud">
          <button type="button" className="sol-barra__resumen" onClick={() => document.getElementById('sol-riel')?.scrollIntoView({ block: 'start' })}>
            <span>{etiquetaUnidades(unidades)}</span>
            <strong>{formatoPesos(total)}</strong>
          </button>
          <Button onClick={() => avanzar(2)}>Continuar</Button>
        </div>
      ) : null}
    </>
  )
}

function Portada({ nombre, children }: { nombre: string; children?: ReactNode }) {
  const portada = portadaDe(nombre)
  return (
    <div className={`sol-portada sol-tono--${portada.tono}`} aria-hidden="true">
      <img src={portada.arte} alt="" />
      {children}
    </div>
  )
}

function Menu({ tienda, catalogo, error, reintentar, cantidades, onCambio }: {
  tienda: TiendaPublica
  catalogo: ArticuloCatalogo[] | undefined
  error: boolean
  reintentar: () => void
  cantidades: Cantidades
  onCambio: (id: string, delta: number) => void
}) {
  const [busqueda, setBusqueda] = useState('')
  const visibles = useMemo(() => buscarArticulos(catalogo ?? [], busqueda), [catalogo, busqueda])
  return (
    <>
      <header className="sol-tienda">
        <Portada nombre={tienda.nombre} />
        <div className="sol-tienda__logo"><OrganizationAvatar name={tienda.nombre} src={tienda.logo_url} /></div>
        <div className="sol-tienda__texto">
          <h1 id="sol-h1" tabIndex={-1}>{tienda.nombre}</h1>
          <p>{descripcionDe(tienda)}</p>
          <div className="sol-tienda__datos">
            {tienda.direccion_publica ? <span className="sol-tienda__zona"><IconPin />{tienda.direccion_publica}</span> : null}
            {tienda.es_ejemplo ? <SampleBadge /> : null}
          </div>
        </div>
        <Button variant="ghost" href={paths.tiendas} className="sol-tienda__cambiar">Cambiar de tienda</Button>
      </header>

      {error ? (
        <EmptyState title="No se pudo cargar el catálogo" action={<Button variant="ink" onClick={reintentar}>Reintentar</Button>} />
      ) : catalogo === undefined ? (
        <CocoLoading title="Cargando catálogo…" size={88} />
      ) : catalogo.length === 0 ? (
        <EmptyState title="Catálogo vacío" description="Esta tienda aún no tiene artículos para pedir." action={<Button variant="ink" href={paths.tiendas}>Elegir otra tienda</Button>} />
      ) : (
        <Seccion id="sol-catalogo" titulo="Catálogo" nota={catalogo.length === 1 ? '1 artículo' : `${catalogo.length} artículos`}>
          {catalogo.length > 6 ? (
            <label className="tnd-buscar__campo sol-buscar">
              <IconSearch />
              <input type="search" aria-label="Buscar artículo" placeholder="Buscar artículo" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
            </label>
          ) : null}
          {visibles.length === 0 ? (
            <p className="sol-vacio" role="status">Ningún artículo coincide con "{busqueda.trim()}".</p>
          ) : (
            <ul className="sol-prods">
              {visibles.map((a) => (
                <Producto key={a.id} articulo={a} cantidad={cantidades[a.id] ?? 0} onCambio={(delta) => onCambio(a.id, delta)} />
              ))}
            </ul>
          )}
        </Seccion>
      )}
    </>
  )
}

function Producto({ articulo, cantidad, onCambio }: { articulo: ArticuloCatalogo; cantidad: number; onCambio: (delta: number) => void }) {
  const ilustracion = ilustracionDe(articulo.nombre)
  const tono = portadaDe(articulo.nombre).tono
  return (
    <li className={`sol-prod${cantidad > 0 ? ' sol-prod--elegido' : ''}`}>
      <div className={`sol-prod__arte sol-tono--${tono}`} aria-hidden="true">
        {ilustracion ? <img src={ilustracion} alt="" loading="lazy" /> : <span>{articulo.nombre.trim().charAt(0).toUpperCase()}</span>}
      </div>
      <div className="sol-prod__cuerpo">
        <h3>{articulo.nombre}</h3>
        {articulo.descripcion ? <p className="sol-prod__desc">{articulo.descripcion}</p> : null}
        <p className="sol-prod__unidad">Por {articulo.unidad}</p>
      </div>
      <div className="sol-prod__pie">
        <strong className="sol-prod__precio">{formatoPesos(articulo.precio_centavos)}</strong>
        <ControlArticulo nombre={articulo.nombre} cantidad={cantidad} onCambio={onCambio} />
      </div>
    </li>
  )
}

/** "Agregar" mientras no haya unidades; después, el control +/-. El foco pasa al "+" para seguir con teclado. */
function ControlArticulo({ nombre, cantidad, onCambio }: { nombre: string; cantidad: number; onCambio: (delta: number) => void }) {
  const pidioFoco = useRef(false)
  const mas = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (pidioFoco.current && cantidad > 0) {
      mas.current?.focus()
      pidioFoco.current = false
    }
  }, [cantidad])
  if (cantidad === 0) {
    return (
      <button type="button" className="sol-agregar" aria-label={`Agregar ${nombre}`} onClick={() => { pidioFoco.current = true; onCambio(1) }}>
        <IconPlus />Agregar
      </button>
    )
  }
  return <Cantidad nombre={nombre} valor={cantidad} onCambio={onCambio} masRef={mas} />
}

function Cantidad({ nombre, valor, onCambio, compacta = false, masRef }: {
  nombre: string
  valor: number
  onCambio: (delta: number) => void
  compacta?: boolean
  masRef?: Ref<HTMLButtonElement>
}) {
  return (
    <div className={`sol-cant${compacta ? ' sol-cant--compacta' : ''}`} role="group" aria-label={`Cantidad de ${nombre}`}>
      <button type="button" aria-label={`Quitar una unidad de ${nombre}`} onClick={() => onCambio(-1)}>−</button>
      <span className="sol-cant__valor" aria-live="polite">{valor}</span>
      <button ref={masRef} type="button" aria-label={`Agregar una unidad de ${nombre}`} disabled={valor >= MAX_UNIDADES} onClick={() => onCambio(1)}>+</button>
    </div>
  )
}

function Navegacion({ atras, children }: { atras: () => void; children: ReactNode }) {
  return (
    <div className="sol-nav">
      <Button variant="outline" onClick={atras}>Atrás</Button>
      {children}
    </div>
  )
}

function Detalles({ fechaLimite, mananaISO, topeISO, onFechaLimite, titulo, descripcion, imagen, errorImagen, errores, onTitulo, onDescripcion, onImagen, onQuitarImagen, onAtras, onSiguiente }: {
  fechaLimite: string
  mananaISO: string
  topeISO: string
  onFechaLimite: (valor: string) => void
  titulo: string
  descripcion: string
  imagen: File | null
  errorImagen: string | null
  errores: ErroresPaso
  onTitulo: (valor: string) => void
  onDescripcion: (valor: string) => void
  onImagen: (archivo: File | undefined) => void
  onQuitarImagen: () => void
  onAtras: () => void
  onSiguiente: () => void
}) {
  const vistaPrevia = useMemo(() => (imagen ? URL.createObjectURL(imagen) : null), [imagen])
  useEffect(() => () => { if (vistaPrevia) URL.revokeObjectURL(vistaPrevia) }, [vistaPrevia])
  return (
    <section className="sol-paso" aria-labelledby="sol-h1">
      <header>
        <h1 id="sol-h1" tabIndex={-1} className="page-title">Cuéntale a los donantes</h1>
        <p className="page-lead">Un título claro y, si quieres, una frase sobre para qué es.</p>
      </header>
      <form className="sol-form" onSubmit={(e) => { e.preventDefault(); onSiguiente() }}>
        <Field id="sol-titulo" label="Título" hint="Corto y concreto. Ej. Pañales para noviembre" error={errores.titulo}>
          <input {...describe('sol-titulo', 'ayuda', errores.titulo)} value={titulo} maxLength={TITULO_MAX} required autoFocus onChange={(e) => onTitulo(e.target.value)} />
        </Field>
        <Field id="sol-descripcion" label="Para qué (opcional)" error={errores.descripcion}>
          <textarea {...describe('sol-descripcion', undefined, errores.descripcion)} value={descripcion} rows={3} maxLength={DESCRIPCION_MAX} onChange={(e) => onDescripcion(e.target.value)} />
        </Field>
        <Field id="sol-fecha-limite" label="Fecha límite" hint="Máximo 20 días. Al vencer, la tienda prepara solo lo pagado. Sin reembolsos.">
          <input {...describe('sol-fecha-limite', 'ayuda')} type="date" value={fechaLimite} min={mananaISO} max={topeISO} required onChange={(e) => onFechaLimite(e.target.value)} />
        </Field>
        <Field id="sol-imagen" label="Imagen (opcional)" hint="JPG, PNG o WebP de hasta 5 MB. Quitamos metadatos y ubicación. Sin imagen usamos una ilustración." error={errorImagen}>
          <input
            {...describe('sol-imagen', 'ayuda', errorImagen)}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            onChange={(e) => { onImagen(e.target.files?.[0]); e.target.value = '' }}
          />
        </Field>
        {vistaPrevia ? (
          <figure className="sol-foto">
            <img src={vistaPrevia} alt={`Vista previa de la imagen de ${titulo.trim() || 'la solicitud'}`} />
            <figcaption>
              <span>Así se recorta en la tarjeta</span>
              <Button variant="ghost" onClick={onQuitarImagen}>Quitar imagen</Button>
            </figcaption>
          </figure>
        ) : null}
        <Navegacion atras={onAtras}>
          <Button type="submit" size="lg">Siguiente</Button>
        </Navegacion>
      </form>
    </section>
  )
}

function Revisar({ fechaLimite, tienda, titulo, descripcion, imagen, error, publicando, onEditar, onAtras, onPublicar }: {
  tienda: TiendaPublica
  fechaLimite: string
  titulo: string
  descripcion: string
  imagen: File | null
  error: string | null
  publicando: boolean
  onEditar: (paso: Paso) => void
  onAtras: () => void
  onPublicar: () => void
}) {
  const vistaPrevia = useMemo(() => (imagen ? URL.createObjectURL(imagen) : null), [imagen])
  useEffect(() => () => { if (vistaPrevia) URL.revokeObjectURL(vistaPrevia) }, [vistaPrevia])
  return (
    <section className="sol-paso" aria-labelledby="sol-h1">
      <header>
        <h1 id="sol-h1" tabIndex={-1} className="page-title">Revisa y publica</h1>
        <p className="page-lead">Así lo verán los donantes. El precio queda fijo al publicar y ellos pagan directo a la tienda.</p>
      </header>
      <Lista>
        <Fila titulo={tienda.nombre} meta="Tienda" accion={<Button variant="ghost" href={paths.tiendas}>Cambiar</Button>} />
        <Fila titulo={titulo.trim()} meta="Título de la solicitud" accion={<Button variant="ghost" onClick={() => onEditar(3)}>Editar</Button>} />
        <Fila titulo={fechaLimite} meta="Fecha límite. Sin reembolsos." accion={<Button variant="ghost" onClick={() => onEditar(3)}>Editar</Button>} />
        <Fila titulo={descripcion.trim() || 'Sin descripción'} meta="Para qué" accion={<Button variant="ghost" onClick={() => onEditar(3)}>Editar</Button>} />
        <Fila
          titulo={imagen ? imagen.name : 'Sin imagen'}
          meta={imagen ? 'Imagen' : 'Imagen (usamos una ilustración)'}
          accion={<Button variant="ghost" onClick={() => onEditar(3)}>Editar</Button>}
          extra={vistaPrevia ? <img className="sol-revisar__foto" src={vistaPrevia} alt={`Vista previa de la imagen de ${titulo.trim()}`} /> : null}
        />
      </Lista>
      {error ? <p className="fm-alert" role="alert">{error}</p> : null}
      <Navegacion atras={onAtras}>
        <Button size="lg" onClick={onPublicar} disabled={publicando}>{publicando ? 'Publicando…' : 'Publicar solicitud'}</Button>
      </Navegacion>
    </section>
  )
}
