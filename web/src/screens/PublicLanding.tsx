import { LegalFooter } from '../components/LegalLinks'
import { PortadaPublica } from '../features/feed/Portada'

/** Landing del visitante sin sesión: la misma portada del Inicio, sin datos ni feed. */
export function PublicLanding() {
  return <main className="screen social-home">
    <PortadaPublica />
    <footer className="splash-footer"><LegalFooter /></footer>
  </main>
}
