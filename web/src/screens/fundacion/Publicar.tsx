import { Button } from '../../components/ui/Button'
import { Chip } from '../../components/ui/Chip'
import { IconHeart, IconPin, IconPlus } from '../../components/ui/icons'
import { paths } from '../../lib/router'
import { cargarMiOrganizacion } from './api'
import { Encabezado, Pagina } from './Pagina'
import { useLectura } from './useLectura'

/** Hub de publicación: cada acción tiene su propia pantalla (donación o voluntariado). */
export function Publicar({ organizacionId }: { organizacionId: string }) {
  const org = useLectura(() => cargarMiOrganizacion(organizacionId), [organizacionId])
  const bloqueada = org.dato ? !org.dato.verificada || org.dato.suspendida : false
  const aviso = bloqueada ? 'Podrás publicar cuando el equipo de Ágora active tu fundación.' : null
  const bloqueo = bloqueada ? { 'aria-disabled': true as const } : {}

  return (
    <Pagina ancho="ancha" atras={paths.fundacion}>
      <Encabezado titulo="Publicar" descripcion="Elige qué quieres publicar. Cada opción es un proceso aparte." />
      {aviso ? (
        <div className="fnd-aviso" role="status">
          <Chip tone="yellow">{org.dato?.suspendida ? 'Suspendida' : 'En revisión'}</Chip>
          <p>{aviso}</p>
        </div>
      ) : null}
      <div className="fnd-hub">
        <article className="fnd-opcion">
          <span className="fnd-opcion__icono" aria-hidden="true"><IconHeart /></span>
          <h2>Solicitar una donación</h2>
          <p>Elige artículos del catálogo de una tienda y publícalos para que personas y empresas los paguen.</p>
          <Button href={paths.fundacionDonacion} icon={<IconPlus />} {...bloqueo}>Solicitar donación</Button>
        </article>
        <article className="fnd-opcion">
          <span className="fnd-opcion__icono fnd-opcion__icono--alt" aria-hidden="true"><IconPin /></span>
          <h2>Convocar un voluntariado</h2>
          <p>Abre una jornada con fecha, lugar y cupos para que personas y empresas se inscriban.</p>
          <Button variant="outline" href={paths.fundacionVoluntariado} {...bloqueo}>Convocar voluntariado</Button>
        </article>
      </div>
    </Pagina>
  )
}
