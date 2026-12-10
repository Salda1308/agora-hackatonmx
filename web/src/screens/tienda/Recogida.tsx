import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { Field } from '../../components/ui/FormModal'
import { describe } from '../../components/ui/describe'
import { IconCheck } from '../../components/ui/icons'
import { confirmarRecogida } from './api'
import type { Pedido } from './api'

/**
 * Recogida de un pedido listo (T21). La tienda no ve el código: lo teclea cuando el
 * representante de la fundación se lo muestra y el servidor lo compara. 5 códigos incorrectos la bloquean.
 * El código se captura en la misma fila (sin modal): cabe en el riel y en móvil.
 */
export function Recogida({ pedido, abierto, onAbrir, onCerrar, onConfirmada }: {
  pedido: Pedido
  abierto: boolean
  onAbrir: () => void
  onCerrar: () => void
  onConfirmada: () => void
}) {
  const [codigo, setCodigo] = useState('')
  const [enviando, setEnviando] = useState(false)
  const [aviso, setAviso] = useState<string | null>(null)
  const [restantes, setRestantes] = useState(pedido.intentos_restantes)
  const [bloqueada, setBloqueada] = useState(pedido.bloqueada)
  const campo = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (abierto) campo.current?.focus()
  }, [abierto])

  if (pedido.estado !== 'listo') return null

  if (bloqueada) {
    return (
      <p className="tda-error" role="alert">
        Hubo 5 códigos incorrectos. El equipo de Ágora revisará esta recogida.
      </p>
    )
  }

  const cerrar = () => {
    setCodigo('')
    setAviso(null)
    onCerrar()
  }

  const enviar = async (ev: FormEvent) => {
    ev.preventDefault()
    if (codigo.trim().length === 0 || enviando) return
    setAviso(null)
    setEnviando(true)
    try {
      const r = await confirmarRecogida(pedido.id, codigo)
      if (r.resultado === 'confirmada') {
        onConfirmada()
        return
      }
      setCodigo('')
      setRestantes(r.intentos_restantes)
      if (r.resultado === 'bloqueada') setBloqueada(true)
      else setAviso(`Código incorrecto. Quedan ${r.intentos_restantes} intentos.`)
    } catch (e) {
      setAviso(e instanceof Error ? e.message : 'No se pudo confirmar.')
    } finally {
      setEnviando(false)
    }
  }

  if (!abierto) {
    return (
      <div className="tda-recogida">
        <Button variant="outline" icon={<IconCheck />} onClick={onAbrir}>Confirmar recogida</Button>
        {restantes < 5 ? <p className="tda-muted">Quedan {restantes} intentos.</p> : null}
      </div>
    )
  }

  const id = `tda-codigo-${pedido.id}`
  return (
    <form className="tda-recogida tda-recogida--abierta" noValidate onSubmit={(ev) => void enviar(ev)}>
      <Field id={id} label="Código que te muestra la fundación"
        hint={aviso ? '6 letras o números.' : `6 letras o números. Quedan ${restantes} intentos.`} error={aviso}>
        <input
          {...describe(id, 'ayuda', aviso)}
          ref={campo}
          value={codigo}
          onChange={(ev) => setCodigo(ev.target.value.toUpperCase())}
          maxLength={6}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          inputMode="text"
          className="tda-recogida__input"
        />
      </Field>
      <div className="tda-recogida__acciones">
        <Button type="submit" disabled={enviando || codigo.trim().length === 0} aria-busy={enviando || undefined}>
          {enviando ? 'Confirmando…' : 'Confirmar'}
        </Button>
        <Button variant="ghost" disabled={enviando} onClick={cerrar}>Cancelar</Button>
      </div>
    </form>
  )
}
