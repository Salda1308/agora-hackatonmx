import { useEffect, useMemo, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { Chip } from '../../components/ui/Chip'
import { Coco } from '../../components/ui/Coco'
import { Stepper } from '../../components/ui/Stepper'
import { FilePicker } from '../../components/ui/FilePicker'
import { Field } from '../../components/ui/FormModal'
import { describe } from '../../components/ui/describe'
import { PanelRiel } from '../../components/dash/Dash'
import { paths } from '../../lib/router'
import { supabase } from '../../lib/supabase'
import { cargarMiPagina, publicarNovedad } from './publicar-novedad'
import type { MiPagina } from './publicar-novedad'
import { MAX_IMAGENES, PASOS_NOVEDAD, TEXTO_MAX, TIPOS_IMAGEN, errorDeImagen, novedadInicial, primerPasoConError, validarPaso } from './pasos-novedad'
import type { DatosNovedad, ErroresNovedad } from './pasos-novedad'
import '../fundacion/fundacion.css'
// Comparte el patrón de paso a paso (nj-*) con Convocar un voluntariado.
import '../jornadas/nueva-jornada.css'
import './nueva-publicacion.css'

const PASOS: { titulo: string; ayuda: string }[] = [
  { titulo: '¿Qué quieres contar?', ayuda: 'Cuenta cómo avanza la ayuda, un logro o algo que quieras compartir con quienes te siguen.' },
  { titulo: '¿Quieres sumar fotos o un video?', ayuda: 'Es opcional. Puedes saltarte este paso y publicar solo texto.' },
  { titulo: 'Revisa y publica', ayuda: 'Así se verá en el feed y en la página de tu fundación. Puedes volver a cualquier paso.' },
]

/**
 * Compartir una novedad, paso a paso y dentro de la página (sin modal).
 * Mismas llamadas, límites y consentimiento que la publicación de Mi página (ver publicar-novedad.ts).
 */
export function NuevaPublicacion({ organizacionId }: { organizacionId: string }) {
  const [paso, setPaso] = useState(1)
  const [datos, setDatos] = useState<DatosNovedad>(novedadInicial)
  const [errores, setErrores] = useState<ErroresNovedad>({})
  const [enviando, setEnviando] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const [publicada, setPublicada] = useState(false)
  const [pagina, setPagina] = useState<MiPagina | null>(null)
  const [selector, setSelector] = useState(0)
  const titulo = useRef<HTMLHeadingElement>(null)
  const primero = useRef(true)

  useEffect(() => {
    if (!supabase) return
    let vigente = true
    cargarMiPagina(supabase, organizacionId).then((p) => vigente && setPagina(p)).catch(() => {})
    return () => { vigente = false }
  }, [organizacionId])

  // Al cambiar de paso, el foco va al título del paso para quien usa lector de pantalla o teclado.
  useEffect(() => {
    if (primero.current) { primero.current = false; return }
    titulo.current?.focus()
    titulo.current?.scrollIntoView({ block: 'nearest' })
  }, [paso, publicada])

  // Vistas previas de las fotos elegidas; se liberan al cambiar la lista o al salir.
  const vistas = useMemo(() => datos.imagenes.map((archivo) => URL.createObjectURL(archivo)), [datos.imagenes])
  useEffect(() => () => vistas.forEach((url) => URL.revokeObjectURL(url)), [vistas])

  const bloqueada = pagina ? !pagina.verificada || pagina.suspendida : false

  // Los errores aparecen al intentar avanzar y, desde entonces, se corrigen mientras se escribe.
  const cambiar = <K extends keyof DatosNovedad>(campo: K, valor: DatosNovedad[K]) => {
    const nuevo = { ...datos, [campo]: valor }
    setDatos(nuevo)
    if (Object.keys(errores).length > 0) setErrores(validarPaso(paso, nuevo))
  }
  const irAPaso = (n: number) => { setErrores({}); setFallo(null); setPaso(n) }
  const atras = () => (paso === 1 ? (window.location.hash = paths.fundacionPublicar) : irAPaso(paso - 1))

  const agregarFoto = (archivo: File | undefined) => {
    if (!archivo) return
    setSelector((n) => n + 1)
    const problema = errorDeImagen(archivo)
    if (problema) { setErrores({ imagenes: problema }); return }
    if (datos.imagenes.length >= MAX_IMAGENES) { setErrores({ imagenes: `Puedes agregar hasta ${MAX_IMAGENES} imágenes.` }); return }
    setErrores({})
    setDatos({ ...datos, imagenes: [...datos.imagenes, archivo] })
  }
  const quitarFoto = (indice: number) => {
    setErrores({})
    setDatos({ ...datos, imagenes: datos.imagenes.filter((_, i) => i !== indice) })
  }

  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    if (enviando) return
    if (paso < 3) {
      const errs = validarPaso(paso, datos)
      if (Object.keys(errs).length > 0) { setErrores(errs); return }
      irAPaso(paso + 1)
      return
    }
    const pendiente = primerPasoConError(datos)
    if (pendiente) { setErrores(validarPaso(pendiente, datos)); setFallo(null); setPaso(pendiente); return }
    if (!supabase || bloqueada) return
    setFallo(null)
    setEnviando(true)
    try {
      await publicarNovedad(supabase, { organizacionId, texto: datos.texto, video: datos.video, imagenes: datos.imagenes, consentimiento: datos.consentimiento })
      setPublicada(true)
    } catch (err) {
      setFallo(err instanceof Error ? err.message : 'No pudimos publicar.')
    } finally {
      setEnviando(false)
    }
  }

  if (publicada) {
    return (
      <main className="screen fnd-screen fnd-screen--lista nj">
        <div className="screen__body screen__body--top">
          <section className="nj-listo" aria-labelledby="np-listo-titulo">
            <Coco pose="pulgar-arriba" size={150} animation="celebrate" />
            <h1 id="np-listo-titulo" ref={titulo} tabIndex={-1}>Tu novedad ya está publicada</h1>
            <p>Ya aparece en el feed y en la página pública de tu fundación.</p>
            <div className="nj-nav">
              {pagina?.slug ? <Button variant="outline" href={paths.organization(pagina.slug)}>Ver mi página</Button> : null}
              <Button href={paths.fundacionPublicar}>Volver a Publicar</Button>
            </div>
          </section>
        </div>
      </main>
    )
  }

  const actual = PASOS[paso - 1]
  const resumenTexto = datos.texto.trim()
  const fotos = datos.imagenes.length

  return (
    <main className="screen fnd-screen fnd-screen--ancha nj np">
      <div className="screen__body screen__body--top">
        <header className="nj-cabeza">
          <h1 className="page-title">Compartir una novedad</h1>
          <Stepper current={paso} total={PASOS_NOVEDAD.length} title={PASOS_NOVEDAD[paso - 1]} onBack={atras} />
        </header>

        {bloqueada ? (
          <div className="fnd-aviso np-aviso" role="status">
            <Chip tone="yellow">{pagina?.suspendida ? 'Suspendida' : 'En revisión'}</Chip>
            <p>Podrás publicar cuando el equipo de Ágora active tu fundación.</p>
          </div>
        ) : null}

        <div className="nj-cuerpo">
          <form className="nj-form" noValidate onSubmit={(e) => void enviar(e)} aria-labelledby="np-paso-titulo">
            <div className="nj-paso">
              <h2 id="np-paso-titulo" ref={titulo} tabIndex={-1}>{actual.titulo}</h2>
              <p className="nj-ayuda">{actual.ayuda}</p>

              {paso === 1 ? (
                <div className="nj-campos">
                  <Field id="nov-texto" label="Tu novedad" hint={`${datos.texto.trim().length} de ${TEXTO_MAX} caracteres`} error={errores.texto}>
                    <textarea {...describe('nov-texto', 'ayuda', errores.texto)} rows={8} maxLength={TEXTO_MAX} placeholder="Cuenta cómo avanza la ayuda…" value={datos.texto} onChange={(e) => cambiar('texto', e.target.value)} />
                  </Field>
                </div>
              ) : null}

              {paso === 2 ? (
                <div className="nj-campos">
                  <Field id="nov-imagen" label="Fotos" hint={`Hasta ${MAX_IMAGENES} imágenes JPG, PNG o WebP de 5 MB. Quitamos los metadatos y la ubicación al procesarlas.`} error={errores.imagenes}>
                    {fotos < MAX_IMAGENES
                      ? <FilePicker key={selector} id="nov-imagen" describedBy={errores.imagenes ? 'nov-imagen-ayuda nov-imagen-error' : 'nov-imagen-ayuda'} invalid={Boolean(errores.imagenes)} accept={TIPOS_IMAGEN.join(',')} buttonLabel={fotos ? 'Agregar otra foto' : 'Elegir una foto'} emptyLabel="Ninguna foto elegida" onFile={agregarFoto} />
                      : <p className="nj-ayuda">Llegaste al máximo de {MAX_IMAGENES} fotos.</p>}
                  </Field>
                  {fotos ? (
                    <ul className="np-fotos" aria-label="Fotos elegidas">
                      {datos.imagenes.map((archivo, i) => (
                        <li key={`${archivo.name}-${archivo.lastModified}-${i}`} className="np-foto">
                          <img src={vistas[i]} alt={`Vista previa de ${archivo.name}`} />
                          <Button variant="ghost" className="fnd-btn-sm" onClick={() => quitarFoto(i)}>Quitar<span className="visually-hidden"> {archivo.name}</span></Button>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  <Field id="nov-video" label="Video" hint="YouTube o Vimeo. Se incrusta el enlace; no subimos archivos de video." error={errores.video}>
                    <input {...describe('nov-video', 'ayuda', errores.video)} type="url" inputMode="url" autoComplete="off" placeholder="https://www.youtube.com/watch?v=…" value={datos.video} onChange={(e) => cambiar('video', e.target.value)} />
                  </Field>
                </div>
              ) : null}

              {paso === 3 ? (
                <div className="nj-revision">
                  <section className="nj-grupo" aria-label="Tu novedad">
                    <dl>
                      <div className="nj-dato"><dt>Texto</dt><dd>{resumenTexto || 'Por completar'}</dd></div>
                    </dl>
                    <Button variant="ghost" className="fnd-btn-sm" onClick={() => irAPaso(1)}>Editar<span className="visually-hidden">: texto</span></Button>
                  </section>
                  <section className="nj-grupo" aria-label="Fotos y video">
                    <dl>
                      <div className="nj-dato">
                        <dt>Fotos</dt>
                        <dd className={fotos ? undefined : 'nj-dato--vacio'}>
                          {fotos ? <span className="np-miniaturas">{vistas.map((src, i) => <img key={src} src={src} alt={`Foto ${i + 1}`} />)}</span> : 'Sin fotos'}
                        </dd>
                      </div>
                      <div className="nj-dato"><dt>Video</dt><dd className={datos.video.trim() ? undefined : 'nj-dato--vacio'}>{datos.video.trim() || 'Sin video'}</dd></div>
                    </dl>
                    <Button variant="ghost" className="fnd-btn-sm" onClick={() => irAPaso(2)}>Editar<span className="visually-hidden">: fotos y video</span></Button>
                  </section>
                  <div className="np-consentimiento">
                    <label className="fm-check">
                      <input type="checkbox" checked={datos.consentimiento} aria-invalid={errores.consentimiento ? true : undefined} aria-describedby={errores.consentimiento ? 'nov-consentimiento-error' : undefined} onChange={(e) => cambiar('consentimiento', e.target.checked)} />
                      Declaro tener consentimiento de las personas que aparecen. No muestro menores de edad.
                    </label>
                    {errores.consentimiento ? <p id="nov-consentimiento-error" className="fm-error" role="alert">{errores.consentimiento}</p> : null}
                  </div>
                </div>
              ) : null}

              {fallo ? <p className="fm-alert" role="alert">{fallo}</p> : null}
            </div>

            <div className="nj-nav">
              <Button variant="outline" onClick={atras} disabled={enviando}>Atrás</Button>
              <Button type="submit" disabled={enviando || (paso === 3 && bloqueada)} aria-busy={enviando || undefined}>
                {paso < 3 ? 'Siguiente' : enviando ? 'Publicando…' : 'Publicar novedad'}
              </Button>
            </div>
          </form>

          <aside className="nj-lado" aria-label="Vista previa de la novedad">
            <PanelRiel titulo="Tu novedad">
              <dl className="nj-vista">
                <Dato etiqueta="Texto" valor={resumenTexto.length > 120 ? `${resumenTexto.slice(0, 120)}…` : resumenTexto} />
                <Dato etiqueta="Fotos" valor={fotos ? String(fotos) : ''} vacio="Sin fotos" />
                <Dato etiqueta="Video" valor={datos.video.trim() && !validarPaso(2, { ...datos, imagenes: [] }).video ? 'Incluido' : ''} vacio="Sin video" />
              </dl>
            </PanelRiel>
          </aside>
        </div>
      </div>
    </main>
  )
}

function Dato({ etiqueta, valor, vacio = 'Por completar' }: { etiqueta: string; valor: string; vacio?: string }) {
  return (
    <div className="nj-dato">
      <dt>{etiqueta}</dt>
      <dd className={valor ? undefined : 'nj-dato--vacio'}>{valor || vacio}</dd>
    </div>
  )
}
