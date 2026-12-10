import { useEffect, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import type { User } from '@supabase/supabase-js'
import { roleLabels } from '../../auth/roles'
import type { Role } from '../../auth/roles'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { Chip } from '../../components/ui/Chip'
import { supabase } from '../../lib/supabase'

const bucket = 'avatares'
const rutaFoto = (id: string) => `${id}/avatar.jpg`

async function prepararFoto(file: File): Promise<Blob> {
  if (!file.type.startsWith('image/') || file.size > 8 * 1024 * 1024) {
    throw new Error('Elige una imagen de hasta 8 MB.')
  }
  const imagen = await createImageBitmap(file)
  try {
    const escala = Math.min(1, 320 / Math.max(imagen.width, imagen.height))
    const lienzo = document.createElement('canvas')
    lienzo.width = Math.max(1, Math.round(imagen.width * escala))
    lienzo.height = Math.max(1, Math.round(imagen.height * escala))
    const contexto = lienzo.getContext('2d')
    if (!contexto) throw new Error('No pudimos procesar la imagen.')
    contexto.drawImage(imagen, 0, 0, lienzo.width, lienzo.height)
    const foto = await new Promise<Blob | null>((resolve) => lienzo.toBlob(resolve, 'image/jpeg', 0.82))
    if (!foto) throw new Error('No pudimos procesar la imagen.')
    return foto
  } finally {
    imagen.close()
  }
}

export function PerfilCuenta({ user, role, esModerador, nombreInicial, puedeEditarNombre }: { user: User; role: Role | null; esModerador: boolean; nombreInicial: string | null; puedeEditarNombre: boolean }) {
  const [foto, setFoto] = useState<string | null>(null)
  const fotoRef = useRef<string | null>(null)
  const [nombre, setNombre] = useState(() => nombreInicial === 'Donante' || nombreInicial === 'Integrante' ? '' : nombreInicial ?? '')
  const [editando, setEditando] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [aviso, setAviso] = useState<string | null>(null)
  const esDemo = user.email?.endsWith('@demo.agora.test') ?? false

  useEffect(() => {
    let vigente = true
    if (supabase && puedeEditarNombre) {
      void supabase.from('perfiles').select('nombre_visible').eq('id', user.id).maybeSingle().then(({ data }) => {
        if (vigente && data) {
          const guardado = data.nombre_visible
          setNombre(guardado === 'Donante' || guardado === 'Integrante' ? '' : guardado ?? '')
        }
      })
    }
    return () => { vigente = false }
  }, [user.id, puedeEditarNombre])

  function mostrarFoto(blob: Blob) {
    if (fotoRef.current) URL.revokeObjectURL(fotoRef.current)
    fotoRef.current = URL.createObjectURL(blob)
    setFoto(fotoRef.current)
  }

  useEffect(() => {
    let vigente = true
    if (supabase) {
      void supabase.storage.from(bucket).download(rutaFoto(user.id)).then(({ data }) => {
        if (vigente && data) mostrarFoto(data)
      })
    }
    return () => {
      vigente = false
      if (fotoRef.current) URL.revokeObjectURL(fotoRef.current)
      fotoRef.current = null
    }
  }, [user.id])

  async function subir(event: ChangeEvent<HTMLInputElement>) {
    const archivo = event.target.files?.[0]
    event.target.value = ''
    if (!archivo || !supabase || ocupado) return
    setOcupado(true)
    setError(null)
    setAviso(null)
    try {
      const jpeg = await prepararFoto(archivo)
      const { error: fallo } = await supabase.storage.from(bucket).upload(rutaFoto(user.id), jpeg, {
        upsert: true, contentType: 'image/jpeg', cacheControl: '0',
      })
      if (fallo) throw fallo
      mostrarFoto(jpeg)
      setAviso('Foto actualizada.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No pudimos subir la foto.')
    } finally {
      setOcupado(false)
    }
  }

  async function quitarFoto() {
    if (!supabase || ocupado) return
    setOcupado(true)
    setError(null)
    const { error: fallo } = await supabase.storage.from(bucket).remove([rutaFoto(user.id)])
    if (fallo) setError('No pudimos quitar la foto.')
    else {
      if (fotoRef.current) URL.revokeObjectURL(fotoRef.current)
      fotoRef.current = null
      setFoto(null)
      setAviso('Foto eliminada.')
    }
    setOcupado(false)
  }

  async function guardarNombre() {
    if (!supabase || ocupado) return
    const limpio = nombre.trim().replace(/\s+/g, ' ')
    if (limpio.length < 2 || limpio.length > 80) { setError('Usa un nombre de 2 a 80 caracteres.'); return }
    setOcupado(true)
    setError(null)
    const { error: fallo } = await supabase.from('perfiles').update({ nombre_visible: limpio }).eq('id', user.id)
    if (fallo) setError('No pudimos guardar el nombre.')
    else { setNombre(limpio); setEditando(false); setAviso('Nombre actualizado.') }
    setOcupado(false)
  }

  const nombreMostrado = nombre.trim() || user.email?.split('@')[0] || 'Tu cuenta'
  const iniciales = nombreMostrado.slice(0, 2).toUpperCase()

  return (
    <section className="cta-section" aria-label="Perfil de cuenta">
      <Card className="cta-profile">
        <div className="cta-profile__identity">
          <div className="cta-profile__avatar" aria-label={foto ? 'Tu foto de perfil' : `Avatar de ${nombreMostrado}`}>
            {foto ? <img src={foto} alt="" /> : <span aria-hidden="true">{iniciales}</span>}
          </div>
          <div className="cta-profile__info">
            <span className="cta-profile__eyebrow">Perfil personal</span>
            <h2>{nombreMostrado}</h2>
            <p>{user.email}</p>
            <div className="wrap-row">
              {esModerador ? <Chip tone="ink">Equipo Ágora</Chip> : role ? <Chip tone="ink">{roleLabels[role]}</Chip> : null}
              <Chip tone={user.email_confirmed_at ? 'lime' : 'yellow'}>{user.email_confirmed_at ? 'Correo confirmado' : 'Confirma tu correo'}</Chip>
            </div>
          </div>
        </div>
        {!esDemo && user.email_confirmed_at ? <div className="cta-profile__actions">
          <label className="cta-profile__upload">
            <span>{ocupado ? 'Guardando…' : foto ? 'Cambiar foto' : 'Agregar foto'}</span>
            <input type="file" accept="image/*" onChange={(event) => void subir(event)} disabled={ocupado} aria-label="Elegir foto de perfil" />
          </label>
          {foto ? <Button variant="outline" disabled={ocupado} onClick={() => void quitarFoto()}>Quitar foto</Button> : null}
          {puedeEditarNombre ? <Button variant="outline" disabled={ocupado} onClick={() => { setEditando(!editando); setError(null) }}>
            {editando ? 'Cancelar edición' : 'Editar nombre'}
          </Button> : null}
        </div> : null}
        {editando ? <div className="cta-profile__edit">
          <label htmlFor="cta-nombre">Nombre visible</label>
          <input id="cta-nombre" value={nombre} maxLength={80} autoComplete="name"
            onChange={(event) => setNombre(event.target.value)} disabled={ocupado} />
          <Button variant="ink" disabled={ocupado} onClick={() => void guardarNombre()}>Guardar nombre</Button>
        </div> : null}
        {error ? <p className="cta-error" role="alert">{error}</p> : null}
        {aviso ? <p className="cta-success" role="status">{aviso}</p> : null}
      </Card>
    </section>
  )
}
