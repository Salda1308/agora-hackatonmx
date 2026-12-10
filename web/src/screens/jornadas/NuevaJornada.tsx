import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { Coco } from '../../components/ui/Coco'
import { Stepper } from '../../components/ui/Stepper'
import { Field } from '../../components/ui/FormModal'
import { describe } from '../../components/ui/describe'
import { PanelRiel } from '../../components/dash/Dash'
import { paths } from '../../lib/router'
import { cargarDireccion, crearJornada, formatoHorario } from './api'
import { PASOS_JORNADA, horarioDe, jornadaInicial, primerPasoConError, validarPaso } from './pasos-jornada'
import type { DatosJornada, ErroresJornada } from './pasos-jornada'
import '../fundacion/fundacion.css'
import './nueva-jornada.css'

const PASOS: { titulo: string; ayuda: string }[] = [
  { titulo: '¿Qué van a hacer?', ayuda: 'Dale un nombre claro y cuenta en qué ayudarán los voluntarios.' },
  { titulo: '¿Cuándo y dónde?', ayuda: 'Elige el día, el horario y el lugar donde se reunirán.' },
  { titulo: '¿Cuántas personas y qué necesitan?', ayuda: 'Define cuántos cupos hay y qué deben llevar o cumplir.' },
  { titulo: 'Revisa y publica', ayuda: 'Así verán tu jornada las personas y empresas. Puedes volver a cualquier paso.' },
]

const irA = (hash: string) => { window.location.hash = hash }

/**
 * Convocar un voluntariado, paso a paso y dentro de la página (sin modal).
 * Mismos campos, validaciones y llamada de publicación que antes (T18).
 */
export function NuevaJornada({ organizacionId }: { organizacionId: string }) {
  const [paso, setPaso] = useState(1)
  const [datos, setDatos] = useState<DatosJornada>(jornadaInicial)
  const [cuposTxt, setCuposTxt] = useState('10')
  const [errores, setErrores] = useState<ErroresJornada>({})
  const [enviando, setEnviando] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const [creada, setCreada] = useState(false)
  const titulo = useRef<HTMLHeadingElement>(null)
  const primero = useRef(true)

  useEffect(() => {
    let vigente = true
    cargarDireccion(organizacionId)
      .then((d) => vigente && d && setDatos((x) => (x.ubicacion ? x : { ...x, ubicacion: d })))
      .catch(() => {})
    return () => { vigente = false }
  }, [organizacionId])

  // Al cambiar de paso, el foco va al título del paso para quien usa lector de pantalla o teclado.
  useEffect(() => {
    if (primero.current) { primero.current = false; return }
    titulo.current?.focus()
    titulo.current?.scrollIntoView({ block: 'nearest' })
  }, [paso, creada])

  // Los errores aparecen al intentar avanzar y, desde entonces, se corrigen mientras se escribe.
  const cambiar = <K extends keyof DatosJornada>(campo: K, valor: DatosJornada[K]) => {
    const nuevo = { ...datos, [campo]: valor }
    setDatos(nuevo)
    if (Object.keys(errores).length > 0) setErrores(validarPaso(paso, nuevo, new Date()))
  }
  const irAPaso = (n: number) => { setErrores({}); setFallo(null); setPaso(n) }

  const atras = () => (paso === 1 ? irA(paths.fundacionPublicar) : irAPaso(paso - 1))

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    if (enviando) return
    const ahora = new Date()
    if (paso < 4) {
      const e = validarPaso(paso, datos, ahora)
      if (Object.keys(e).length > 0) { setErrores(e); return }
      irAPaso(paso + 1)
      return
    }
    const pendiente = primerPasoConError(datos, ahora)
    if (pendiente) { setErrores(validarPaso(pendiente, datos, ahora)); setFallo(null); setPaso(pendiente); return }
    const { iniciaEn, terminaEn } = horarioDe(datos)
    setFallo(null)
    setEnviando(true)
    try {
      await crearJornada({
        organizacionId,
        titulo: datos.titulo.trim(),
        descripcion: datos.descripcion.trim(),
        requisitos: datos.requisitos.trim(),
        ubicacion: datos.ubicacion.trim(),
        iniciaEn: iniciaEn.toISOString(),
        terminaEn: terminaEn.toISOString(),
        cupos: datos.cupos,
      })
      setCreada(true)
    } catch (err) {
      setFallo(err instanceof Error ? err.message : 'No se pudo guardar.')
    } finally {
      setEnviando(false)
    }
  }

  if (creada) {
    return (
      <main className="screen fnd-screen fnd-screen--lista nj">
        <div className="screen__body screen__body--top">
          <section className="nj-listo" aria-labelledby="nj-listo-titulo">
            <Coco pose="pulgar-arriba" size={150} animation="celebrate" />
            <h1 id="nj-listo-titulo" ref={titulo} tabIndex={-1}>Tu jornada ya está abierta</h1>
            <p>Las personas y empresas ya pueden inscribirse. Revisa sus solicitudes desde Mis jornadas.</p>
            <div className="nj-nav">
              <Button variant="outline" href={paths.fundacion}>Volver al panel</Button>
              <Button href={paths.fundacionJornadas}>Ver mis jornadas</Button>
            </div>
          </section>
        </div>
      </main>
    )
  }

  const horario = datos.fecha && datos.inicio && datos.fin ? horarioDe(datos) : null
  const cuando = horario && !Number.isNaN(horario.iniciaEn.getTime()) && !Number.isNaN(horario.terminaEn.getTime())
    ? formatoHorario(horario.iniciaEn.toISOString(), horario.terminaEn.toISOString()) : ''
  const actual = PASOS[paso - 1]

  return (
    <main className="screen fnd-screen fnd-screen--ancha nj">
      <div className="screen__body screen__body--top">
        <header className="nj-cabeza">
          <h1 className="page-title">Convocar un voluntariado</h1>
          <Stepper current={paso} total={PASOS_JORNADA.length} title={PASOS_JORNADA[paso - 1]} onBack={atras} />
        </header>

        <div className="nj-cuerpo">
          <form className="nj-form" noValidate onSubmit={(e) => void enviar(e)} aria-labelledby="nj-paso-titulo">
            <div className="nj-paso">
              <h2 id="nj-paso-titulo" ref={titulo} tabIndex={-1}>{actual.titulo}</h2>
              <p className="nj-ayuda">{actual.ayuda}</p>

              {paso === 1 ? (
                <div className="nj-campos">
                  <Field id="jor-titulo" label="Título" error={errores.titulo}>
                    <input {...describe('jor-titulo', undefined, errores.titulo)} maxLength={200} autoComplete="off" value={datos.titulo} onChange={(e) => cambiar('titulo', e.target.value)} />
                  </Field>
                  <Field id="jor-descripcion" label="Qué harán" error={errores.descripcion}>
                    <textarea {...describe('jor-descripcion', undefined, errores.descripcion)} rows={4} maxLength={1000} value={datos.descripcion} onChange={(e) => cambiar('descripcion', e.target.value)} />
                  </Field>
                </div>
              ) : null}

              {paso === 2 ? (
                <div className="nj-campos">
                  <Field id="jor-lugar" label="Lugar" hint="El lugar es público." error={errores.ubicacion}>
                    <input {...describe('jor-lugar', 'ayuda', errores.ubicacion)} maxLength={300} autoComplete="off" value={datos.ubicacion} onChange={(e) => cambiar('ubicacion', e.target.value)} />
                  </Field>
                  <Field id="jor-fecha" label="Fecha" error={errores.fecha}>
                    <input {...describe('jor-fecha', undefined, errores.fecha)} type="date" value={datos.fecha} onChange={(e) => cambiar('fecha', e.target.value)} />
                  </Field>
                  <div className="nj-par">
                    <Field id="jor-inicio" label="Inicio" error={errores.inicio}>
                      <input {...describe('jor-inicio', undefined, errores.inicio)} type="time" value={datos.inicio} onChange={(e) => cambiar('inicio', e.target.value)} />
                    </Field>
                    <Field id="jor-fin" label="Fin" error={errores.fin}>
                      <input {...describe('jor-fin', undefined, errores.fin)} type="time" value={datos.fin} onChange={(e) => cambiar('fin', e.target.value)} />
                    </Field>
                  </div>
                </div>
              ) : null}

              {paso === 3 ? (
                <div className="nj-campos">
                  <Field id="jor-cupos" label="Cupos" hint="De 1 a 500 personas." error={errores.cupos}>
                    <input
                      {...describe('jor-cupos', 'ayuda', errores.cupos)}
                      type="number" inputMode="numeric" min={1} max={500}
                      value={cuposTxt}
                      onChange={(e) => { setCuposTxt(e.target.value); cambiar('cupos', e.target.value === '' ? Number.NaN : Number(e.target.value)) }}
                    />
                  </Field>
                  <Field id="jor-requisitos" label="Requisitos" hint="Ropa, edad mínima, lo que deben llevar." error={errores.requisitos}>
                    <textarea {...describe('jor-requisitos', 'ayuda', errores.requisitos)} rows={4} maxLength={500} value={datos.requisitos} onChange={(e) => cambiar('requisitos', e.target.value)} />
                  </Field>
                </div>
              ) : null}

              {paso === 4 ? (
                <div className="nj-revision">
                  <ResumenGrupo titulo="Qué" onEditar={() => irAPaso(1)} filas={[['Título', datos.titulo], ['Qué harán', datos.descripcion]]} />
                  <ResumenGrupo titulo="Cuándo y dónde" onEditar={() => irAPaso(2)} filas={[['Lugar', datos.ubicacion], ['Horario', cuando]]} />
                  <ResumenGrupo titulo="Cupos y requisitos" onEditar={() => irAPaso(3)} filas={[['Cupos', Number.isNaN(datos.cupos) ? '' : String(datos.cupos)], ['Requisitos', datos.requisitos]]} />
                  <p className="nj-nota">Sin dinero de por medio: las empresas que quieran donar compran unidades.</p>
                </div>
              ) : null}

              {fallo ? <p className="fm-alert" role="alert">{fallo}</p> : null}
            </div>

            <div className="nj-nav">
              <Button variant="outline" onClick={atras} disabled={enviando}>Atrás</Button>
              <Button type="submit" disabled={enviando} aria-busy={enviando || undefined}>
                {paso < 4 ? 'Siguiente' : enviando ? 'Publicando…' : 'Publicar jornada'}
              </Button>
            </div>
          </form>

          <aside className="nj-lado" aria-label="Vista previa de la jornada">
            <PanelRiel titulo="Tu jornada">
              <dl className="nj-vista">
                <Dato etiqueta="Título" valor={datos.titulo} />
                <Dato etiqueta="Cuándo" valor={cuando} />
                <Dato etiqueta="Lugar" valor={datos.ubicacion} />
                <Dato etiqueta="Cupos" valor={Number.isNaN(datos.cupos) ? '' : String(datos.cupos)} />
              </dl>
            </PanelRiel>
          </aside>
        </div>
      </div>
    </main>
  )
}

function Dato({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div className="nj-dato">
      <dt>{etiqueta}</dt>
      <dd className={valor ? undefined : 'nj-dato--vacio'}>{valor || 'Por completar'}</dd>
    </div>
  )
}

function ResumenGrupo({ titulo, filas, onEditar }: { titulo: string; filas: [string, string][]; onEditar: () => void }) {
  return (
    <section className="nj-grupo" aria-label={titulo}>
      <dl>
        {filas.map(([etiqueta, valor]) => (
          <div key={etiqueta} className="nj-dato">
            <dt>{etiqueta}</dt>
            <dd>{valor || 'Por completar'}</dd>
          </div>
        ))}
      </dl>
      <Button variant="ghost" className="fnd-btn-sm" onClick={onEditar}>Editar<span className="visually-hidden">: {titulo}</span></Button>
    </section>
  )
}
