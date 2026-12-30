import { useEffect, useState } from 'react'
import { Check, RefreshCw, CreditCard } from 'lucide-react'
import { API } from '../lib/api'
import { announceGatewayChange, nameFor, recheckGateway, useGatewayWatch } from '../lib/useGateway'
import type { Profile } from '../lib/useGateway'
import '../styles/payment-panel.css'

type Settings = {
  profile: Profile
  revision: number
  processingFeeEnabled: boolean
  processingFeeRate: number
  options: { profile: Profile; ready: boolean; issue: string }[]
}

const modeFor = (id: Profile) => id.endsWith(':test') ? 'Test' : 'Live'

async function gatewayRequest(token: string, change?: { profile: Profile; revision: number; processingFeeEnabled: boolean; processingFeeRate: number }, signal?: AbortSignal) {
  const response = await fetch(`${API}/admin/payments`, {
    signal, cache: 'no-store', method: change ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: change ? JSON.stringify({ ...change, confirm: change.profile }) : undefined,
  })
  const data = await response.json().catch(() => null)
  if (response.status === 401) throw new Error('Sign in as an administrator to manage payments.')
  if (!response.ok || !Array.isArray(data?.options)) {
    throw new Error(data?.error || 'Payment settings unavailable. Check that the updated API is running.')
  }
  return data as Settings
}

export function PaymentPanel({ token }: { token: string }) {
  const [current, setCurrent] = useState<Settings>()
  const [selection, select] = useState<Profile>()
  const [waiting, setWaiting] = useState(true)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState('')
  const [feeEnabled, setFeeEnabled] = useState(true)
  const [feeRate, setFeeRate] = useState('2.36')

  const [attempt, setAttempt] = useState(0)
  const refresh = () => {
    setWaiting(true)
    setError('')
    setSaved('')
    select(undefined)
    setAttempt(n => n + 1)
  }
  useGatewayWatch(gateway => {
    if (gateway && current && !waiting && gateway.revision > current.revision) {
      // A change in another session invalidates any unconfirmed selection.
      refresh()
    }
  })

  useEffect(() => {
    const controller = new AbortController()
    gatewayRequest(token, undefined, controller.signal)
      .then(data => { if (!controller.signal.aborted) { setCurrent(data); setFeeEnabled(data.processingFeeEnabled); setFeeRate(String(data.processingFeeRate)) } })
      .catch(err => {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : 'Could not load payment settings.')
      })
      .finally(() => { if (!controller.signal.aborted) setWaiting(false) })
    return () => controller.abort()
  }, [token, attempt])

  const apply = async () => {
    if (waiting || !selection || !current) return
    setWaiting(true)
    setError('')
    try {
      const rate = Number(feeRate)
      if (!Number.isFinite(rate) || rate < 0 || rate > 20) throw new Error('Processing fee must be between 0% and 20%.')
      const next = await gatewayRequest(token, { profile: selection, revision: current.revision, processingFeeEnabled: feeEnabled, processingFeeRate: rate })
      setCurrent(next)
      setFeeEnabled(next.processingFeeEnabled)
      setFeeRate(String(next.processingFeeRate))
      announceGatewayChange(next.revision)
      setSaved(modeFor(next.profile) === 'Test'
        ? 'Test mode is on. Choose Open test checkout above or visit Tickets in this tab.'
        : `${nameFor(next.profile)} · Live is active for new orders.`)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not confirm the switch. Refresh to check the active profile.')
      recheckGateway()
    } finally {
      select(undefined)
      setWaiting(false)
    }
  }

  return (
    <section className="inf-panel pay-switch" aria-labelledby="pay-heading" aria-busy={waiting}>
      <div className="inf-panel-head">
        <h2 id="pay-heading"><CreditCard size={20} aria-hidden="true" /> Payment gateway</h2>
        <button type="button" className="pay-refresh" onClick={refresh} disabled={waiting} aria-label="Refresh payment settings">
          <RefreshCw size={17} />
        </button>
      </div>
      {error && <p role="alert">{error}</p>}
      {waiting && <p role="status">{selection ? 'Switching checkout…' : 'Checking payment settings…'}</p>}
      {current && !error && <>
        <div className="pay-fee-settings">
          <strong>Processing fee</strong>
          <label><input type="checkbox" checked={feeEnabled} onChange={event => { setFeeEnabled(event.target.checked); setSaved('') }} /> Enabled for Razorpay and Cashfree</label>
          <label>Rate <input type="number" min="0" max="20" step="0.01" value={feeRate} onChange={event => { setFeeRate(event.target.value); setSaved('') }} /> %</label>
          <button type="button" disabled={waiting} onClick={() => { select(current.profile); setSaved('') }}>Save processing fee</button>
        </div>
        <p className="pay-current">
          Active <strong>{nameFor(current.profile)} · {modeFor(current.profile)}</strong>
          {modeFor(current.profile) === 'Test'
            ? <a className="pay-open" href="/tickets.html?paymentTest=1">Open test checkout ↗</a>
            : <a href="/tickets.html">View live tickets ↗</a>}
        </p>
        <div className="pay-options">
          {current.options.map(option => {
            const active = option.profile === current.profile
            return (
              <button type="button" key={option.profile} className="pay-option" data-active={active}
                disabled={waiting || !option.ready || active} aria-pressed={selection === option.profile}
                onClick={() => { select(option.profile); setSaved('') }}>
                <span>{nameFor(option.profile)} <b>{modeFor(option.profile)}</b></span>
                <small>{active && <Check size={13} aria-hidden="true"/>}
                  {option.issue || (active ? 'Active' : 'Select')}
                </small>
              </button>
            )
          })}
        </div>
        {selection ? <div className="pay-confirm">
          <strong>Switch to {nameFor(selection)} · {modeFor(selection)}?</strong>
          <p>{modeFor(selection) === 'Live'
            ? 'Customers can make real payments for new bookings. Existing orders keep their original gateway.'
            : 'Public bookings will pause. Only a signed-in admin can run test payments. No passes or confirmation emails will be issued.'}</p>
          <button type="button" disabled={waiting} onClick={apply}>Confirm switch</button>
          <button type="button" disabled={waiting} onClick={() => select(undefined)}>Cancel</button>
        </div> : <p role="status">{saved || 'Open booking pages update automatically. Payments already in progress keep their original gateway.'}</p>}
      </>}
    </section>
  )
}
