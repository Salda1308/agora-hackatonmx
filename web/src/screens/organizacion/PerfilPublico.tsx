import { useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Field } from '../../components/ui/FormModal'
import { describe } from '../../components/ui/describe'
import { paths } from '../../lib/router'
import { supabase } from '../../lib/supabase'
import { DESCRIPCION_MAX, DIRECCION_MAX, NOMBRE_MAX, validarPerfilPublico } from './perfil-publico'
import type { DatosPublicos } from './perfil-publico'

export interface OrgPublica {
  id: string
  nombre: string
  slug: string
  descripcion: string | null
  direccion_publica: string | null
}

const AYUDA_DESCRIPCION = {
  tienda: 'Aparece en el directorio de tiendas que ven las fundaciones. Escribe 1 o 2 frases: qué ofreces y dónde.',
  fundacion: 'Se muestra en tu página pública. Escribe 1 o 2 frases sobre tu causa.',
} as const

/** Edición de los datos públicos de la propia organización (RLS: "miembros editan la propia"). */
export function PerfilPublico({ org, ownerRole, onSaved }: { org: OrgPublica; ownerRole?: 'fundacion' | 'tienda'; onSaved: () => void }) {
  const inicial: DatosPublicos = { nombre: org.nombre, descripcion: org.descripcion ?? '', direccion: org.direccion_publica ?? '' }
  const [valores, setValores] = useState<DatosPublicos>(inicial)
  const [errores, setErrores] = useState<Partial<Record<keyof DatosPublicos, string>>>({})
  const [guardando, setGuardando] = useState(false)
  const [aviso, setAviso] = useState<{ tono: 'ok' | 'error'; texto: string } | null>(null)
  const [base, setBase] = useState(inicial)
  const cambiado = valores.nombre !== base.nombre || valores.descripcion !== base.descripcion || valores.direccion !== base.direccion
  const cambiar = (campo: keyof DatosPublicos, valor: string) => {
    setValores((actual) => ({ ...actual, [campo]: valor }))
    setAviso(null)
  }

  async function guardar(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!supabase || guardando || !cambiado) return
    const resultado = validarPerfilPublico(valores)
    if (!resultado.ok) { setErrores(resultado.errores); return }
    setErrores({})
    setGuardando(true)
    setAviso(null)
    const { data, error } = await supabase.from('organizaciones').update(resultado.datos).eq('id', org.id).select('id')
    setGuardando(false)
    if (error || !data?.length) {
      setAviso({ tono: 'error', texto: 'No pudimos guardar los cambios. Revisa tu conexión e inténtalo de nuevo.' })
      return
    }
    const guardado: DatosPublicos = {
      nombre: resultado.datos.nombre,
      descripcion: resultado.datos.descripcion ?? '',
      direccion: resultado.datos.direccion_publica ?? '',
    }
    setValores(guardado)
    setBase(guardado)
    setAviso({ tono: 'ok', texto: 'Cambios guardados.' })
    onSaved()
  }

  const restantes = DESCRIPCION_MAX - valores.descripcion.length
  const ayudaDescripcion = AYUDA_DESCRIPCION[ownerRole ?? 'fundacion']
  return (
    <Card className="org-profile">
      <div className="org-profile__head">
        <div>
          <h2 className="section-title">Datos públicos</h2>
          <p className="org-muted">Es lo que ven los demás en tu página.</p>
        </div>
        <Button variant="outline" href={paths.organization(org.slug)}>Ver mi página pública ↗</Button>
      </div>
      <form className="org-profile__form" onSubmit={(event) => void guardar(event)} noValidate>
        <Field id="org-nombre" label="Nombre" error={errores.nombre}>
          <input {...describe('org-nombre', undefined, errores.nombre)} name="nombre" value={valores.nombre} maxLength={NOMBRE_MAX}
            autoComplete="organization" disabled={guardando} onChange={(event) => cambiar('nombre', event.target.value)} />
        </Field>
        <Field id="org-descripcion" label="Descripción corta" hint={ayudaDescripcion} error={errores.descripcion}>
          <textarea {...describe('org-descripcion', ayudaDescripcion, errores.descripcion)} name="descripcion" rows={3}
            value={valores.descripcion} maxLength={DESCRIPCION_MAX} disabled={guardando}
            onChange={(event) => cambiar('descripcion', event.target.value)} />
          <span className={`org-counter${restantes <= 20 ? ' org-counter--low' : ''}`}>
            {valores.descripcion.length} de {DESCRIPCION_MAX} caracteres
          </span>
        </Field>
        <Field id="org-direccion" label="Dirección pública (opcional)" hint="Solo si tu organización puede mostrar su dirección." error={errores.direccion}>
          <input {...describe('org-direccion', 'Solo si tu organización puede mostrar su dirección.', errores.direccion)} name="direccion"
            value={valores.direccion} maxLength={DIRECCION_MAX} autoComplete="street-address" disabled={guardando}
            onChange={(event) => cambiar('direccion', event.target.value)} />
        </Field>
        {aviso ? <p className={aviso.tono === 'ok' ? 'org-profile__ok' : 'org-profile__error'} role={aviso.tono === 'ok' ? 'status' : 'alert'}>{aviso.texto}</p> : null}
        <Button type="submit" variant="ink" disabled={guardando || !cambiado} aria-busy={guardando || undefined}>
          {guardando ? 'Guardando…' : 'Guardar cambios'}
        </Button>
      </form>
    </Card>
  )
}
