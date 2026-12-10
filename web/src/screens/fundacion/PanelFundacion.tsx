import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Chip, SampleBadge } from '../../components/ui/Chip'
import { CocoLoading } from '../../components/ui/CocoLoading'
import { ProgressBar } from '../../components/ui/Progress'
import { IconPlus } from '../../components/ui/icons'
import { paths } from '../../lib/router'
import { cargarMisJornadas, formatoHorario } from '../jornadas/api'
import { cargarMiOrganizacion, cargarMisSolicitudes, formatoPesos } from './api'
import { Encabezado, Pagina } from './Pagina'
import { contarProximas, esProxima, estadoVisible, avanceDe, ordenarJornadas, resumenSolicitudes } from './panel'
import type { EstadoVisible } from './panel'
import { Recepciones } from './Recepciones'
import { useLectura } from './useLectura'

const ESTADOS: Record<EstadoVisible, { texto: string; tono: 'lime' | 'yellow' | 'surface' | 'outline' }> = {
  abierta: { texto: 'Abierta', tono: 'lime' },
  'en-curso': { texto: 'En curso', tono: 'yellow' },
  completa: { texto: 'Completada', tono: 'surface' },
  borrador: { texto: 'Borrador', tono: 'outline' },
  cancelada: { texto: 'Cancelada', tono: 'outline' },
}

const VISIBLES = 6

/** Panel de la fundación: cifras arriba, y debajo sus solicitudes, jornadas y recogidas. */
export function PanelFundacion({ organizacionId }: { organizacionId: string }) {
  const org = useLectura(() => cargarMiOrganizacion(organizacionId), [organizacionId])
  const solicitudes = useLectura(() => cargarMisSolicitudes(organizacionId), [organizacionId])
  const jornadas = useLectura(() => cargarMisJornadas(organizacionId), [organizacionId])
  const [todas, setTodas] = useState(false)
  const [ahora] = useState(() => Date.now())

  const puedePublicar = org.dato ? org.dato.verificada && !org.dato.suspendida : true
  const resumen = solicitudes.dato ? resumenSolicitudes(solicitudes.dato) : null
  const proximas = jornadas.dato ? contarProximas(jornadas.dato, ahora) : null
  const bloqueo = puedePublicar ? {} : { 'aria-disabled': true as const }
  const lista = solicitudes.dato ?? []
  const filas = todas ? lista : lista.slice(0, VISIBLES)
  const jornadasOrdenadas = jornadas.dato ? ordenarJornadas(jornadas.dato, ahora) : []

  return (
    <Pagina ancho="ancha">
      <Encabezado
        titulo="Panel"
        descripcion={org.dato?.nombre}
        accion={<Button href={paths.fundacionPublicar} icon={<IconPlus />} {...bloqueo}>Publicar</Button>}
      />

      {org.dato && !puedePublicar ? (
        <div className="fnd-aviso" role="status">
          <Chip tone="yellow">{org.dato.suspendida ? 'Suspendida' : 'En revisión'}</Chip>
          <p><strong>{org.dato.suspendida ? 'Tu fundación está suspendida.' : 'Verificación pendiente.'}</strong> Podrás publicar cuando el equipo de Ágora la active.</p>
        </div>
      ) : null}

      <dl className="fnd-stats" aria-label="Resumen">
        <Cifra etiqueta="Abiertas" valor={resumen?.abiertas} />
        <Cifra etiqueta="En curso" valor={resumen?.enCurso} />
        <Cifra etiqueta="Completadas" valor={resumen?.completadas} />
        <Cifra etiqueta="Próximas jornadas" valor={proximas} />
      </dl>

      <Recepciones />

      <section className="fnd-section" aria-labelledby="fnd-solicitudes">
        <header className="fnd-section__head">
          <h2 id="fnd-solicitudes">Mis solicitudes</h2>
          <Button variant="outline" className="fnd-btn-sm" href={paths.fundacionDonacion} {...bloqueo}>Nueva solicitud</Button>
        </header>
        {solicitudes.error ? <Fallo texto="No se pudieron cargar tus solicitudes." onReintentar={solicitudes.reintentar} />
          : !solicitudes.dato ? <CocoLoading title="Cargando solicitudes…" size={56} />
          : lista.length === 0 ? <p className="fnd-empty">Aún no pides nada. Elige artículos del catálogo de una tienda y publícalos.</p>
          : <>
            <ul className="fnd-rows">
              {filas.map((s) => {
                const { total, pagadas, monto } = avanceDe(s)
                const estado = ESTADOS[estadoVisible(s)]
                const publica = s.estado === 'publicada' || s.estado === 'cerrada'
                return (
                  <li key={s.id} className="fnd-row">
                    <div className="fnd-row__main">
                      <h3 className="fnd-row__title">
                        {publica ? <a href={paths.request(s.id)}>{s.titulo}</a> : s.titulo}
                      </h3>
                      <p className="fnd-row__meta">{s.tienda?.nombre ?? 'Tienda'} · {formatoPesos(monto)}</p>
                      {s.es_ejemplo ? <SampleBadge /> : null}
                    </div>
                    <div className="fnd-row__side">
                      <Chip tone={estado.tono}>{estado.texto}</Chip>
                      <ProgressBar value={pagadas} max={Math.max(total, 1)} label="Unidades pagadas" detail={`${pagadas} de ${total}`} tone="ink" size="sm" />
                    </div>
                  </li>
                )
              })}
            </ul>
            {lista.length > VISIBLES ? (
              <Button variant="ghost" className="fnd-more" onClick={() => setTodas((v) => !v)}>
                {todas ? 'Mostrar menos' : `Mostrar las ${lista.length}`}
              </Button>
            ) : null}
          </>}
      </section>

      <section className="fnd-section" aria-labelledby="fnd-jornadas">
        <header className="fnd-section__head">
          <h2 id="fnd-jornadas">Mis jornadas</h2>
          <Button variant="outline" className="fnd-btn-sm" href={paths.fundacionJornadas}>Gestionar</Button>
        </header>
        {jornadas.error ? <Fallo texto="No se pudieron cargar tus jornadas." onReintentar={jornadas.reintentar} />
          : !jornadas.dato ? <CocoLoading title="Cargando jornadas…" size={56} />
          : jornadasOrdenadas.length === 0 ? <p className="fnd-empty">Aún no convocas voluntariado. Abre una jornada con fecha, lugar y cupos.</p>
          : <ul className="fnd-rows">
            {jornadasOrdenadas.map((j) => {
              const porRevisar = (j.inscripciones_jornada ?? []).filter((i) => i.estado === 'pendiente').length
              const proxima = esProxima(j, ahora)
              return (
                <li key={j.id} className="fnd-row">
                  <div className="fnd-row__main">
                    <h3 className="fnd-row__title">{j.titulo}</h3>
                    <p className="fnd-row__meta">{formatoHorario(j.inicia_en, j.termina_en)}</p>
                    {j.es_ejemplo ? <SampleBadge /> : null}
                  </div>
                  <div className="fnd-row__side">
                    <div className="fnd-row__chips">
                      <Chip tone={proxima ? 'lime' : 'surface'}>{proxima ? 'Próxima' : 'Realizada'}</Chip>
                      {porRevisar > 0 ? <Chip tone="yellow">{porRevisar} por revisar</Chip> : null}
                    </div>
                    <ProgressBar value={j.ocupados} max={Math.max(j.cupos, 1)} label="Cupos" detail={`${j.ocupados} de ${j.cupos}`} tone="ink" size="sm" />
                  </div>
                </li>
              )
            })}
          </ul>}
      </section>
    </Pagina>
  )
}

function Cifra({ etiqueta, valor }: { etiqueta: string; valor: number | null | undefined }) {
  return (
    <div className="fnd-stat">
      <dt>{etiqueta}</dt>
      <dd>{valor ?? '·'}</dd>
    </div>
  )
}

function Fallo({ texto, onReintentar }: { texto: string; onReintentar: () => void }) {
  return (
    <div className="fnd-fallo" role="alert">
      <p>{texto}</p>
      <Button variant="outline" className="fnd-btn-sm" onClick={onReintentar}>Reintentar</Button>
    </div>
  )
}
