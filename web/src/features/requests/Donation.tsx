import { useSession } from '../../auth/useSession'
import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../../lib/supabase'
import { LegalLinks } from '../../components/LegalLinks'
import { Button } from '../../components/ui/Button'
import { Card } from '../../components/ui/Card'
import { formatMXN, type PublicRequest } from './data'
import './donation.css'
import { PaymentConfirmationModal } from './PaymentConfirmationModal'
import { PaymentStatus, ReceiptSummary, type Receipt } from './PaymentStatus'
import { readPayment, saveReceipt, type StoredCharge } from './receipt-storage'

type Method = 'qr' | 'push' | 'link'

export function Donation({ request }: { request: PublicRequest }) {
  const { user } = useSession()
  return <DonationForAccount key={user?.id ?? 'visitante'} request={request}/>
}
function DonationForAccount({ request }: { request: PublicRequest }) {
  const { user, role, status } = useSession()
  const storageId = `${user?.id ?? 'visitante'}:${request.id}`
  const [quantities, setQuantities] = useState<Record<string, number>>({})
  const [method, setMethod] = useState<Method>('qr')
  const [phone, setPhone] = useState('')
  const [charge, setCharge] = useState<StoredCharge | null>(() =>
    readPayment(storageId),
  )
  const [confirmed, setConfirmed] = useState(false)
  const [receipt, setReceipt] = useState<Receipt | null>(null)
  const [showConfirmation, setShowConfirmation] = useState(false)
  const markPaid = useCallback(
    (nextReceipt: Receipt | null) => {
      setConfirmed(true)
      setReceipt(nextReceipt)
      saveReceipt(storageId, nextReceipt)
      if (charge?.pagoId) {
        try {
          const seenKey = `agora-payment-modal-${charge.pagoId}`
          const alreadySeen = sessionStorage.getItem(seenKey) === 'seen'
          sessionStorage.setItem(seenKey, 'seen')
          setShowConfirmation(!alreadySeen)
        } catch {
          setShowConfirmation(true)
        }
      } else {
        setShowConfirmation(true)
      }
    },
    [charge, storageId],
  )
  const [qr, setQr] = useState('')
  const [imageFailed, setImageFailed] = useState(false)
  const qrImageValid =
    typeof charge?.qrImage === 'string' &&
    /^(data:image\/png;base64,)?[A-Za-z0-9+/=\s]+$/.test(charge.qrImage)
  useEffect(() => {
    let active = true
    if (charge?.qrString && (!qrImageValid || imageFailed))
      void import('qrcode')
        .then(({ default: QRCode }) =>
          QRCode.toDataURL(charge.qrString!, {
            width: 320,
            margin: 4,
            errorCorrectionLevel: 'M',
          }),
        )
        .then((value) => {
          if (active) setQr(value)
        })
        .catch(() => {})
    return () => {
      active = false
    }
  }, [charge, imageFailed, qrImageValid])
  const [busy, setBusy] = useState(false)
  const locked = useRef(false)
  const [message, setMessage] = useState('')
  const [uncertain, setUncertain] = useState(() => {
    try {
      return sessionStorage.getItem(`agora-attempt-${storageId}`) === 'pending'
    } catch {
      return false
    }
  })
  const items = request.items.filter((item) => (quantities[item.id] ?? 0) > 0)
  const total = items.reduce(
    (sum, item) => sum + Math.round(item.unitPrice * 100) * quantities[item.id],
    0,
  )
  const valid =
    items.length > 0 &&
    items.length <= 10 &&
    items.every(
      (item) =>
        Number.isInteger(quantities[item.id]) &&
        quantities[item.id] <= item.total - item.paid,
    )
  const create = async () => {
    if (
      locked.current ||
      charge ||
      !valid ||
      (method === 'push' && !/^\d{10}$/.test(phone))
    )
      return
    if (!supabase) {
      setMessage('El servicio no está configurado.')
      return
    }
    locked.current = true
    setBusy(true)
    setMessage('')
    try {
      sessionStorage.setItem(`agora-attempt-${storageId}`, 'pending')
    } catch {
      /* Do not retry if the response is uncertain. */
    }
    try {
      const { data, error, response } = await supabase.functions.invoke(
        'crear-cobro',
        {
          body: {
            solicitudId: request.id,
            metodo: method,
            articulos: items.map((item) => ({
              solicitudArticuloId: item.id,
              unidades: quantities[item.id],
            })),
            ...(method === 'push' ? { phoneNumber: phone } : {}),
          },
        },
      )
      setPhone('')
      let body = data
      const http =
        response ??
        (error && 'context' in error && error.context instanceof Response
          ? error.context
          : undefined)
      if (!body && http) {
        try {
          body = await http.clone().json()
        } catch {
          /* Treat invalid responses as uncertain. */
        }
      }
      if (body?.pagoId) {
        const saved: StoredCharge = {
          seguimientoToken: body.seguimientoToken,
          pagoId: body.pagoId,
          numRef: body.numRef,
          montoCentavos: body.montoCentavos,
          ...(http?.status === 201
            ? { qrString: body.qrString, qrImage: body.qrImage, url: body.url }
            : {}),
        }
        setCharge(saved)
        try {
          sessionStorage.setItem(
            `agora-payment-${storageId}`,
            JSON.stringify(saved),
          )
          sessionStorage.removeItem(`agora-attempt-${storageId}`)
        } catch {
          /* Still retain in memory. */
        }
      }
      if (http?.status === 201 && body?.pagoId) {
        setMessage(
          method === 'push'
            ? 'Revisa la solicitud CoDi en tu app bancaria.'
            : 'Completa el pago en tu app bancaria.',
        )
      } else if (
        http &&
        !body?.pagoId &&
        ([400, 401, 403, 404, 409, 413, 415, 422, 429].includes(http.status) ||
          // Rechazos de configuración: ocurren antes de llamar a pey, no hay cobro.
          (http.status === 503 &&
            ['TIENDA_SIN_CUENTA', 'CONFIGURACION_INCOMPLETA'].includes(
              body?.error?.codigo,
            )))
      ) {
        setMessage(
          body?.error?.mensaje ||
            'No se pudo crear el cobro. Revisa las unidades y vuelve a intentar.',
        )
        try {
          sessionStorage.removeItem(`agora-attempt-${storageId}`)
        } catch {
          /* Storage may be unavailable. */
        }
        locked.current = false
      } else {
        setUncertain(true)
        setMessage(
          body?.error?.mensaje ||
            'No pudimos confirmar si se creó el cobro. No vuelvas a pagar; conserva esta pantalla y consulta a la organización.',
        )
      }
    } catch {
      setPhone('')
      setUncertain(true)
      setMessage(
        'Se interrumpió la conexión. El cobro pudo haberse creado; no lo repitas. Consulta a la organización.',
      )
    } finally {
      setBusy(false)
    }
  }

  const resetDonation = () => {
    try {
      sessionStorage.removeItem(`agora-payment-${storageId}`)
      sessionStorage.removeItem(`agora-attempt-${storageId}`)
    } catch {
      /* Keep the confirmed receipt visible if storage cannot be cleared. */
    }
    setCharge(null)
    setConfirmed(false)
    setReceipt(null)
    setShowConfirmation(false)
    setQr('')
    setImageFailed(false)
    setQuantities({})
    setMessage('')
    setUncertain(false)
    locked.current = false
  }

  if (status !== 'ready') return <p role="status">Comprobando tu cuenta…</p>
  if (!user || !user.email_confirmed_at) return <Card><p>Para donar necesitas una cuenta con correo confirmado.</p><Button href="#/entrar">Entrar</Button><Button variant="outline" href="#/crear-cuenta">Crear cuenta</Button></Card>
  if (role === 'comprador') return <Card><p>Para donar, primero elige el tipo de tu cuenta.</p><Button href="#/registro">Elegir tipo de cuenta</Button></Card>
  if (role !== 'donante') return <p>Para donar utiliza una cuenta de donante.</p>

  if (charge || uncertain)
    return confirmed ? (
      <>
        <section className="donation donation--status" aria-labelledby="payment-title">
          <div className="donation__status-heading">
            <span className="ui-chip ui-chip--lime">Confirmado</span>
            <h2 id="payment-title">Pago confirmado</h2>
            <p>Gracias por apoyar a {request.org}. Estas son las unidades que sumaste.</p>
          </div>
          <div className="donation__status-meta">
            <span>Solicitud</span>
            <strong>{request.title}</strong>
            <span>Organización</span>
            <strong>{request.org}</strong>
          </div>
          {receipt ? (
            <ReceiptSummary receipt={receipt} />
          ) : (
            <div className="donation__receipt">
              <strong>{formatMXN((charge?.montoCentavos ?? 0) / 100)}</strong>
              <p>El comprobante detallado todavía no está disponible.</p>
              <p className="donation__reference">Referencia: {charge?.numRef}</p>
            </div>
          )}
          <div className="donation__status-actions">
            <Button size="lg" block href="#/siguiendo">
              Ver mis comprobantes
            </Button>
            <Button variant="outline" size="lg" block onClick={resetDonation}>
              Donar más unidades
            </Button>
          </div>
        </section>
        {showConfirmation && charge ? (
          <PaymentConfirmationModal
            request={request}
            receipt={receipt}
            amountCentavos={charge.montoCentavos}
            onClose={() => setShowConfirmation(false)}
          />
        ) : null}
      </>
    ) : (
      <section className="donation donation--status" aria-labelledby="payment-title">
        <div className="donation__status-heading">
          <span className="ui-chip ui-chip--yellow">Pago en seguimiento</span>
          <h2 id="payment-title">Tu intento de pago</h2>
          <p role="status">
            {message ||
              (uncertain
                ? 'No pudimos confirmar si se creó el cobro. No lo repitas; consulta a la organización.'
                : 'Tu intento de pago está guardado en esta pestaña.')}
          </p>
        </div>
        {charge && (
          <div className="donation__status-meta">
            <span>Referencia</span>
            <strong>{charge.numRef}</strong>
            <span>Total</span>
            <strong>{formatMXN(charge.montoCentavos / 100)}</strong>
            <p className="donation__reference">ID de pago: {charge.pagoId}</p>
          </div>
        )}
        {!imageFailed &&
          charge?.qrImage &&
          /^(data:image\/png;base64,)?[A-Za-z0-9+/=\s]+$/.test(
            charge.qrImage,
          ) && (
            <img
              className="donation__qr"
              alt="QR de CoDi para pagar"
              onError={() => setImageFailed(true)}
              src={
                charge.qrImage.startsWith('data:')
                  ? charge.qrImage
                  : `data:image/png;base64,${charge.qrImage}`
              }
            />
          )}
        {!qr || !charge || confirmed ? null : (
          <img className="donation__qr" src={qr} alt="QR de CoDi para pagar" />
        )}
        {!charge?.qrImage && charge?.qrString && !qr && (
          <div>
            <p>Contenido del QR CoDi:</p>
            <textarea
              readOnly
              aria-label="Contenido QR CoDi"
              value={charge.qrString}
            />
          </div>
        )}
        {!charge?.qrImage &&
          charge?.url &&
          /^https:\/\/app\.mipey\.mx(?:\/|$)/.test(charge.url) && (
            <Button href={charge.url} size="lg" block>
              Ir a pagar con CoDi
            </Button>
          )}
        <p>
          La barra muestra el avance de toda la solicitud; un cambio no confirma
          por sí solo tu pago.
        </p>
        {charge?.seguimientoToken ? (
          <PaymentStatus token={charge.seguimientoToken} onPaid={markPaid} />
        ) : (
          <p>
            Este intento no tiene token de seguimiento. Solicita el comprobante
            a la tienda u organización.
          </p>
        )}
      </section>
    )
  return (
    <section className="donation" aria-labelledby="donation-title">
      <h2 id="donation-title" className="section-title">
        Elige tus unidades
      </h2>
      <p>
        El pago va directo a la tienda. CoDi se confirma desde tu app bancaria.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void create()
        }}
      >
        <fieldset disabled={busy || request.state !== 'publicada'}>
          <legend>Artículos</legend>
          {request.items.map((item) => (
            <Card key={item.id}>
              <label className="donation__quantity">
                <span>
                  {item.name}
                  <small>
                    {formatMXN(item.unitPrice)} por unidad · faltan{' '}
                    {item.total - item.paid}
                  </small>
                </span>
                <input
                  aria-label={`Unidades de ${item.name}`}
                  type="number"
                  min="0"
                  max={Math.max(0, item.total - item.paid)}
                  step="1"
                  value={quantities[item.id] ?? 0}
                  onChange={(event) =>
                    setQuantities({
                      ...quantities,
                      [item.id]: Number(event.target.value),
                    })
                  }
                />
              </label>
            </Card>
          ))}
        </fieldset>
        <fieldset disabled={busy}>
          <legend>Cómo quieres pagar</legend>
          {(['qr', 'push', 'link'] as const).map((value) => (
            <label className="donation__method" key={value}>
              <input
                type="radio"
                name="payment-method"
                value={value}
                checked={method === value}
                onChange={() => setMethod(value)}
              />
              {value === 'qr'
                ? 'QR · escanéalo desde otro dispositivo'
                : value === 'push'
                  ? 'Aviso CoDi · a tu celular'
                  : 'Link · abre el pago en este dispositivo'}
            </label>
          ))}
          {method === 'push' && (
            <label>
              Celular (10 dígitos)
              <input
                className="donation__phone"
                type="tel"
                inputMode="numeric"
                autoComplete="off"
                pattern="[0-9]{10}"
                maxLength={10}
                required
                value={phone}
                onChange={(event) =>
                  setPhone(event.target.value.replace(/\D/g, ''))
                }
              />
              <small>Solo se usa para enviar este cobro; no se guarda.</small>
            </label>
          )}
        </fieldset>
        {request.state !== 'publicada' && <p>Esta solicitud ya está cerrada.</p>}
        {message && <p role="alert">{message}</p>}
        <Button
          type="submit"
          size="lg"
          block
          disabled={
            busy ||
            !valid ||
            request.state !== 'publicada' ||
            (method === 'push' && !/^\d{10}$/.test(phone))
          }
        >
          {busy ? 'Creando cobro…' : `Pagar ${formatMXN(total / 100)}`}
        </Button>
        <LegalLinks className="detail-cta__note" lead="Al pagar, aceptas el uso de tus datos como dice el" />
        <p className="detail-cta__note">
          Crear el cobro no significa que esté pagado. La disponibilidad se
          confirma al crear el cobro.
        </p>
      </form>
    </section>
  )
}
