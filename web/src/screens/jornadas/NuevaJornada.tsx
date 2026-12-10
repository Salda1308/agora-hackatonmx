import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { Field, FormModal } from '../../components/ui/FormModal'
import { describe } from '../../components/ui/describe'
import { cargarDireccion, crearJornada } from './api'

const JORNADA_FORM = 'jor-nueva'

/** Nueva jornada en `FormModal` (D8): mismos campos, validaciones y llamada de T18. */
export function NuevaJornada({
  organizacionId,
  onCancelar,
  onCreada,
}: {
  organizacionId: string
  onCancelar: () => void
  onCreada: () => void
}) {
  const [titulo, setTitulo] = useState('')
  const [descripcion, setDescripcion] = useState('')
  const [requisitos, setRequisitos] = useState('')
  const [ubicacion, setUbicacion] = useState('')
  const [fecha, setFecha] = useState('')
  const [inicio, setInicio] = useState('09:00')
  const [fin, setFin] = useState('13:00')
  const [cupos, setCupos] = useState(10)
  const [enviando, setEnviando] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const [errorFecha, setErrorFecha] = useState<string | null>(null)
  const [errorFin, setErrorFin] = useState<string | null>(null)

  useEffect(() => {
    let vigente = true
    cargarDireccion(organizacionId)
      .then((d) => vigente && d && setUbicacion((u) => u || d))
      .catch(() => {})
    return () => {
      vigente = false
    }
  }, [organizacionId])

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    if (enviando) return
    const iniciaEn = new Date(`${fecha}T${inicio}`)
    const terminaEn = new Date(`${fecha}T${fin}`)
    const malFin = !(terminaEn > iniciaEn) ? 'La hora de fin debe ser después del inicio.' : null
    const malFecha = !malFin && iniciaEn <= new Date() ? 'Elige una fecha futura.' : null
    setErrorFin(malFin)
    setErrorFecha(malFecha)
    setFallo(null)
    if (malFin || malFecha) return
    setEnviando(true)
    try {
      await crearJornada({
        organizacionId,
        titulo: titulo.trim(),
        descripcion: descripcion.trim(),
        requisitos: requisitos.trim(),
        ubicacion: ubicacion.trim(),
        iniciaEn: iniciaEn.toISOString(),
        terminaEn: terminaEn.toISOString(),
        cupos,
      })
      onCreada()
    } catch (err) {
      setFallo(err instanceof Error ? err.message : 'No se pudo guardar.')
      setEnviando(false)
    }
  }

  return (
    <FormModal
      open
      onClose={onCancelar}
      title="Nueva jornada"
      description="Voluntariado con fecha, lugar y cupos."
      submitLabel="Abrir jornada"
      submittingLabel="Guardando…"
      submitting={enviando}
      formId={JORNADA_FORM}
    >
      <form id={JORNADA_FORM} className="fm-form" onSubmit={(e) => void enviar(e)}>
        <fieldset className="fm-group">
          <legend>Qué harán</legend>
          <Field id="jor-titulo" label="Título">
            <input id="jor-titulo" required maxLength={200} value={titulo} onChange={(e) => setTitulo(e.target.value)} />
          </Field>
          <Field id="jor-descripcion" label="Qué harán">
            <textarea id="jor-descripcion" required rows={3} maxLength={1000} value={descripcion} onChange={(e) => setDescripcion(e.target.value)} />
          </Field>
          <Field id="jor-requisitos" label="Requisitos" hint="Ropa, edad mínima, lo que deben llevar.">
            <textarea {...describe('jor-requisitos', 'ayuda')} required rows={2} maxLength={500} value={requisitos} onChange={(e) => setRequisitos(e.target.value)} />
          </Field>
        </fieldset>
        <fieldset className="fm-group">
          <legend>Cuándo y dónde</legend>
          <Field id="jor-lugar" label="Lugar" hint="El lugar es público.">
            <input {...describe('jor-lugar', 'ayuda')} required maxLength={300} value={ubicacion} onChange={(e) => setUbicacion(e.target.value)} />
          </Field>
          <Field id="jor-fecha" label="Fecha" error={errorFecha}>
            <input {...describe('jor-fecha', undefined, errorFecha)} type="date" required value={fecha} onChange={(e) => setFecha(e.target.value)} />
          </Field>
          <div className="fm-row">
            <Field id="jor-inicio" label="Inicio">
              <input id="jor-inicio" type="time" required value={inicio} onChange={(e) => setInicio(e.target.value)} />
            </Field>
            <Field id="jor-fin" label="Fin" error={errorFin}>
              <input {...describe('jor-fin', undefined, errorFin)} type="time" required value={fin} onChange={(e) => setFin(e.target.value)} />
            </Field>
          </div>
          <Field id="jor-cupos" label="Cupos" hint="De 1 a 500 personas.">
            <input {...describe('jor-cupos', 'ayuda')} type="number" inputMode="numeric" required min={1} max={500} value={cupos} onChange={(e) => setCupos(Number(e.target.value))} />
          </Field>
        </fieldset>
        <p className="fm-hint">Sin dinero de por medio: las empresas que quieran donar compran unidades.</p>
        {fallo ? <p className="fm-alert" role="alert">{fallo}</p> : null}
      </form>
    </FormModal>
  )
}
