import { lazy, Suspense, useEffect } from 'react'
import { esRutaDeRol, inicioDe, rutaPermitida } from './auth/acceso-por-rol'
import { RoleDock } from './auth/RoleDock'
import { RoleScreen } from './auth/RoleScreen'
import { SessionControls } from './auth/SessionControls'
import { useSession } from './auth/useSession'
import { useDockSession } from './auth/useDockSession'
import { useEquipo } from './auth/useEquipo'
import { requiereSesion } from './auth/access-routes'
import { PublicLanding } from './screens/PublicLanding'
import { useTrasConfirmar } from './auth/useTrasConfirmar'
import { useAltaEnRevision } from './auth/useAltaEnRevision'
import { registroPaths, rutaPermitidaEnRevision } from './auth/registro-routes'
import { EmptyState } from './components/ui/EmptyState'
import { CocoLoading } from './components/ui/CocoLoading'
import { Button } from './components/ui/Button'
import { paths, useRoute } from './lib/router'
import { Directory } from './screens/Directory'
import { Following } from './screens/Following'
import { ComoFunciona } from './screens/ComoFunciona'
import { Home } from './screens/Home'
import { RequestDetail } from './screens/RequestDetail'
import { Panel } from './screens/Panel'
import { SystemGallery } from './screens/SystemGallery'

// Área de fundación (T06): carga aparte, con su propia sesión de Supabase.
const FundacionArea = lazy(() => import('./screens/fundacion/FundacionArea'))
// Área de tienda (T08): pedidos y catálogo; "Mi tienda" sigue en RoleScreen.
const TiendaArea = lazy(() => import('./screens/tienda/TiendaArea'))
// Directorio de tiendas para fundaciones (AGO-75).
const TiendasArea = lazy(() => import('./screens/tiendas/TiendasArea'))

const OrganizacionPage = lazy(() => import('./screens/organizacion/OrganizacionPage'))
// Jornadas de voluntariado (T18): pública y de la fundación, también aparte.
const JornadasArea = lazy(() => import('./screens/jornadas/JornadasArea'))
const JornadasFundacion = lazy(() => import('./screens/jornadas/JornadasFundacion'))
// Cuenta por rol (D8).
const Cuenta = lazy(() => import('./screens/cuenta/Cuenta'))
// Entrar, crear cuenta y solicitud de alta por rol (T23).
const RegistroArea = lazy(() => import('./screens/registro/RegistroArea'))
// Panel del equipo de moderación (AGO-35); el acceso lo decide la base.
const ModeracionArea = lazy(() => import('./screens/moderacion/ModeracionArea'))
// Segundo factor del equipo de moderación: se exige antes de abrir cualquier pantalla.
const SegundoFactor = lazy(() => import('./screens/registro/SegundoFactor'))
// Rutas de recuperación de contraseña: no se bloquean con el segundo factor.
const rutasSinSegundoFactor = ['restablecer', 'auth-callback']

const vistasFundacion = {
  fundacion: 'panel',
  'fundacion-publicar': 'publicar',
  'fundacion-voluntariado': 'voluntariado',
  'fundacion-novedad': 'novedad',
} as const

// Publicar y sus dos procesos comparten pantalla (el hub queda debajo del modal): no se remonta.
const claveDePantalla = (nombre: string) => (nombre === 'crear-cuenta' ? 'entrar' : nombre.startsWith('fundacion-') ? 'fundacion-publicar' : nombre)

function App() {
  const current = useRoute()
  const route = current.name === 'system' && !import.meta.env.DEV ? { name: 'not-found' as const } : current
  const { user, status, retry } = useSession()
  useTrasConfirmar()
  const { fase, refrescar } = useEquipo()
  const sesion = useDockSession()
  // UX, no seguridad (eso es RLS): cada cuenta solo pinta las pantallas de su rol y el resto
  // la devuelve a su inicio, sin mostrar ni un instante la pantalla ajena.
  const bloqueada = Boolean(user && sesion && !rutaPermitida(route, sesion.role, sesion.moderador))
  const inicio = sesion ? inicioDe(sesion.role, sesion.moderador) : null
  useEffect(() => {
    if (bloqueada && inicio) window.location.replace(`#${inicio}`)
  }, [bloqueada, inicio])
  // La ruta de Mi página/Mi tienda ya no existe como pantalla: la cuenta reúne todo.
  const aCuenta = route.name === 'role' && route.page === 'organizacion'
  useEffect(() => {
    if (aCuenta && user) window.location.replace(paths.cuenta)
  }, [aCuenta, user])
  // La solicitud de donación ya no es un modal: empieza en el directorio de tiendas (paso 1).
  const aTiendas = route.name === 'fundacion-donacion'
  useEffect(() => {
    if (aTiendas && user) window.location.replace(paths.tiendas)
  }, [aTiendas, user])
  // Una cuenta sin perfil con alta pendiente solo ve el estado de su solicitud hasta que la aprueben.
  const sinPerfil = sesion && sesion.userId === user?.id && sesion.role === 'comprador' && !sesion.moderador ? sesion.userId : null
  const enRevision = useAltaEnRevision(sinPerfil, route.name)
  const fueraDeRevision = enRevision === true && !rutaPermitidaEnRevision(route.name)
  useEffect(() => {
    if (fueraDeRevision) window.location.replace(registroPaths.registro)
  }, [fueraDeRevision])
  const temaEquipo = fase === 'listo'
  // El tema oscuro del equipo cubre toda la página (Cuenta incluida), no solo moderación.
  useEffect(() => {
    const raiz = document.documentElement
    if (temaEquipo) raiz.dataset.equipo = 'moderacion'
    else delete raiz.dataset.equipo
    return () => { delete raiz.dataset.equipo }
  }, [temaEquipo])

  const needsSession = requiereSesion(route)
  // El cargador global solo cubre la resolución inicial sin sesión; signIn, signOut y los
  // eventos de Auth también publican `loading` y no deben desmontar la pantalla abierta.
  if (status === 'loading' && !user && (needsSession || route.name === 'home')) return <div className="app"><CocoLoading title="Comprobando tu sesión…" /></div>
  if (needsSession && (!user || status === 'error')) {
    return <div className="app"><SessionControls /><main className="screen"><div className="screen__body">
      <EmptyState title={status === 'error' ? 'No pudimos comprobar tu sesión' : 'Entra para continuar'}
        description={status === 'error' ? 'Reintenta la conexión para abrir esta sección.' : 'Las solicitudes, jornadas, comunidad y cuenta están disponibles al entrar.'}
        action={<div className="reg-actions">{status === 'error' ? <Button onClick={() => void retry()}>Reintentar</Button> : <Button href="#/entrar">Iniciar sesión</Button>}<Button variant="outline" href={paths.home}>Ir al inicio</Button></div>} />
    </div></main></div>
  }

  // Una cuenta del equipo con solo contraseña (aal1) no ve ninguna pantalla hasta pasar el segundo factor.
  if (user && !rutasSinSegundoFactor.includes(route.name)) {
    if (fase === 'cargando') return <div className="app"><CocoLoading title="Comprobando tu acceso…" /></div>
    if (fase === 'segundo-factor') return <div className="app"><Suspense fallback={<CocoLoading />}><SegundoFactor onListo={refrescar} /></Suspense></div>
  }

  // Sin saber el tipo de cuenta no se pinta ninguna pantalla de rol; con error de sesión no se espera.
  if (user && esRutaDeRol(route) && (bloqueada || aCuenta || aTiendas || (!sesion && status !== 'error'))) {
    return <div className="app"><CocoLoading title="Abriendo tu página…" /></div>
  }

  if (sinPerfil && (enRevision === null || fueraDeRevision) && !rutaPermitidaEnRevision(route.name)) {
    return <div className="app"><CocoLoading title="Comprobando tu solicitud…" /></div>
  }

  let screen
  switch (route.name) {
    case 'organization':
      screen = <Suspense fallback={<CocoLoading />}><OrganizacionPage slug={route.slug} /></Suspense>
      break
    case 'home':
      screen = user ? <Home /> : <PublicLanding />
      break
    case 'directory':
      screen = <Directory />
      break
    case 'request':
      screen = <RequestDetail key={route.id} id={route.id} />
      break
    case 'following':
      screen = <Following />
      break
    case 'panel':
      screen = <Panel />
      break
    case 'cuenta':
      screen = <Suspense fallback={<CocoLoading />}><Cuenta /></Suspense>
      break
    case 'fundacion':
    case 'fundacion-publicar':
    case 'fundacion-voluntariado':
    case 'fundacion-novedad':
      screen = (
        <Suspense fallback={<CocoLoading />}>
          <FundacionArea vista={vistasFundacion[route.name]} />
        </Suspense>
      )
      break
    case 'jornadas':
    case 'jornada':
    case 'folio':
      screen = (
        <Suspense fallback={<CocoLoading />}>
          <JornadasArea
            vista={route.name === 'jornadas' ? { tipo: 'lista' } : { tipo: route.name === 'jornada' ? 'detalle' : 'folio', id: route.id }}
          />
        </Suspense>
      )
      break
    case 'recuperar':
    case 'restablecer':
    case 'entrar':
    case 'crear-cuenta':
    case 'registro':
    case 'registro-rol':
    case 'auth-callback':
      screen = <Suspense fallback={<CocoLoading />}><RegistroArea route={route} /></Suspense>
      break
    case 'moderacion':
      screen = <Suspense fallback={<CocoLoading />}><ModeracionArea vista={route.vista} /></Suspense>
      break
    case 'como-funciona':
      screen = <ComoFunciona />
      break
    case 'system':
      screen = import.meta.env.DEV ? <SystemGallery /> : null
      break
    case 'role':
      if (route.page === 'organizacion' && (route.role === 'fundacion' || route.role === 'tienda')) {
        screen = <CocoLoading title="Abriendo tu cuenta…" />
      } else if (route.role === 'fundacion' && route.page === 'tiendas') {
        screen = <Suspense fallback={<CocoLoading />}><TiendasArea slug={route.slug} /></Suspense>
      } else if (route.role === 'tienda' && (route.page === 'pedidos' || route.page === 'catalogo')) {
        screen = (
          <Suspense fallback={<CocoLoading />}>
            <TiendaArea vista={route.page} />
          </Suspense>
        )
      } else if (route.role === 'fundacion' && route.page === 'jornadas') {
        screen = <Suspense fallback={<CocoLoading />}><JornadasFundacion /></Suspense>
      } else {
        screen = <RoleScreen route={route} />
      }
      break
    default:
      screen = (
        <main className="screen">
          <div className="screen__body screen__body--top">
            <EmptyState
              title="Esta página no existe"
              description="Coco buscó por todos lados y no la encontró."
              action={
                <Button variant="ink" href={paths.home}>
                  Ir al inicio
                </Button>
              }
            />
          </div>
        </main>
      )
  }

  return (
    <div className="app">
      {enRevision ? null : <SessionControls />}
      <div key={claveDePantalla(route.name)} className="coco-screen">{screen}</div>
      {/* Una sola barra por rol (donante, fundación, tienda o moderación), igual en todas las pantallas. */}
      {!user || enRevision || ['entrar', 'crear-cuenta', 'recuperar', 'restablecer', 'auth-callback'].includes(route.name) ? null
        : <RoleDock route={route} sesion={sesion} />}
    </div>
  )
}

export default App
