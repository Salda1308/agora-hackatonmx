import { registroPaths } from '../auth/registro-routes'
import { LegalFooter } from '../components/LegalLinks'
import { Coco } from '../components/ui/Coco'
import './public-landing.css'

export function PublicLanding() {
  return <main className="public-landing">
    <section className="public-landing__hero" aria-labelledby="public-title">
      <div className="public-landing__copy">
        <span className="public-landing__eyebrow">Una comunidad que mueve ayuda</span>
        <h1 id="public-title">Cada gesto puede cambiar una historia<span aria-hidden="true">.</span></h1>
        <p>Ágora reúne a personas, fundaciones y tiendas para que la ayuda llegue a donde hace falta.</p>
        <div className="public-landing__actions">
          <a className="public-landing__primary" href={registroPaths.crearCuenta}>Quiero participar <span aria-hidden="true">↗</span></a>
          <a className="public-landing__secondary" href={registroPaths.entrar}>Ya tengo cuenta</a>
        </div>
      </div>
      <div className="public-landing__art" aria-hidden="true"><span className="public-landing__sun" /><Coco size={300} pose="saludando" /></div>
    </section>
    <section className="public-landing__steps" aria-labelledby="steps-title">
      <p className="public-landing__eyebrow">Así funciona</p>
      <h2 id="steps-title">Un espacio para actuar juntos</h2>
      <div className="public-landing__grid">
        <article><span>01</span><h3>Encuentra una causa</h3><p>Conoce las solicitudes de organizaciones verificadas.</p></article>
        <article><span>02</span><h3>Participa a tu manera</h3><p>Dona, acompaña una jornada o comparte una historia.</p></article>
        <article><span>03</span><h3>Sigue el impacto</h3><p>Consulta las novedades y el avance de la comunidad.</p></article>
      </div>
    </section>
    <LegalFooter />
  </main>
}
