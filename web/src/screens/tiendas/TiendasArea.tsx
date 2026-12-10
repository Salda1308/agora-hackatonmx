import { useMemo, useState } from 'react'
import { RequireRole } from '../../auth/RequireRole'
import { Hero, Tablero } from '../../components/dash/Dash'
import { Button } from '../../components/ui/Button'
import { SampleBadge } from '../../components/ui/Chip'
import { CocoLoading } from '../../components/ui/CocoLoading'
import { EmptyState } from '../../components/ui/EmptyState'
import { OrganizationAvatar } from '../../components/ui/OrganizationAvatar'
import { IconPin, IconSearch } from '../../components/ui/icons'
import { Stepper } from '../../components/ui/Stepper'
import { paths } from '../../lib/router'
import { useLectura } from '../fundacion/useLectura'
import { cargarDirectorioTiendas } from './api'
import { descripcionDe, filtrarTiendas, portadaDe, SIN_DESCRIPCION } from './directorio'
import { SolicitudFlujo } from './SolicitudFlujo'
import { PASOS } from './solicitud'
import './tiendas.css'

/**
 * Tiendas para fundaciones: el directorio (#/tiendas, paso 1 de la solicitud) y el menú de una tienda
 * (#/tiendas/<slug>, pasos 2 a 4). RequireRole es UX; RLS decide qué tiendas se leen.
 */
export default function TiendasArea({ slug }: { slug?: string }) {
  return (
    <RequireRole
      allowed={['fundacion']}
      pending={<Tablero><CocoLoading title="Cargando sesión…" size={88} /></Tablero>}
      fallback={
        <Tablero>
          <EmptyState title="Solo para fundaciones" description="Entra con la cuenta de tu fundación para ver las tiendas." action={<Button variant="ink" href={paths.home}>Ir al inicio</Button>} />
        </Tablero>
      }
    >
      {slug ? <SolicitudFlujo slug={slug} /> : <Directorio />}
    </RequireRole>
  )
}

function Directorio() {
  const tiendas = useLectura(cargarDirectorioTiendas, [])
  const [busqueda, setBusqueda] = useState('')
  const visibles = useMemo(() => filtrarTiendas(tiendas.dato ?? [], busqueda), [tiendas.dato, busqueda])

  return (
    <Tablero>
      <div className="sol-raiz">
        <Stepper current={1} total={PASOS.length} title={PASOS[0]} />
        <Hero
          titulo="Elige una tienda para tu solicitud"
          texto="Cada tienda tiene su catálogo y precios fijos. Elige una y marca lo que necesitas."
          ilustracion={<img src="/illustrations/alimentos.svg" alt="" />}
        />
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
              const portada = portadaDe(t.nombre)
              return (
                <li key={t.id}>
                  <article className="tnd-card">
                    <div className={`tnd-card__portada sol-tono--${portada.tono}`} aria-hidden="true">
                      <img src={portada.arte} alt="" loading="lazy" />
                    </div>
                    <div className="tnd-card__logo"><OrganizationAvatar name={t.nombre} src={t.logo_url} /></div>
                    <div className="tnd-card__cuerpo">
                      <h2 className="tnd-card__nombre">{t.nombre}</h2>
                      {t.direccion_publica ? <p className="tnd-card__zona"><IconPin />{t.direccion_publica}</p> : null}
                      {t.es_ejemplo ? <SampleBadge /> : null}
                      <p className={`tnd-card__desc${descripcion === SIN_DESCRIPCION ? ' tnd-card__desc--vacia' : ''}`}>{descripcion}</p>
                    </div>
                    <Button variant="outline" href={paths.tienda(t.slug)} aria-label={`Ver catálogo de ${t.nombre}`}>Ver catálogo</Button>
                  </article>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </Tablero>
  )
}
