import { useMemo, useState } from 'react'
import { RequireRole } from '../../auth/RequireRole'
import { Button } from '../../components/ui/Button'
import { SampleBadge } from '../../components/ui/Chip'
import { CocoLoading } from '../../components/ui/CocoLoading'
import { EmptyState } from '../../components/ui/EmptyState'
import { OrganizationAvatar } from '../../components/ui/OrganizationAvatar'
import { IconPin, IconSearch } from '../../components/ui/icons'
import { paths } from '../../lib/router'
import { Encabezado, Pagina } from '../fundacion/Pagina'
import { useLectura } from '../fundacion/useLectura'
import { cargarDirectorioTiendas } from './api'
import { descripcionDe, filtrarTiendas, SIN_DESCRIPCION } from './directorio'
import './tiendas.css'

/** Directorio de tiendas para fundaciones. RequireRole es UX; RLS decide qué tiendas se leen. */
export default function TiendasArea() {
  return (
    <RequireRole
      allowed={['fundacion']}
      pending={<Pagina><CocoLoading title="Cargando sesión…" size={88} /></Pagina>}
      fallback={
        <Pagina>
          <EmptyState title="Solo para fundaciones" description="Entra con la cuenta de tu fundación para ver las tiendas." action={<Button variant="ink" href={paths.home}>Ir al inicio</Button>} />
        </Pagina>
      }
    >
      <Directorio />
    </RequireRole>
  )
}

function Directorio() {
  const tiendas = useLectura(cargarDirectorioTiendas, [])
  const [busqueda, setBusqueda] = useState('')
  const visibles = useMemo(() => filtrarTiendas(tiendas.dato ?? [], busqueda), [tiendas.dato, busqueda])

  return (
    <Pagina ancho="amplia">
      <Encabezado titulo="Tiendas" descripcion="Tiendas verificadas de Ágora. Cada una escribe su propia descripción." />
      <div className="tnd-buscar">
        <label className="tnd-buscar__campo">
          <IconSearch />
          <input type="search" aria-label="Buscar tienda por nombre" placeholder="Buscar tienda" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} />
        </label>
        {tiendas.dato ? <p className="tnd-buscar__cuenta" aria-live="polite">{visibles.length === 1 ? '1 tienda' : `${visibles.length} tiendas`}</p> : null}
      </div>

      {tiendas.error ? (
        <EmptyState title="No se pudieron cargar las tiendas" action={<Button variant="ink" onClick={tiendas.reintentar}>Reintentar</Button>} />
      ) : !tiendas.dato ? (
        <CocoLoading title="Cargando tiendas…" size={88} />
      ) : tiendas.dato.length === 0 ? (
        <EmptyState title="Aún no hay tiendas" description="Cuando el equipo de Ágora verifique tiendas, aparecerán aquí." pose="saludando" />
      ) : visibles.length === 0 ? (
        <EmptyState title="Sin resultados" description={`Ninguna tienda coincide con "${busqueda.trim()}".`} action={<Button variant="outline" onClick={() => setBusqueda('')}>Quitar búsqueda</Button>} />
      ) : (
        <ul className="tnd-grid">
          {visibles.map((t) => {
            const descripcion = descripcionDe(t)
            return (
              <li key={t.id}>
                <article className="tnd-card">
                  <div className="tnd-card__head">
                    <OrganizationAvatar name={t.nombre} src={t.logo_url} />
                    <div className="tnd-card__id">
                      <h2 className="tnd-card__nombre">{t.nombre}</h2>
                      {t.direccion_publica ? <p className="tnd-card__zona"><IconPin />{t.direccion_publica}</p> : null}
                      {t.es_ejemplo ? <SampleBadge /> : null}
                    </div>
                  </div>
                  <p className={`tnd-card__desc${descripcion === SIN_DESCRIPCION ? ' tnd-card__desc--vacia' : ''}`}>{descripcion}</p>
                  <Button variant="outline" href={paths.organization(t.slug)}>Ver tienda</Button>
                </article>
              </li>
            )
          })}
        </ul>
      )}
    </Pagina>
  )
}
