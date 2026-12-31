import { useEffect, useEffectEvent, useState } from 'react'
import { API } from './api'

export type Profile = 'razorpay:test' | 'cashfree:test' | 'razorpay:live' | 'cashfree:live'
type Gateway = { profile: Profile; revision: number; ready: boolean; processingFeeEnabled: boolean; processingFeeRate: number }

export const nameFor = (id: Profile) => id.startsWith('cashfree') ? 'Cashfree' : 'Razorpay'
const signalName = 'inferno:payment-revision'
const pollMs = 5000

// Other tabs only get a wake-up signal. The server is the sole source of payment settings.
export function announceGatewayChange(revision: number) {
  try {
    localStorage.setItem(signalName, String(revision))
  } catch {
    // Storage may be disabled. The foreground poll still runs.
  }
}

export function recheckGateway() {
  window.dispatchEvent(new Event(signalName))
}

export function useGatewayWatch(onStatus: (status: Gateway | null) => void) {
  const report = useEffectEvent(onStatus)
  useEffect(() => {
    let latest = 0
    let pending: AbortController | undefined
    let failures = 0

    async function check(poll = false) {
      if (document.hidden || (poll && pending)) return
      pending?.abort()
      const request = new AbortController()
      pending = request
      const timeout = window.setTimeout(() => request.abort(), 8000)
      try {
        const response = await fetch(`${API}/payments/status${poll ? '?watch=1' : ''}`, {
          signal: request.signal, cache: 'no-store', credentials: 'omit',
        })
        if (!response.ok) throw new Error('Gateway status unavailable')
        const data = await response.json().catch(() => null)
        if (!data || typeof data !== 'object') throw new Error('Gateway returned an invalid response')
        if (!Number.isSafeInteger(data?.revision) || typeof data.ready !== 'boolean' ||
            typeof data.processingFeeEnabled !== 'boolean' || !Number.isFinite(Number(data.processingFeeRate)) ||
            !/^(razorpay|cashfree):(live|test)$/.test(data.profile)) throw new Error('Invalid gateway status')
        if (pending !== request || data.revision < latest) return
        latest = data.revision
        failures = 0
        report(data)
      } catch {
        if (pending !== request) return
        // Avoid flicker on one transient polling failure. Never allow an unverified first checkout.
        if (!latest || ++failures >= 2) report(null)
      } finally {
        window.clearTimeout(timeout)
        if (pending === request) pending = undefined
      }
    }

    const refresh = () => void check()
    const onStorage = (event: StorageEvent) => {
      if (event.key === signalName) refresh()
    }
    const onRestore = (event: PageTransitionEvent) => {
      if (event.persisted) refresh()
    }
    const timer = window.setInterval(() => void check(true), pollMs)
    window.addEventListener(signalName, refresh)
    window.addEventListener('storage', onStorage)
    window.addEventListener('pageshow', onRestore)
    window.addEventListener('online', refresh)
    document.addEventListener('visibilitychange', refresh)
    refresh()
    return () => {
      pending?.abort()
      pending = undefined
      window.clearInterval(timer)
      window.removeEventListener(signalName, refresh)
      window.removeEventListener('storage', onStorage)
      window.removeEventListener('pageshow', onRestore)
      window.removeEventListener('online', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])
}

export function useCheckoutGateway() {
  const [gateway, setGateway] = useState<Gateway | null>()
  useGatewayWatch(next => {
    setGateway(previous => previous?.revision === next?.revision && previous?.profile === next?.profile &&
      previous?.ready === next?.ready && previous?.processingFeeEnabled === next?.processingFeeEnabled &&
      previous?.processingFeeRate === next?.processingFeeRate && previous !== undefined ? previous : next)
  })

  const testRequested = new URLSearchParams(location.search).get('paymentTest') === '1'
  const testMode = !!gateway?.profile.endsWith(':test')
  // The link flag pins a test page to sandbox only. Admin access is session-based.
  const tester = testMode && Boolean(sessionStorage.getItem('inferno-admin-token'))
  const checkoutAllowed = Boolean(gateway?.ready && (testMode ? tester : !testRequested))
  const provider = gateway && nameFor(gateway.profile)
  const notice = gateway === undefined ? 'Checking checkout availability…'
    : !gateway?.ready ? 'Checkout temporarily unavailable. Reconnecting…'
    : testMode ? tester ? `${provider} · Test mode · No charge or ticket issued.` : 'Ticket sales are temporarily paused. Please check back soon.'
    : testRequested ? 'Live sales are active. Test checkout is disabled.'
    : `Secure checkout with ${provider}`
  const buttonLabel = gateway === undefined ? 'Checking availability…'
    : !gateway?.ready ? 'Checkout unavailable'
    : testMode ? 'Bookings paused' : 'Test checkout disabled'
  return { gateway, testMode, checkoutAllowed, notice, buttonLabel }
}

export type CheckoutGateway = ReturnType<typeof useCheckoutGateway>
