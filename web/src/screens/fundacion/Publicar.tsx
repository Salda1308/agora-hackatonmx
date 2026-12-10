import { Button } from '../../components/ui/Button'
import { Chip } from '../../components/ui/Chip'
import { Coco } from '../../components/ui/Coco'
import { IconComment, IconHeart, IconPin } from '../../components/ui/icons'
import { paths } from '../../lib/router'
import { cargarMiOrganizacion } from './api'
import { Encabezado, Pagina } from './Pagina'
import { useLectura } from './useLectura'
import './tablero.css'

/** Hub de publicación: tres caminos, lado a lado, cada uno con su proceso propio. */
export function Publicar({ organizacionId }: { organizacionId: string }) {
  const org = useLectura(() => cargarMiOrganizacion(organizacionId), [organizacionId])
  const bloqueada = org.dato ? !org.dato.verificada || org.dato.suspendida : false
  const bloqueo = bloqueada ? { 'aria-disabled': true as const } : {}

  return (
    <Pagina ancho="ancha" atras={paths.fundacion}>
      <Encabezado titulo="Publicar" descripcion="Elige qué quieres publicar. Cada opción es un proceso aparte, paso a paso." />
      {bloqueada ? (
        <div className="fnd-aviso" role="status">
          <Chip tone="yellow">{org.dato?.suspendida ? 'Suspendida' : 'En revisión'}</Chip>
          <p>Podrás publicar cuando el equipo de Ágora active tu fundación.</p>
        </div>
      ) : null}
      <div className="pub">
        <section className="pub-opcion pub-opcion--donar" aria-labelledby="pub-donar">
          <div className="pub-opcion__texto">
            <h2 id="pub-donar">Solicitar una donación</h2>
            <p>Elige una tienda, escoge artículos de su catálogo y publícalos para que personas y empresas los paguen.</p>
          </div>
          <div className="pub-opcion__arte pub-opcion__arte--fondo" aria-hidden="true"><Coco pose="caja-suministros" size={190} /></div>
          <Button variant="ink" href={paths.tiendas} icon={<IconHeart />} {...bloqueo}>Elegir una tienda</Button>
        </section>
        <section className="pub-opcion pub-opcion--voluntariado" aria-labelledby="pub-voluntariado">
          <div className="pub-opcion__texto">
            <h2 id="pub-voluntariado">Convocar un voluntariado</h2>
            <p>Abre una jornada con fecha, lugar y cupos para que personas y empresas se inscriban.</p>
          </div>
          <div className="pub-opcion__arte pub-opcion__arte--fondo" aria-hidden="true"><Coco pose="pulgar-arriba" size={190} /></div>
          <Button variant="accent" href={paths.fundacionVoluntariado} icon={<IconPin />} {...bloqueo}>Convocar voluntariado</Button>
        </section>
        <section className="pub-opcion pub-opcion--novedad" aria-labelledby="pub-novedad">
          <div className="pub-opcion__texto">
            <h2 id="pub-novedad">Compartir una novedad</h2>
            <p>Cuenta cómo avanza tu labor con texto, fotos o un video. Aparece en el feed y en tu página.</p>
          </div>
          <div className="pub-opcion__arte pub-opcion__arte--fondo" aria-hidden="true"><Coco pose="saludando" size={190} /></div>
          <Button variant="accent" href={paths.fundacionNovedad} icon={<IconComment />} {...bloqueo}>Compartir novedad</Button>
        </section>
      </div>
    </Pagina>
  )
}
