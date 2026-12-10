import { lazy, Suspense, useEffect } from 'react'
import { RoleDock } from './auth/RoleDock'
import { RoleScreen } from './auth/RoleScreen'
import { SessionControls } from './auth/SessionControls'
import { useSession } from './auth/useSession'
import { useEquipo } from './auth/useEquipo'
import { requiereSesion } from './auth/access-routes'
import { PublicLanding } from './screens/PublicLanding'
import { useTrasConfirmar } from './auth/useTrasConfirmar'
import { EmptyState } from './components/ui/EmptyState'
import { CocoLoading } from './components/ui/CocoLoading'
import { Button } from './components/ui/Button'
import { paths, useRoute } from './lib/router'
import { Directory } from './screens/Directory'
import { Following } from './screens/Following'
import { Home } from './screens/Home'
import { RequestDetail } from './screens/RequestDetail'
import { Panel } from './screens/Panel'
import { SystemGallery } from './screens/SystemGallery'

// Área de fundación (T06): carga aparte, con su propia sesión de Supabase.
const FundacionArea = lazy(() => import('./screens/fundacion/FundacionArea'))
// Área de tienda (T08): pedidos y catálogo; "Mi tienda" sigue en RoleScreen.
const TiendaArea = lazy(() => import('./screens/tienda/TiendaArea'))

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

function App() {
  const current = useRoute()
  const route = current.name === 'system' && !import.meta.env.DEV ? { name: 'not-found' as const } : current
  const { user, status, retry } = useSession()
  useTrasConfirmar()
  const { fase, refrescar } = useEquipo()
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
      screen = (
        <Suspense fallback={<CocoLoading />}>
          <FundacionArea vista={route.name === 'fundacion' ? 'lista' : 'publicar'} />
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
    case 'system':
      screen = import.meta.env.DEV ? <SystemGallery /> : null
      break
    case 'role':
      if (route.page === 'organizacion' && (route.role === 'fundacion' || route.role === 'tienda')) {
        screen = <Suspense fallback={<CocoLoading />}><OrganizacionPage own ownerRole={route.role} /></Suspense>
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
      <SessionControls />
      <div key={route.name === 'crear-cuenta' ? 'entrar' : route.name} className="coco-screen">{screen}</div>
      {/* Una sola barra por rol (donante, fundación, tienda o moderación), igual en todas las pantallas. */}
      {!user || ['entrar', 'crear-cuenta', 'recuperar', 'restablecer', 'auth-callback'].includes(route.name) ? null
        : <RoleDock route={route} />}
    </div>
  )
}

export default App
