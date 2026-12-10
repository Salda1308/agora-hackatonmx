import { Button } from '../components/ui/Button'
import { Card } from '../components/ui/Card'
import { Coco } from '../components/ui/Coco'
import { registroPaths } from '../auth/registro-routes'
import { paths } from '../lib/router'
import './ComoFunciona.css'

const guias = [
  {
    id: 'donar',
    titulo: 'Si quieres donar',
    pasos: [
      'Crea tu cuenta y confirma tu correo.',
      'Elige una solicitud de una fundación y los artículos que quieres cubrir.',
      'Paga las unidades con CoDi directamente a la tienda.',
      'Sigue tu donación en "Siguiendo" hasta que la fundación recoja el pedido.',
    ],
  },
  {
    id: 'fundacion',
    titulo: 'Si eres una fundación',
    pasos: [
      'Crea tu cuenta y solicita el alta de tu fundación. El equipo de Ágora la revisa antes de abrirla.',
      'Publica una solicitud: elige una tienda y los artículos de su catálogo, con su precio.',
      'Cuando el pedido esté listo, recógelo en la tienda y muéstrale tu código de recogida.',
      'También puedes convocar voluntarios y compartir novedades de tu trabajo.',
    ],
  },
  {
    id: 'tienda',
    titulo: 'Si tienes una tienda',
    pasos: [
      'Crea tu cuenta y solicita el alta de tu tienda. El equipo de Ágora la revisa antes de abrirla.',
      'Mantén tu catálogo al día: cada artículo lleva su precio.',
      'Prepara cada pedido y márcalo como "Listo".',
      'Cuando llegue la fundación, escribe su código en "Confirmar recogida". El pago ya lo hizo la persona donante.',
    ],
  },
] as const

const claves = [
  'El dinero va directo a la tienda. Ágora no recibe ni guarda dinero.',
  'Ágora no vende artículos ni hace reembolsos. Si algo falla con un pedido, se resuelve con la tienda.',
  'Todas las fundaciones y tiendas pasan por una revisión del equipo antes de aparecer.',
  'La entrega se confirma con un código de recogida: sin código correcto no se marca como entregada.',
  'Durante el piloto hay un tope por cobro.',
]

/** Página pública que explica el recorrido completo, para visitantes y para cualquier rol. */
export function ComoFunciona() {
  return <main className="screen"><div className="screen__body screen__body--top cf">
    <header className="cf-head">
      <Coco pose="saludando" size={132} />
      <h1 className="page-title">Cómo funciona Ágora</h1>
      <p className="cf-lead">Ágora conecta a quien quiere ayudar con fundaciones que necesitan cosas concretas, y cada donación llega al artículo que se pidió.</p>
    </header>

    <div className="cf-guias">
      {guias.map(g => <Card key={g.id} className="cf-guia" aria-labelledby={`cf-${g.id}`}>
        <h2 id={`cf-${g.id}`} className="cf-guia__title">{g.titulo}</h2>
        <ol className="cf-pasos">{g.pasos.map(p => <li key={p}>{p}</li>)}</ol>
      </Card>)}
    </div>

    <section className="cf-claves" aria-labelledby="cf-claves">
      <h2 id="cf-claves" className="cf-claves__title">Lo que conviene saber</h2>
      <ul>{claves.map(c => <li key={c}>{c}</li>)}</ul>
    </section>

    <div className="cf-cta">
      <Button variant="accent" href={registroPaths.crearCuenta}>Crear cuenta</Button>
      <Button variant="outline" href={registroPaths.entrar}>Iniciar sesión</Button>
      <a className="cf-volver" href={paths.home}>Volver al inicio</a>
    </div>
  </div></main>
}
