import { BookingPhone } from './BookingPhone'
import { useEmailSession } from '../lib/useEmailSession'
import { EmailVerification } from './EmailVerification'
import { Minus, Plus, ShieldCheck } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { recheckGateway } from '../lib/useGateway'
import type { CheckoutGateway } from '../lib/useGateway'
import { API, formatINR } from '../lib/api'
import type { TicketOption } from '../lib/api'
import type { SanityCheckoutFormConfig, SanityEvent } from '../sanity'
import { IssuedPassesView } from './IssuedPassesView'
import { resolveDownloadUrl, triggerPdfDownload } from '../lib/passes'
import type { IssuedPass } from '../lib/passes'

type Customer = {
  name: string
  mobile: string
  gender: string
  city: string
}

type Props = {
  checkout: CheckoutGateway
  option: TicketOption
  formConfig?: SanityCheckoutFormConfig
  event?: SanityEvent | null
  close: () => void
}

const DEFAULT_GENDERS = ['Female', 'Male', 'Non-binary', 'Prefer not to say']
const MONTHS = [
  { value: '01', label: 'Jan' },
  { value: '02', label: 'Feb' },
  { value: '03', label: 'Mar' },
  { value: '04', label: 'Apr' },
  { value: '05', label: 'May' },
  { value: '06', label: 'Jun' },
  { value: '07', label: 'Jul' },
  { value: '08', label: 'Aug' },
  { value: '09', label: 'Sep' },
  { value: '10', label: 'Oct' },
  { value: '11', label: 'Nov' },
  { value: '12', label: 'Dec' },
]

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  const dt = new Date(Date.UTC(year, month - 1, day))
  return dt.getUTCFullYear() === year && dt.getUTCMonth() === month - 1 && dt.getUTCDate() === day
}

let razorpayPromise: Promise<void> | null = null
function loadRazorpayScript(): Promise<void> {
  if (typeof window !== 'undefined' && window.Razorpay) return Promise.resolve()
  if (!razorpayPromise) {
    razorpayPromise = new Promise((resolve, reject) => {
      const s = document.createElement('script')
      s.src = 'https://checkout.razorpay.com/v1/checkout.js'
      s.async = true
      s.onload = () => resolve()
      s.onerror = () => {
        razorpayPromise = null
        reject(new Error('Failed to load Razorpay checkout'))
      }
      document.head.appendChild(s)
    })
  }
  return razorpayPromise
}

let cashfreePromise: Promise<void> | null = null
function loadCashfreeScript(): Promise<void> {
  if (typeof window !== 'undefined' && window.Cashfree) return Promise.resolve()
  if (!cashfreePromise) {
    cashfreePromise = new Promise((resolve, reject) => {
      const s = document.createElement('script')
      s.src = 'https://sdk.cashfree.com/js/v3/cashfree.js'
      s.async = true
      s.onload = () => resolve()
      s.onerror = () => { cashfreePromise = null; reject(new Error('Failed to load Cashfree checkout')) }
      document.head.appendChild(s)
    })
  }
  return cashfreePromise
}

function getEventCalendarDate(value?: string): { year: number; month: number; day: number } {
  const date = value ? new Date(value) : new Date('2026-12-31T19:00:00+05:30')
  const safeDate = Number.isNaN(date.getTime()) ? new Date('2026-12-31T19:00:00+05:30') : date
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata', year: 'numeric', month: 'numeric', day: 'numeric',
  }).formatToParts(safeDate)
  return {
    year: Number(parts.find(part => part.type === 'year')?.value),
    month: Number(parts.find(part => part.type === 'month')?.value),
    day: Number(parts.find(part => part.type === 'day')?.value),
  }
}

function calcAgeAtEvent(year: number, month: number, day: number, eventDate: { year: number; month: number; day: number }): number {
  let age = eventDate.year - year
  if (eventDate.month < month || (eventDate.month === month && eventDate.day < day)) {
    age -= 1
  }
  return age
}

export function CheckoutModal({ option, checkout, formConfig, event: eventData, close }: Props) {
  const cfg = formConfig || {}
  const showCity = cfg.showCity !== false
  const requireCity = cfg.requireCity !== false
  const showDob = cfg.showDob !== false
  const requireDob = cfg.requireDob !== false
  const showGender = cfg.showGender !== false
  const requireGender = cfg.requireGender !== false
  const minAge = typeof cfg.minAge === 'number' && cfg.minAge > 0 ? cfg.minAge : 18
  const eventDate = getEventCalendarDate(eventData?.date)
  const genderOptions = cfg.genderOptions?.length ? cfg.genderOptions : DEFAULT_GENDERS
  const customFields = cfg.customFields || []

  const [testComplete, setTestComplete] = useState(false)
  const [openedInTest] = useState(checkout.testMode)
  const [expired, setExpired] = useState(false)
  const [startedWith, setStartedWith] = useState<CheckoutGateway>()

  const modal = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const opener = document.activeElement
    modal.current?.querySelector('button')?.focus({ preventScroll: true })
    recheckGateway()
    return () => {
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true })
    }
  }, [])

  const [customer, setCustomer] = useState<Customer>({
    name: '',
    mobile: '',
    gender: '',
    city: '',
  })
  const [dobDay, setDobDay] = useState('')
  const [dobMonth, setDobMonth] = useState('')
  const [dobYear, setDobYear] = useState('')
  const [customValues, setCustomValues] = useState<Record<string, string>>({})
  const [quantity, setQuantity] = useState(1)
  const [status, setStatus] = useState<'idle' | 'busy' | 'success' | 'error'>('idle')
  // Keep an existing payment attached to the profile that created it.
  const active = (status === 'busy' || status === 'success') && startedWith ? startedWith : checkout
  const { gateway, testMode } = active
  // Never convert a form filled out for a simulation into a live charge.
  const modeChanged = Boolean(gateway && openedInTest !== testMode)
  const checkoutAllowed = active.checkoutAllowed && !modeChanged && !expired
  const session = useEmailSession()
  const needsEmail = !session.email || !!session.pending
  const [message, setMessage] = useState('')
  const [issuedPasses, setIssuedPasses] = useState<IssuedPass[]>([])
  const [bundlePdfUrl, setBundlePdfUrl] = useState('')
  const [lastOrderId, setLastOrderId] = useState('')
  const [currentUnitPrice] = useState(option.price)
  const [serverProcessingFee, setServerProcessingFee] = useState<number | null>(null)

  const maxLimit = typeof cfg.maxQuantity === 'number' && cfg.maxQuantity > 0 ? cfg.maxQuantity : 5
  const maxQty =
    typeof option.inventory === 'number' && typeof option.sold === 'number'
      ? Math.max(1, Math.min(maxLimit, option.inventory - option.sold))
      : maxLimit
  const table = option.tierCode === 'vvip'
  const totalAmount = currentUnitPrice * quantity
  const configuredProcessingFee = gateway
    ? gateway.processingFeeEnabled ? Math.round(totalAmount * gateway.processingFeeRate / 100) : 0
    : 0
  const processingFeeAmount = serverProcessingFee ?? configuredProcessingFee
  const payableAmount = totalAmount + processingFeeAmount

  const maxBirthYear = eventDate.year - Math.min(minAge, 18)
  const years = Array.from({ length: maxBirthYear - 1940 + 1 }, (_, i) => String(maxBirthYear - i))
  const days = Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0'))

  const update =
    (key: keyof Customer) => (event: React.ChangeEvent<HTMLInputElement>) =>
      setCustomer({ ...customer, [key]: event.target.value })

  const applyIssuedResult = (payload: {
    status?: string
    ticketNumber?: string | null
    downloadUrl?: string | null
    bundleDownloadUrl?: string | null
    tickets?: Array<{ ticketNumber: string; downloadUrl: string }>
  }) => {
    if (payload.status === 'payment_review') {
      setStatus('error')
      setMessage('Payment received. Please contact booking help to confirm availability before paying again.')
      return true
    }
    if (payload.status === 'test_paid') {
      setStatus('success')
      setTestComplete(true)
      setMessage('Test payment confirmed. No pass or ticket email was issued.')
      return true
    }
    const list: IssuedPass[] = payload.tickets?.length
      ? payload.tickets.map(t => ({
          ticketNumber: t.ticketNumber,
          downloadUrl: resolveDownloadUrl(t.downloadUrl),
        }))
      : payload.downloadUrl
        ? [
            {
              ticketNumber: payload.ticketNumber || 'INF-2026-PASS',
              downloadUrl: resolveDownloadUrl(payload.downloadUrl),
            },
          ]
        : []

    if (!list.length) return false
    const primaryUrl = resolveDownloadUrl(payload.bundleDownloadUrl || payload.downloadUrl) || list[0].downloadUrl
    const primaryFilename =
      list.length > 1 ? `${list[0].ticketNumber}-all-${list.length}-passes.pdf` : `${list[0].ticketNumber}.pdf`
    setIssuedPasses(list)
    setBundlePdfUrl(primaryUrl)
    setStatus('success')
    const successLead = cfg.passSuccessPrefix || 'Confirmed! Your QR PDF pass'
    setMessage(
      `${successLead}${list.length > 1 ? 'es are ready in one combined PDF below' : ' is ready below'}.`,
    )
    triggerPdfDownload(primaryUrl, primaryFilename)
    return true
  }

  const checkOrderStatus = async (orderId: string) => {
    const poll = await fetch(`${API}/orders/status?orderId=${encodeURIComponent(orderId)}`, { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .catch(() => null)
    return ['paid', 'test_paid', 'payment_review'].includes(poll?.status) && applyIssuedResult(poll)
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (!checkoutAllowed || needsEmail || testComplete || status === 'busy') return

    const cleanPhone = customer.mobile.replace(/\D/g, '')
    if (!/^[6-9]\d{9}$/.test(cleanPhone)) {
      setStatus('error')
      setMessage(cfg.phoneError || 'Please enter a valid 10-digit mobile number.')
      return
    }

    let dateOfBirth = ''
    if (showDob && (requireDob || dobDay || dobMonth || dobYear)) {
      if (!dobDay || !dobMonth || !dobYear) {
        setStatus('error')
        setMessage(cfg.dobCompleteError || 'Please select your complete Day, Month, and Year of birth.')
        return
      }
      const y = Number(dobYear)
      const m = Number(dobMonth)
      const d = Number(dobDay)
      if (!isValidCalendarDate(y, m, d)) {
        setStatus('error')
        setMessage(cfg.dobInvalidError || 'Please select a valid calendar date of birth.')
        return
      }
      if (calcAgeAtEvent(y, m, d, eventDate) < minAge) {
        setStatus('error')
        setMessage((cfg.ageError || 'Entry is restricted to guests aged {age}+ on event night.').replace('{age}', String(minAge)))
        return
      }
      dateOfBirth = `${dobYear}-${dobMonth}-${dobDay}`
    }

    if (showGender && requireGender && !customer.gender) {
      setStatus('error')
      setMessage(cfg.genderError || 'Please select your gender.')
      return
    }

    for (const f of customFields) {
      if (f.required && !String(customValues[f.key] || '').trim()) {
        setStatus('error')
        setMessage((cfg.customFieldError || 'Please fill in {field}.').replace('{field}', f.label))
        return
      }
    }

    const testToken = testMode ? sessionStorage.getItem('inferno-admin-token') : null
    setStartedWith(checkout)
    setStatus('busy')
    setMessage(cfg.checkoutStartingLabel || 'Creating secure checkout…')

    try {
      const response = await fetch(`${API}/orders`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...(testToken ? { authorization: `Bearer ${testToken}` } : {}) },
          body: JSON.stringify({
            paymentRevision: gateway?.revision,
            paymentProfile: gateway?.profile,
            ...customer,
            email: session.email,
            mobile: cleanPhone,
            dateOfBirth: dateOfBirth || null,
            customFields: customValues,
            quantity,
            ticketTypeId: option.id || option.tierCode || 'general',
            ticketTypeName: option.name,
            expectedPrice: Math.round(option.price * 100),
          }),
        })
      const data = await response.json().catch(() => null)
      const orderUnavailable = 'Could not start checkout. Please try again in a moment.'
      if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error(orderUnavailable)
      if (Number.isFinite(Number(data.processingFee))) setServerProcessingFee(Number(data.processingFee) / 100)
      if (data.code === 'EMAIL_REQUIRED') {
        void session.refresh()
        throw new Error('Please verify your email address again to continue.')
      }
      if (testMode && response.status === 403) {
        sessionStorage.removeItem('inferno-admin-token')
        sessionStorage.removeItem('inferno-admin-name')
        setExpired(true)
        throw new Error('Your test session expired. Sign in again to continue.')
      }
      if (response.status === 409 && data.code === 'GATEWAY_CHANGED') {
        recheckGateway()
        throw new Error('Checkout changed. Review the updated payment option and submit again.')
      }
      if (!response.ok) throw new Error(data.error || 'Could not create order')
      // A proxy may return an HTML page with HTTP 200. Only open the requested gateway for a valid order.
      if (typeof data.orderId !== 'string' || !data.orderId.trim() ||
          data.provider !== gateway?.profile.split(':')[0] ||
          (data.provider !== 'cashfree' && data.provider !== 'razorpay')) {
        throw new Error(orderUnavailable)
      }
      if (data.provider === 'cashfree') {
        if (typeof data.paymentSessionId !== 'string' || !data.paymentSessionId.trim() ||
            data.cashfreeEnv !== (testMode ? 'sandbox' : 'production')) throw new Error(orderUnavailable)
        await loadCashfreeScript()
        if (!window.Cashfree) throw new Error('Cashfree checkout is unavailable')
        setLastOrderId(data.orderId)
        setMessage(cfg.paymentVerifyingLabel || 'Complete payment securely…')
        const outcome: unknown = await window.Cashfree({ mode: data.cashfreeEnv === 'production' ? 'production' : 'sandbox' }).checkout({ paymentSessionId: data.paymentSessionId, redirectTarget: '_modal' })
        if (outcome && typeof outcome === 'object' && 'error' in outcome) {
          await fetch(`${API}/orders/cancel`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({orderId:data.orderId}) }).catch(() => undefined)
          window.dispatchEvent(new Event('inferno-inventory'))
          setStatus('error')
          setMessage('Checkout closed. Check your payment status before trying again.')
          return
        }
        setMessage('Confirming your payment…')
        const verified = await fetch(`${API}/orders/verify`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ cashfree_order_id: data.orderId }),
        }).then(r => r.ok ? r.json() : null).catch(() => null)
        if (verified && applyIssuedResult(verified)) return
        // A webhook may have confirmed this order even if the verification response was lost.
        if (await checkOrderStatus(data.orderId)) return
        setStatus('error')
        setMessage('We couldn’t confirm payment yet. Tap Check Pass Status before paying again.')
        return
      }
      if (data.provider === 'razorpay' && data.checkoutToken) {
        window.sessionStorage.setItem('inferno-return-order',data.orderId)
        window.location.replace(`https://www.strengtharena.in/checkout?orderId=${encodeURIComponent(data.orderId)}&token=${encodeURIComponent(data.checkoutToken)}`)
        return
      }
      if (!data.keyId || !Number.isSafeInteger(data.amount) || data.amount <= 0 || !data.currency) {
        throw new Error(orderUnavailable)
      }
      await loadRazorpayScript()
      if (!window.Razorpay) throw new Error('Razorpay checkout script is unavailable')
      setLastOrderId(data.orderId)

      const rpOptions: Record<string, unknown> = {
        key: data.keyId,
        amount: data.amount,
        currency: data.currency,
        order_id: data.orderId,
        name: eventData?.siteSettings?.brandName || eventData?.title || 'NEW YEAR INFERNO',
        description: `${quantity}× ${option.name}`,
        theme: { color: '#d4a55b' },
        prefill: {
          name: customer.name,
          email: session.email || '',
          contact: cleanPhone,
        },
        modal: {
          ondismiss: () => {
            setStatus(prev => (prev === 'busy' ? 'idle' : prev))
            setMessage(prev => prev === (cfg.checkoutStartingLabel || 'Creating secure checkout…')
              ? cfg.checkoutDismissedLabel || 'Checkout dismissed. You can retry anytime.'
              : prev)
          },
        },
        handler: async (rpResponse: {
          razorpay_order_id?: string
          razorpay_payment_id?: string
          razorpay_signature?: string
        }) => {
          setStatus('busy')
          setMessage(cfg.paymentVerifyingLabel || 'Verifying payment & generating your QR PDF pass…')

          try {
            const verifyRes = await fetch(`${API}/orders/verify`, {
              method: 'POST',
              headers: { 'content-type': 'application/json' },
              body: JSON.stringify({
                razorpay_order_id: rpResponse.razorpay_order_id || data.orderId,
                razorpay_payment_id: rpResponse.razorpay_payment_id,
                razorpay_signature: rpResponse.razorpay_signature,
              }),
            })
            if (verifyRes.ok) {
              const verified = await verifyRes.json()
              if (applyIssuedResult(verified)) return
            }
          } catch {
            // Fall through to status polling
          }

          for (let attempt = 0; attempt < 15; attempt++) {
            await new Promise(resolve => setTimeout(resolve, 2000))
            if (await checkOrderStatus(data.orderId)) return
          }
          setStatus('error')
          setMessage(cfg.paymentPendingLabel || 'Payment received! Your PDF is still finalizing—tap Check Pass Status below or check your email.')
        },
      }

      new window.Razorpay(rpOptions).open()
    } catch (error) {
      setStatus('error')
      setMessage(error instanceof Error && !(error instanceof SyntaxError)
        ? error.message : cfg.checkoutUnavailableLabel || 'Checkout unavailable. Please try again.')
    }
  }

  return (
    <div className="inf-modal-backdrop" ref={modal} data-lenis-prevent=""
      role="dialog" aria-modal="true" aria-labelledby="checkout-title"
      onKeyDown={event => {
        if (event.key === 'Escape' && status !== 'busy') {
          event.preventDefault()
          close()
        }
        if (event.key !== 'Tab') return
        const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
          'button:enabled, iframe, a[href], input:enabled, select:enabled, textarea:enabled, [tabindex="0"]',
        )).filter(el => el.getClientRects().length > 0 && el.tabIndex >= 0)
        const first = controls[0]
        const last = controls[controls.length - 1]
        if (event.shiftKey && event.target === first) {
          event.preventDefault()
          last.focus()
        } else if (!event.shiftKey && event.target === last) {
          event.preventDefault()
          first.focus()
        }
      }}>
      <form className="inf-checkout" onSubmit={submit}>
        <div className="booking-bar">
          <span>{issuedPasses.length ? 'New Year Inferno' : option.name + ' × ' + quantity}</span>
          {!issuedPasses.length && <div className="inf-price-breakdown" aria-live="polite"><small>Ticket {formatINR(totalAmount)}</small>{processingFeeAmount > 0 && <small>Processing fee {formatINR(processingFeeAmount)}</small>}<strong>{formatINR(payableAmount)}</strong></div>}
        <button type="button" className="inf-checkout__close" onClick={close} aria-label={cfg.closeLabel || 'Close checkout'}>
          ×
        </button>

        </div>
        <p className="inf-eyebrow">{cfg.eyebrow || 'NEW YEAR INFERNO · OFFICIAL PASS'}</p>
        <p role="status" className="inf-gateway-notice">
          {modeChanged ? 'Checkout switched between Test and Live. Close this form and select your ticket again.' : active.notice}
        </p>
        <h3 id="checkout-title">
          {issuedPasses.length ? (
            <>
              {cfg.confirmedTitle || 'Pass'} <em>{cfg.confirmedAccent || 'confirmed.'}</em>
            </>
          ) : (
            <>
              {cfg.title || 'Guest'} <em>{cfg.titleAccent || 'details.'}</em>
            </>
          )}
        </h3>

        {!issuedPasses.length ? (
          <>
            <div className="inf-pass-summary">
              <div>
                <strong>{option.name}</strong>
                {!table && option.badge && !option.name.toLowerCase().includes(option.badge.toLowerCase()) && <small>{option.badge}</small>}
                {table ? <small aria-live="polite">{quantity} {quantity===1?'table':'tables'} · {quantity*6} guests · {quantity*6} separate QR passes</small>
                  : option.note && <small>{option.note}</small>}
              </div>
              <div className="inf-qty-box">
                <button
                  type="button"
                  aria-label="Decrease quantity"
                  disabled={quantity <= 1 || status === 'busy'}
                  onClick={() => setQuantity(q => Math.max(1, q - 1))}
                >
                  <Minus size={14} />
                </button>
                <span>{quantity}</span>
                <button
                  type="button"
                  aria-label="Increase quantity"
                  disabled={quantity >= maxQty || status === 'busy'}
                  onClick={() => setQuantity(q => Math.min(maxQty, q + 1))}
                >
                  <Plus size={14} />
                </button>
              </div>
            </div>

            <div className="inf-field-grid">
              <div className="inf-field">
                <label className="inf-label" htmlFor="inf-name">
                  {cfg.nameLabel || 'Full name'}
                </label>
                <input
                  id="inf-name"
                  className="inf-input"
                  required
                  autoComplete="name"
                  placeholder={cfg.namePlaceholder || 'As on your government photo ID'}
                  value={customer.name}
                  onChange={update('name')}
                />
              </div>

              <EmailVerification
                booking
                label={cfg.emailLabel}
                hint={cfg.emailHint}
                placeholder={cfg.emailPlaceholder}
                session={session}
                disabled={modeChanged || status === 'busy'}
              />

              <div className={showCity ? 'inf-field-row phone-city-row' : 'inf-field'}>
                <BookingPhone
                  label={cfg.mobileLabel}
                  prefix={cfg.mobilePrefix}
                  placeholder={cfg.mobilePlaceholder}
                  disabled={modeChanged || status === 'busy'}
                  value={customer.mobile}
                  onChange={mobile => setCustomer(previous => ({ ...previous, mobile }))}
                />

                {showCity && (
                  <div className="inf-field">
                    <label className="inf-label" htmlFor="inf-city">
                      {cfg.cityLabel || 'City'}
                    </label>
                    <input
                      id="inf-city"
                      className="inf-input"
                      required={requireCity}
                      autoComplete="address-level2"
                      placeholder={cfg.cityPlaceholder || 'Davangere'}
                      value={customer.city}
                      onChange={update('city')}
                    />
                  </div>
                )}
              </div>

              {showDob && (
                <div className="inf-field">
                  <span className="inf-label">
                    {cfg.dobLabel || 'Date of birth'} <small>{cfg.dobHint || `(${minAge}+ entry check)`}</small>
                  </span>
                  <div className="inf-dob-row" role="group" aria-label={cfg.dobLabel || 'Date of birth'}>
                    <select
                      aria-label="Birth day"
                      className="inf-select inf-select-clean"
                      required={requireDob}
                      value={dobDay}
                      onChange={e => setDobDay(e.target.value)}
                    >
                      <option value="">{cfg.dayPlaceholder || 'Day'}</option>
                      {days.map(d => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Birth month"
                      className="inf-select inf-select-clean"
                      required={requireDob}
                      value={dobMonth}
                      onChange={e => setDobMonth(e.target.value)}
                    >
                      <option value="">{cfg.monthPlaceholder || 'Month'}</option>
                      {MONTHS.map(m => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>

                    <select
                      aria-label="Birth year"
                      className="inf-select inf-select-clean"
                      required={requireDob}
                      value={dobYear}
                      onChange={e => setDobYear(e.target.value)}
                    >
                      <option value="">{cfg.yearPlaceholder || 'Year'}</option>
                      {years.map(y => (
                        <option key={y} value={y}>
                          {y}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              )}

              {showGender && (
                <div className="inf-field">
                  <span className="inf-label">{cfg.genderLabel || 'Gender'}</span>
                  <div className="inf-pill-group" role="radiogroup" aria-label={cfg.genderLabel || 'Gender'}>
                    {genderOptions.map(g => (
                      <button
                        key={g}
                        type="button"
                        role="radio"
                        aria-checked={customer.gender === g}
                        className={`inf-choice-pill${customer.gender === g ? ' is-selected' : ''}`}
                        onClick={() => setCustomer({ ...customer, gender: g })}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {customFields.map(field => (
                <div className="inf-field" key={field.key}>
                  <label className="inf-label" htmlFor={`inf-custom-${field.key}`}>
                    {field.label}
                    {!field.required && <small> {cfg.optionalLabel || '(optional)'}</small>}
                  </label>
                  {field.type === 'select' && field.options?.length ? (
                    <div className="inf-pill-group">
                      {field.options.map(opt => (
                        <button
                          key={opt}
                          type="button"
                          className={`inf-choice-pill${customValues[field.key] === opt ? ' is-selected' : ''}`}
                          onClick={() => setCustomValues({ ...customValues, [field.key]: opt })}
                        >
                          {opt}
                        </button>
                      ))}
                    </div>
                  ) : (
                    <input
                      id={`inf-custom-${field.key}`}
                      className="inf-input"
                      type={field.type === 'tel' ? 'tel' : 'text'}
                      required={Boolean(field.required)}
                      placeholder={field.placeholder || ''}
                      value={customValues[field.key] || ''}
                      onChange={e => setCustomValues({ ...customValues, [field.key]: e.target.value })}
                    />
                  )}
                </div>
              ))}

              <p className="checkout-rules">{eventData?.ageRestriction || '18+'} · Bring a government photo ID. Tickets are generally non-refundable. <a href="/refund.html" target="_blank" rel="noopener">Refund policy ↗</a></p>
              {gateway?.profile.startsWith('razorpay:') && <p className="checkout-rules">You’ll continue to Strength Arena for Razorpay checkout and return to Inferno. We hold your passes for 15 minutes.</p>}
              <button className="inf-btn-gold" type="submit" disabled={!checkoutAllowed || needsEmail || testComplete || status === 'busy'}>
                {status === 'busy'
                  ? cfg.processingLabel || 'Processing…'
                  : testComplete ? 'Test complete' : !checkoutAllowed ? 'Checkout unavailable'
                  : needsEmail ? `Verify email to pay ${formatINR(payableAmount)}`
                  : testMode ? 'Run test payment'
                  : `${cfg.submitButtonLabel || 'Pay'} ${formatINR(payableAmount)} (${quantity} ${
                      table ? (quantity===1?'table':'tables') : quantity === 1 ? cfg.passLabel || 'Pass' : cfg.passesLabel || 'Passes'
                    }) ↗`}
              </button>

              <p className="inf-secure-note">
                <ShieldCheck size={14} /> {testMode ? 'Test payments do not count toward live sales.' : cfg.secureNote || 'Instant QR PDF download + email confirmation after payment'}
              </p>
            </div>
          </>
        ) : (
          <IssuedPassesView
            passes={issuedPasses}
            bundlePdfUrl={bundlePdfUrl}
            headline={customer.name}
            subtitle={`${issuedPasses.length} × ${option.name} · ${session.email}`}
            cfg={cfg}
            onClose={close}
          />
        )}

        {issuedPasses.length > 0 && <a className="phone-link phone-wallet" href="/my-tickets">Open My Tickets ↗</a>}
        {message && (
          <p className={`inf-status-msg${status === 'error' ? ' is-error' : status === 'success' ? ' is-success' : ''}`}>
            {message}
          </p>
        )}

        {status === 'error' && lastOrderId && !issuedPasses.length && (
          <button
            type="button"
            className="inf-btn-outline"
            style={{ width: '100%', marginTop: 10 }}
            onClick={() => void checkOrderStatus(lastOrderId)}
          >
            {cfg.checkStatusLabel || 'Check Pass Status'} ↻
          </button>
        )}
      </form>
    </div>
  )
}
