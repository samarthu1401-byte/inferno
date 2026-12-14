import { CheckCircle2, Download, ExternalLink, Minus, Plus, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { API, formatINR } from '../lib/api'
import type { TicketOption } from '../lib/api'
import type { SanityCheckoutFormConfig, SanityEvent } from '../sanity'

type Customer = {
  name: string
  email: string
  mobile: string
  gender: string
  city: string
}

type IssuedPass = {
  ticketNumber: string
  downloadUrl: string
}

type Props = {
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

function triggerPdfDownload(url: string, filename: string) {
  try {
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.rel = 'noopener'
    document.body.appendChild(a)
    a.click()
    a.remove()
  } catch {
    // User can still tap the Download PDF button directly
  }
}

export function CheckoutModal({ option, formConfig, event: eventData, close }: Props) {
  const cfg = formConfig || {}
  const showCity = cfg.showCity !== false
  const requireCity = cfg.requireCity !== false
  const showDob = cfg.showDob !== false
  const requireDob = cfg.requireDob !== false
  const showGender = cfg.showGender !== false
  const requireGender = cfg.requireGender !== false
  const minAge = typeof cfg.minAge === 'number' && cfg.minAge > 0 ? cfg.minAge : 25
  const eventDate = getEventCalendarDate(eventData?.date)
  const genderOptions = cfg.genderOptions?.length ? cfg.genderOptions : DEFAULT_GENDERS
  const customFields = cfg.customFields || []

  useEffect(() => {
    loadRazorpayScript().catch(() => undefined)
  }, [])

  const [customer, setCustomer] = useState<Customer>({
    name: '',
    email: '',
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
  const [message, setMessage] = useState('')
  const [issuedPasses, setIssuedPasses] = useState<IssuedPass[]>([])
  const [bundlePdfUrl, setBundlePdfUrl] = useState('')
  const [lastOrderId, setLastOrderId] = useState('')
  const [currentUnitPrice, setCurrentUnitPrice] = useState(option.price)

  const maxLimit = typeof cfg.maxQuantity === 'number' && cfg.maxQuantity > 0 ? cfg.maxQuantity : 5
  const maxQty =
    typeof option.inventory === 'number' && typeof option.sold === 'number'
      ? Math.max(1, Math.min(maxLimit, option.inventory - option.sold))
      : maxLimit
  const totalAmount = currentUnitPrice * quantity

  const maxBirthYear = eventDate.year - Math.min(minAge, 18)
  const years = Array.from({ length: maxBirthYear - 1940 + 1 }, (_, i) => String(maxBirthYear - i))
  const days = Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0'))

  const update =
    (key: keyof Customer) => (event: React.ChangeEvent<HTMLInputElement>) =>
      setCustomer({ ...customer, [key]: event.target.value })

  const applyIssuedResult = (payload: {
    ticketNumber?: string | null
    downloadUrl?: string | null
    bundleDownloadUrl?: string | null
    tickets?: Array<{ ticketNumber: string; downloadUrl: string }>
  }) => {
    const list: IssuedPass[] = payload.tickets?.length
      ? payload.tickets.map(t => ({
          ticketNumber: t.ticketNumber,
          downloadUrl: `${API}${t.downloadUrl}`,
        }))
      : payload.downloadUrl
        ? [
            {
              ticketNumber: payload.ticketNumber || 'INF-2026-PASS',
              downloadUrl: `${API}${payload.downloadUrl}`,
            },
          ]
        : []

    if (!list.length) return false
    const rawBundle = payload.bundleDownloadUrl || payload.downloadUrl
    const primaryUrl = rawBundle ? `${API}${rawBundle}` : list[0].downloadUrl
    const primaryFilename =
      list.length > 1 ? `${list[0].ticketNumber}-all-${list.length}-passes.pdf` : `${list[0].ticketNumber}.pdf`
    setIssuedPasses(list)
    setBundlePdfUrl(primaryUrl)
    setStatus('success')
    const successLead = cfg.passSuccessPrefix || 'Confirmed! Your QR PDF pass'
    setMessage(
      `${successLead}${list.length > 1 ? 'es are ready in one combined PDF below and' : ' is ready below and'} emailed to ${customer.email}.`,
    )
    triggerPdfDownload(primaryUrl, primaryFilename)
    return true
  }

  const checkOrderStatus = async (orderId: string) => {
    const poll = await fetch(`${API}/orders/status?orderId=${encodeURIComponent(orderId)}`)
      .then(r => r.json())
      .catch(() => null)
    if (poll && applyIssuedResult(poll)) return true
    return false
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault()

    const cleanPhone = customer.mobile.replace(/\D/g, '')
    if (cleanPhone.length < 10) {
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

    setStatus('busy')
    setMessage(cfg.checkoutStartingLabel || 'Creating secure Razorpay checkout…')

    try {
      const [response] = await Promise.all([
        fetch(`${API}/orders`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            ...customer,
            mobile: cleanPhone,
            dateOfBirth: dateOfBirth || null,
            customFields: customValues,
            quantity,
            ticketTypeId: option.id || option.tierCode || 'general',
            ticketTypeName: option.name,
          }),
        }),
        loadRazorpayScript(),
      ])
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Could not create order')
      if (!window.Razorpay) throw new Error('Razorpay checkout script is unavailable')
      if (Number.isFinite(Number(data.amount)) && quantity > 0) setCurrentUnitPrice(Number(data.amount) / 100 / quantity)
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
          email: customer.email,
          contact: cleanPhone,
        },
        modal: {
          ondismiss: () => {
            setStatus(prev => (prev === 'busy' ? 'idle' : prev))
            setMessage(prev => prev === (cfg.checkoutStartingLabel || 'Creating secure Razorpay checkout…')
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
      setMessage(error instanceof Error ? error.message : cfg.checkoutUnavailableLabel || 'Checkout unavailable')
    }
  }

  return (
    <div className="inf-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="checkout-title">
      <form className="inf-checkout" onSubmit={submit}>
        <button type="button" className="inf-checkout__close" onClick={close} aria-label={cfg.closeLabel || 'Close checkout'}>
          ×
        </button>

        <p className="inf-eyebrow">{cfg.eyebrow || 'NEW YEAR INFERNO · OFFICIAL PASS'}</p>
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
                {option.note && <small>{option.note}</small>}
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

              <div className="inf-field">
                <label className="inf-label" htmlFor="inf-email">
                  {cfg.emailLabel || 'Email address'} <small>{cfg.emailHint || '(QR PDF sent here)'}</small>
                </label>
                <input
                  id="inf-email"
                  className="inf-input"
                  required
                  type="email"
                  autoComplete="email"
                  placeholder={cfg.emailPlaceholder || 'you@example.com'}
                  value={customer.email}
                  onChange={update('email')}
                />
              </div>

              <div className={showCity ? 'inf-field-row' : 'inf-field'}>
                <div className="inf-field">
                  <label className="inf-label" htmlFor="inf-mobile">
                    {cfg.mobileLabel || 'Mobile number'}
                  </label>
                  <div className="inf-phone-wrap">
                    <span className="inf-phone-prefix">{cfg.mobilePrefix || '+91'}</span>
                    <input
                      id="inf-mobile"
                      className="inf-input"
                      required
                      type="tel"
                      inputMode="numeric"
                      autoComplete="tel-national"
                      placeholder={cfg.mobilePlaceholder || '98765 43210'}
                      value={customer.mobile}
                      onChange={update('mobile')}
                    />
                  </div>
                </div>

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
                      placeholder={cfg.cityPlaceholder || 'Bengaluru'}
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

              <button className="inf-btn-gold" type="submit" disabled={status === 'busy'}>
                {status === 'busy'
                  ? cfg.processingLabel || 'Processing…'
                  : `${cfg.submitButtonLabel || 'Pay'} ${formatINR(totalAmount)} (${quantity} ${
                      quantity === 1 ? cfg.passLabel || 'Pass' : cfg.passesLabel || 'Passes'
                    }) ↗`}
              </button>

              <p className="inf-secure-note">
                <ShieldCheck size={14} /> {cfg.secureNote || 'Instant QR PDF download + email confirmation after payment'}
              </p>
            </div>
          </>
        ) : (
          <div className="inf-issued-wrap">
            <div className="inf-issued-banner">
              <CheckCircle2 size={22} />
              <div>
                <strong>{customer.name}</strong>
                <small>
                  {issuedPasses.length} × {option.name} · Sent to {customer.email}
                </small>
              </div>
            </div>

            {issuedPasses.length > 1 && bundlePdfUrl && (
              <div className="inf-issued-card" style={{ borderColor: 'rgba(212, 165, 91, 0.55)', background: 'rgba(212, 165, 91, 0.1)' }}>
                <div>
                  <span className="inf-eyebrow">ALL {issuedPasses.length} PASSES · SINGLE PDF</span>
                  <strong>{issuedPasses.length} Pages ({issuedPasses[0].ticketNumber}…)</strong>
                </div>
                <div className="inf-issued-actions">
                  <a
                    className="inf-btn-gold"
                    style={{ marginTop: 0, width: 'auto', padding: '11px 16px' }}
                    href={bundlePdfUrl}
                    download={`${issuedPasses[0].ticketNumber}-all-${issuedPasses.length}-passes.pdf`}
                  >
                    <Download size={15} /> Download All ({issuedPasses.length})
                  </a>
                  <a
                    className="inf-btn-outline"
                    style={{ padding: '10px 12px' }}
                    href={`${bundlePdfUrl}&inline=1`}
                    target="_blank"
                    rel="noopener"
                    title="Open combined PDF in new tab"
                  >
                    <ExternalLink size={14} />
                  </a>
                </div>
              </div>
            )}

            <div className="inf-issued-list">
              {issuedPasses.map((pass, idx) => (
                <div className="inf-issued-card" key={pass.ticketNumber}>
                  <div>
                    <span className="inf-eyebrow">PASS {issuedPasses.length > 1 ? `${idx + 1} OF ${issuedPasses.length}` : 'NUMBER'}</span>
                    <strong>{pass.ticketNumber}</strong>
                  </div>
                  <div className="inf-issued-actions">
                    <a
                      className="inf-btn-gold"
                      style={{ marginTop: 0, width: 'auto', padding: '11px 16px' }}
                      href={pass.downloadUrl}
                      download={`${pass.ticketNumber}.pdf`}
                    >
                      <Download size={15} /> {cfg.downloadLabel || 'Download PDF'}
                    </a>
                    <a
                      className="inf-btn-outline"
                      style={{ padding: '10px 12px' }}
                      href={`${pass.downloadUrl}&inline=1`}
                      target="_blank"
                      rel="noopener"
                      title="Open PDF in new tab"
                    >
                      <ExternalLink size={14} />
                    </a>
                  </div>
                </div>
              ))}
            </div>

            <button type="button" className="inf-btn-outline" style={{ width: '100%' }} onClick={close}>
            {cfg.doneLabel || 'Done · Back to site'}
            </button>
          </div>
        )}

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
