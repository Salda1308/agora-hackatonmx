import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent, Ref } from 'react'
import { Button } from '../../components/ui/Button'
import { Chip } from '../../components/ui/Chip'
import { Coco } from '../../components/ui/Coco'
import { EmptyState } from '../../components/ui/EmptyState'
import { FilePicker } from '../../components/ui/FilePicker'
import { Field } from '../../components/ui/FormModal'
import { describe } from '../../components/ui/describe'
import { IconPlus } from '../../components/ui/icons'
import { Fila, Filtros, Hero, Lista, Mosaico, PanelRiel, Seccion, Tablero } from '../../components/dash/Dash'
import type { OpcionFiltro } from '../../components/dash/Dash'
import { formatoPesos } from '../fundacion/api'
import { actualizarArticulo, agregarArticulos, cargarCatalogo, importarCatalogo } from './api'
import type { Articulo } from './api'
import { leerCsv, precioACentavos } from './csv'
import type { ResultadoCsv } from './csv'

const TONOS = ['amarillo', 'rojo', 'lima', 'azul', 'crema'] as const

/** Color estable por artículo, para que la lista no sea un muro de cuadros iguales. */
function tonoDe(nombre: string) {
  let h = 0
  for (const c of nombre) h = (h + c.codePointAt(0)!) % TONOS.length
  return TONOS[h]
}

export function Catalogo({ tiendaId }: { tiendaId: string }) {
  const [articulos, setArticulos] = useState<Articulo[] | null>(null)
  const [error, setError] = useState(false)
  const [intento, setIntento] = useState(0)
  const [aviso, setAviso] = useState<string | null>(null)
  const [unidad, setUnidad] = useState('todas')
  const campoNombre = useRef<HTMLInputElement>(null)
  const recargar = () => setIntento((n) => n + 1)

  useEffect(() => {
    let vigente = true
    cargarCatalogo(tiendaId)
      .then((a) => {
        if (!vigente) return
        setArticulos(a)
        setError(false)
      })
      .catch(() => vigente && setError(true))
    return () => {
      vigente = false
    }
  }, [tiendaId, intento])

  const listo = (texto: string) => {
    setAviso(texto)
    recargar()
  }

  const irAlAlta = () => {
    const campo = campoNombre.current
    campo?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    campo?.focus({ preventScroll: true })
  }

  const resumen = useMemo(() => {
    const todos = articulos ?? []
    const unidades = [...new Set(todos.map((a) => a.unidad))].sort((a, b) => a.localeCompare(b, 'es-MX'))
    return {
      vigentes: todos.filter((a) => a.activo).length,
      pausados: todos.filter((a) => !a.activo).length,
      unidades,
    }
  }, [articulos])

  const unidadActiva = resumen.unidades.includes(unidad) ? unidad : 'todas'
  const visibles = useMemo(() => (articulos ?? [])
    .filter((a) => unidadActiva === 'todas' || a.unidad === unidadActiva)
    .sort((a, b) => Number(b.activo) - Number(a.activo) || a.nombre.localeCompare(b.nombre, 'es-MX')),
  [articulos, unidadActiva])

  const opciones: OpcionFiltro[] = [
    { valor: 'todas', etiqueta: 'Todos', cuenta: articulos?.length ?? 0 },
    ...resumen.unidades.map((u) => ({ valor: u, etiqueta: u, cuenta: (articulos ?? []).filter((a) => a.unidad === u).length })),
  ]

  const riel = (
    <div className="tda-riel">
      <PanelRiel titulo="Resumen">
        <dl className="tda-resumen">
          <div><dt>Vigentes</dt><dd>{articulos ? resumen.vigentes : '…'}</dd></div>
          <div><dt>Pausados</dt><dd>{articulos ? resumen.pausados : '…'}</dd></div>
          <div className="tda-resumen__total"><dt>Total</dt><dd>{articulos ? articulos.length : '…'}</dd></div>
        </dl>
      </PanelRiel>
      <PanelRiel titulo="Agregar artículo">
        <NuevoArticulo tiendaId={tiendaId} campoNombre={campoNombre} onListo={listo} />
      </PanelRiel>
      <PanelRiel titulo="Subir CSV">
        <ImportarCsv tiendaId={tiendaId} existentes={articulos ?? []} onListo={listo} />
      </PanelRiel>
    </div>
  )

  return (
    <Tablero etiquetaRiel="Resumen y alta de artículos" riel={riel}>
      <Hero
        tono="amarillo"
        titulo="Tu catálogo"
        texto={articulos && articulos.length > 0
          ? `${resumen.vigentes} ${resumen.vigentes === 1 ? 'artículo vigente' : 'artículos vigentes'}. Las solicitudes ya publicadas conservan su precio.`
          : 'Agrega lo que vendes y las fundaciones lo verán al armar sus solicitudes.'}
        accion={<Button icon={<IconPlus />} onClick={irAlAlta}>Agregar artículo</Button>}
        ilustracion={<Coco pose="pulgar-arriba" size={168} />}
      />

      <Seccion id="tda-articulos" titulo="Artículos">
        {resumen.unidades.length > 1 ? (
          <Filtros etiqueta="Unidad del artículo" opciones={opciones} valor={unidadActiva} onCambio={setUnidad} />
        ) : null}
        {aviso ? <p className="tda-ok" role="status">{aviso}</p> : null}

        {error ? (
          <EmptyState title="No se pudo cargar el catálogo" description="Revisa tu conexión y vuelve a intentar."
            action={<Button variant="ink" onClick={recargar}>Reintentar</Button>} />
        ) : articulos === null ? (
          <ul className="dash-lista" aria-busy="true" aria-label="Cargando catálogo">
            {[0, 1, 2, 3].map((i) => <li key={i} className="dash-fila tda-skel" aria-hidden="true"><span /><div><i /><i /></div></li>)}
          </ul>
        ) : articulos.length === 0 ? (
          <EmptyState
            pose="caja-suministros"
            title="Tu catálogo está vacío"
            description="Agrega tus artículos uno por uno con el botón de arriba, o sube un CSV con nombre, precio y unidad."
          />
        ) : (
          <Lista>
            {visibles.map((a) => <FilaArticulo key={a.id} articulo={a} onListo={listo} />)}
          </Lista>
        )}
      </Seccion>
    </Tablero>
  )
}

/** Alta de un artículo en el riel: misma validación y llamada de T21, sin modal. */
function NuevoArticulo({ tiendaId, campoNombre, onListo }: {
  tiendaId: string
  campoNombre: Ref<HTMLInputElement>
  onListo: (t: string) => void
}) {
  const [nombre, setNombre] = useState('')
  const [unidad, setUnidad] = useState('pieza')
  const [precio, setPrecio] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [errorNombre, setErrorNombre] = useState<string | null>(null)
  const [errorPrecio, setErrorPrecio] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    if (guardando) return
    const centavos = precioACentavos(precio)
    setErrorNombre(nombre.trim() ? null : 'Escribe un nombre.')
    setErrorPrecio(centavos === null ? 'Escribe un precio válido, por ejemplo 25.50.' : null)
    if (!nombre.trim() || centavos === null) return
    setGuardando(true)
    setFallo(null)
    try {
      await agregarArticulos(tiendaId, [{ nombre: nombre.trim(), unidad: unidad.trim() || 'pieza', precio_centavos: centavos }])
      onListo(`${nombre.trim()} se agregó al catálogo.`)
      setNombre('')
      setPrecio('')
    } catch (err) {
      setFallo(err instanceof Error ? err.message : 'No se pudo guardar.')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <form className="tda-form" noValidate onSubmit={(e) => void enviar(e)}>
      <Field id="tda-nombre" label="Nombre" error={errorNombre}>
        <input {...describe('tda-nombre', undefined, errorNombre)} ref={campoNombre} value={nombre}
          onChange={(e) => setNombre(e.target.value)} maxLength={200} required />
      </Field>
      <div className="tda-form__par">
        <Field id="tda-precio" label="Precio ($)" hint="Con centavos: 25.50" error={errorPrecio}>
          <input {...describe('tda-precio', 'ayuda', errorPrecio)} value={precio} onChange={(e) => setPrecio(e.target.value)} inputMode="decimal" placeholder="0.00" required />
        </Field>
        <Field id="tda-unidad" label="Unidad" hint="pieza, paquete, litro">
          <input {...describe('tda-unidad', 'ayuda')} value={unidad} onChange={(e) => setUnidad(e.target.value)} maxLength={40} />
        </Field>
      </div>
      {fallo ? <p className="fm-alert" role="alert">{fallo}</p> : null}
      <Button type="submit" variant="ink" disabled={guardando} aria-busy={guardando || undefined}>
        {guardando ? 'Guardando…' : 'Guardar artículo'}
      </Button>
    </form>
  )
}

function FilaArticulo({ articulo, onListo }: { articulo: Articulo; onListo: (t: string) => void }) {
  const [editando, setEditando] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)

  const alternar = async () => {
    setGuardando(true)
    setFallo(null)
    try {
      await actualizarArticulo(articulo.id, { activo: !articulo.activo })
      onListo(articulo.activo ? `${articulo.nombre} ya no se puede pedir.` : `${articulo.nombre} vuelve al catálogo.`)
    } catch (err) {
      setFallo(err instanceof Error ? err.message : 'No se pudo guardar.')
    } finally {
      setGuardando(false)
    }
  }

  return (
    <Fila
      miniatura={<Mosaico tono={articulo.activo ? tonoDe(articulo.nombre) : 'crema'}>{articulo.nombre.trim().charAt(0).toLocaleUpperCase('es-MX')}</Mosaico>}
      titulo={articulo.nombre}
      meta={<>Por {articulo.unidad}{articulo.activo ? null : <> <Chip tone="outline">Pausado</Chip></>}</>}
      extra={<>
        {editando ? (
          <EditarArticulo articulo={articulo} onCancelar={() => setEditando(false)}
            onListo={(t) => { setEditando(false); onListo(t) }} />
        ) : null}
        {fallo ? <p className="tda-error" role="alert">{fallo}</p> : null}
      </>}
      estado={editando ? null : <span className="tda-precio">{formatoPesos(articulo.precio_centavos)}</span>}
      accion={editando ? null : <span className="tda-acciones">
        <Button variant="outline" className="tda-sm" aria-expanded={editando} onClick={() => setEditando((v) => !v)}>Editar</Button>
        <Button variant="outline" className="tda-sm" disabled={guardando} onClick={() => void alternar()}>
          {articulo.activo ? 'Pausar' : 'Reanudar'}
        </Button>
      </span>}
    />
  )
}

/** Cambiar precio y unidad en la misma fila (sin modal). */
function EditarArticulo({ articulo, onCancelar, onListo }: {
  articulo: Articulo
  onCancelar: () => void
  onListo: (t: string) => void
}) {
  const [precio, setPrecio] = useState((articulo.precio_centavos / 100).toFixed(2))
  const [unidad, setUnidad] = useState(articulo.unidad)
  const [guardando, setGuardando] = useState(false)
  const [errorPrecio, setErrorPrecio] = useState<string | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  const id = `tda-edit-${articulo.id}`

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    if (guardando) return
    const centavos = precioACentavos(precio)
    if (centavos === null) {
      setErrorPrecio('Precio inválido.')
      return
    }
    setErrorPrecio(null)
    setGuardando(true)
    setFallo(null)
    try {
      await actualizarArticulo(articulo.id, { precio_centavos: centavos, unidad: unidad.trim() || articulo.unidad })
      onListo(`Se actualizó ${articulo.nombre}.`)
    } catch (err) {
      setFallo(err instanceof Error ? err.message : 'No se pudo guardar.')
      setGuardando(false)
    }
  }

  return (
    <form className="tda-form tda-form--fila" noValidate onSubmit={(e) => void enviar(e)}>
      <div className="tda-form__par">
        <Field id={`${id}-precio`} label="Precio ($)" error={errorPrecio}>
          <input {...describe(`${id}-precio`, undefined, errorPrecio)} value={precio} onChange={(e) => setPrecio(e.target.value)} inputMode="decimal" autoFocus />
        </Field>
        <Field id={`${id}-unidad`} label="Unidad">
          <input {...describe(`${id}-unidad`)} value={unidad} onChange={(e) => setUnidad(e.target.value)} maxLength={40} />
        </Field>
      </div>
      <p className="fm-hint">Las solicitudes ya publicadas conservan su precio.</p>
      {fallo ? <p className="fm-alert" role="alert">{fallo}</p> : null}
      <div className="tda-form__acciones">
        <Button type="submit" variant="ink" className="tda-sm" disabled={guardando}>{guardando ? 'Guardando…' : 'Guardar'}</Button>
        <Button variant="outline" className="tda-sm" disabled={guardando} onClick={onCancelar}>Cancelar</Button>
      </div>
    </form>
  )
}

/** Importar CSV en el riel: misma lectura y llamada de T21, sin modal. */
function ImportarCsv({ tiendaId, existentes, onListo }: {
  tiendaId: string
  existentes: Articulo[]
  onListo: (t: string) => void
}) {
  const [csv, setCsv] = useState<ResultadoCsv | null>(null)
  const [importando, setImportando] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const [clave, setClave] = useState(0)

  const leer = async (archivo: File | undefined) => {
    setFallo(null)
    setCsv(archivo ? leerCsv(await archivo.text()) : null)
  }

  const importar = async () => {
    if (!csv || importando) return
    setImportando(true)
    setFallo(null)
    try {
      const r = await importarCatalogo(tiendaId, csv.filas, existentes)
      onListo(`CSV importado: ${r.nuevos} nuevos, ${r.actualizados} actualizados.`)
      setCsv(null)
      setClave((n) => n + 1)
    } catch (err) {
      setFallo(err instanceof Error ? err.message : 'No se pudo importar.')
    } finally {
      setImportando(false)
    }
  }

  const csvAria = describe('tda-csv', 'ayuda', csv && csv.errores.length ? 'x' : null)

  return (
    <div className="tda-form">
      <p className="tda-muted">Columnas: <strong>nombre, precio, unidad</strong>. Si el nombre ya existe, se actualiza su precio y unidad.</p>
      <Field id="tda-csv" label="Archivo CSV" hint="Ejemplo: Arroz 1 kg, 32.50, paquete"
        error={csv && csv.errores.length ? `${csv.errores.length} filas con error; no se importan.` : null}>
        <FilePicker key={clave} id="tda-csv" describedBy={csvAria['aria-describedby']} invalid={csvAria['aria-invalid']}
          accept=".csv,text/csv" buttonLabel="Elegir CSV" onFile={(archivo) => void leer(archivo)} />
      </Field>
      {csv ? (
        <>
          <p><strong>{csv.filas.length}</strong> {csv.filas.length === 1 ? 'artículo listo' : 'artículos listos'} para importar.</p>
          {csv.errores.length ? (
            <ul className="tda-errors">{csv.errores.slice(0, 5).map((e) => <li key={e}>{e}</li>)}</ul>
          ) : null}
        </>
      ) : null}
      {fallo ? <p className="fm-alert" role="alert">{fallo}</p> : null}
      <Button variant="ink" disabled={!csv || csv.filas.length === 0 || importando} aria-busy={importando || undefined}
        onClick={() => void importar()}>
        {importando ? 'Importando…' : csv ? `Importar ${csv.filas.length}` : 'Elige un archivo'}
      </Button>
    </div>
  )
}
