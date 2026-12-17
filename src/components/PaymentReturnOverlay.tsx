import { useCallback, useEffect, useState } from 'react'
import { API } from '../lib/api'
import type { SanityCheckoutFormConfig } from '../sanity'
import { IssuedPassesView } from './IssuedPassesView'
import { resolveDownloadUrl, triggerPdfDownload } from '../lib/passes'
import type { IssuedPass } from '../lib/passes'

type Props = {
  formConfig?: SanityCheckoutFormConfig
}

type OrderStatusPayload = {
  status?: string
  ticketNumber?: string | null
  downloadUrl?: string | null
  bundleDownloadUrl?: string | null
  tickets?: Array<{ ticketNumber: string; downloadUrl: string }>
}

const PAYMENT_QUERY_KEYS = ['payment', 'orderId', 'cashfree_order_id', 'email', 'ticketNumber', 'downloadUrl']

export function PaymentReturnOverlay({ formConfig }: Props) {
  const cfg = formConfig || {}

  const [initialParams] = useState(() => {
    const p = new URLSearchParams(window.location.search)
    return {
      payment: p.get('payment') || '',
      orderId: p.get('orderId') || '',
      cashfreeOrderId: p.get('cashfree_order_id') || '',
      email: p.get('email') || '',
      ticketNumber: p.get('ticketNumber') || '',
      downloadUrl: p.get('downloadUrl') || '',
    }
  })

  const hasReturnParams =
    initialParams.payment === 'success' ||
    initialParams.payment === 'processing' ||
    Boolean(initialParams.cashfreeOrderId)

  const [dismissed, setDismissed] = useState(!hasReturnParams)
  const [issuedPasses, setIssuedPasses] = useState<IssuedPass[]>(() => {
    if (initialParams.payment === 'success' && initialParams.ticketNumber && initialParams.downloadUrl) {
      return [
        {
          ticketNumber: initialParams.ticketNumber,
          downloadUrl: resolveDownloadUrl(initialParams.downloadUrl),
        },
      ]
    }
    return []
  })
  const [bundlePdfUrl, setBundlePdfUrl] = useState(() =>
    initialParams.payment === 'success' && initialParams.downloadUrl
      ? resolveDownloadUrl(initialParams.downloadUrl)
      : '',
  )
  const [statusMessage, setStatusMessage] = useState(() =>
    initialParams.payment === 'processing' || initialParams.cashfreeOrderId
      ? 'Confirming your payment…'
      : '',
  )
  const [isError, setIsError] = useState(false)

  const applyOrderResult = useCallback(
    (payload: OrderStatusPayload | null): boolean => {
      if (!payload) return false
      const list: IssuedPass[] = payload.tickets?.length
        ? payload.tickets.map(t => ({
            ticketNumber: t.ticketNumber,
            downloadUrl: resolveDownloadUrl(t.downloadUrl),
          }))
        : payload.ticketNumber && payload.downloadUrl
          ? [
              {
                ticketNumber: payload.ticketNumber,
                downloadUrl: resolveDownloadUrl(payload.downloadUrl),
              },
            ]
          : []

      if (!list.length) return false
      const primary = resolveDownloadUrl(payload.bundleDownloadUrl || payload.downloadUrl) || list[0].downloadUrl
      setIssuedPasses(list)
      setBundlePdfUrl(primary)
      setIsError(false)
      setStatusMessage('')
      return true
    },
    [],
  )

  // Hydrate multi-pass orders if orderId was passed on success, or poll while processing / verifying Cashfree return
  useEffect(() => {
    if (dismissed || !hasReturnParams) return
    let cancelled = false
    let timerId = 0

    const activeOrderId = initialParams.orderId || initialParams.cashfreeOrderId

    if (initialParams.payment === 'success') {
      if (activeOrderId) {
        fetch(`${API}/orders/status?orderId=${encodeURIComponent(activeOrderId)}`, { cache: 'no-store' })
          .then(r => (r.ok ? r.json() : null))
          .then(data => {
            if (!cancelled) applyOrderResult(data)
          })
          .catch(() => undefined)
      }
      return () => {
        cancelled = true
      }
    }

    if (!activeOrderId) return

    let attempts = 0
    const poll = async () => {
      if (cancelled) return
      attempts += 1
      try {
        if (initialParams.cashfreeOrderId && attempts === 1) {
          const verifyRes = await fetch(`${API}/orders/verify`, {
            method: 'POST',
            headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ cashfree_order_id: initialParams.cashfreeOrderId }),
          })
          if (verifyRes.ok && applyOrderResult(await verifyRes.json())) return
        }

        const res = await fetch(`${API}/orders/status?orderId=${encodeURIComponent(activeOrderId)}`, {
          cache: 'no-store',
        })
        const status = await res.json().catch(() => null)
        if (!cancelled && status?.status === 'paid' && applyOrderResult(status)) return
        if (!cancelled) {
          setStatusMessage(
            attempts < 30
              ? 'Payment received. Preparing your QR ticket…'
              : 'Payment is still being confirmed. Tap Check Pass Status below or check your email.',
          )
          if (attempts >= 30) setIsError(true)
        }
      } catch {
        if (!cancelled) setStatusMessage('Payment received. Preparing your QR ticket…')
      }
      if (!cancelled && attempts < 30) {
        timerId = window.setTimeout(poll, 1500)
      }
    }

    void poll()
    return () => {
      cancelled = true
      if (timerId) window.clearTimeout(timerId)
    }
  }, [
    dismissed,
    hasReturnParams,
    initialParams.cashfreeOrderId,
    initialParams.orderId,
    initialParams.payment,
    applyOrderResult,
  ])

  // Auto-download the pass PDF once per order confirmation
  useEffect(() => {
    if (dismissed || !issuedPasses.length) return
    const primaryUrl = bundlePdfUrl || issuedPasses[0].downloadUrl
    const primaryKey = issuedPasses[0].ticketNumber
    if (!primaryUrl || !primaryKey) return
    const marker = `inferno-auto-download:${primaryKey}`
    if (window.sessionStorage.getItem(marker)) return
    window.sessionStorage.setItem(marker, '1')
    const filename =
      issuedPasses.length > 1 ? `${primaryKey}-all-${issuedPasses.length}-passes.pdf` : `${primaryKey}.pdf`
    const timer = window.setTimeout(() => {
      triggerPdfDownload(primaryUrl, filename)
    }, 500)
    return () => window.clearTimeout(timer)
  }, [dismissed, issuedPasses, bundlePdfUrl])

  if (dismissed || !hasReturnParams) return null

  const closeOverlay = () => {
    try {
      const next = new URL(window.location.href)
      for (const k of PAYMENT_QUERY_KEYS) next.searchParams.delete(k)
      window.history.replaceState({}, '', `${next.pathname}${next.search}${next.hash}`)
    } catch {
      window.history.replaceState({}, '', window.location.pathname)
    }
    setDismissed(true)
  }

  const manualCheck = async () => {
    const activeOrderId = initialParams.orderId || initialParams.cashfreeOrderId
    if (!activeOrderId) return
    try {
      const res = await fetch(`${API}/orders/status?orderId=${encodeURIComponent(activeOrderId)}`, {
        cache: 'no-store',
      })
      const data = await res.json().catch(() => null)
      if (applyOrderResult(data)) return
      setStatusMessage('Payment is still confirming. Please try again in a few seconds.')
    } catch {
      setStatusMessage('Could not check status right now. Please try again.')
    }
  }

  const isConfirmed = issuedPasses.length > 0
  const successPrefix = cfg.passSuccessPrefix || 'Confirmed! Your QR PDF pass'
  const successMsg = `${successPrefix}${
    issuedPasses.length > 1 ? 'es are ready in one combined PDF below' : ' is ready below'
  }${initialParams.email ? ` and emailed to ${initialParams.email}.` : ' and emailed to you.'}`

  return (
    <div className="inf-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="checkout-title">
      <div className="inf-checkout">
        <button
          type="button"
          className="inf-checkout__close"
          onClick={closeOverlay}
          aria-label={cfg.closeLabel || 'Close checkout'}
        >
          ×
        </button>

        <p className="inf-eyebrow">{cfg.eyebrow || 'NEW YEAR INFERNO · OFFICIAL PASS'}</p>
        <h3 id="checkout-title">
          {isConfirmed ? (
            <>
              {cfg.confirmedTitle || 'Pass'} <em>{cfg.confirmedAccent || 'confirmed.'}</em>
            </>
          ) : (
            <>
              Preparing your <em>ticket.</em>
            </>
          )}
        </h3>

        {isConfirmed ? (
          <IssuedPassesView
            passes={issuedPasses}
            bundlePdfUrl={bundlePdfUrl}
            headline="Payment successful"
            subtitle={`${issuedPasses.length} × Ticket · ${
              initialParams.email ? `Sent to ${initialParams.email}` : 'QR PDF ready'
            }`}
            statusMessage={successMsg}
            cfg={cfg}
            onClose={closeOverlay}
          />
        ) : (
          <div className="inf-issued-wrap" role="status" aria-live="polite" style={{ textAlign: 'center', paddingTop: 12 }}>
            <div className="inf-payment-success__spinner" aria-hidden="true" />
            <p className={`inf-status-msg${isError ? ' is-error' : ''}`} style={{ marginTop: 0 }}>
              {statusMessage || 'Confirming your payment…'}
            </p>
            <p className="inf-secure-note" style={{ marginTop: 0 }}>
              You can stay on this page. Your QR PDF will appear automatically when it is ready.
            </p>
            {isError && (initialParams.orderId || initialParams.cashfreeOrderId) && (
              <button type="button" className="inf-btn-outline" style={{ width: '100%' }} onClick={() => void manualCheck()}>
                {cfg.checkStatusLabel || 'Check Pass Status'} ↻
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
