import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { API } from '../lib/api'

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }> }

type Props = {
  role: 'admin' | 'staff'
  children: (ctx: { token: string; userName: string; logout: () => void; canViewGuests: boolean }) => ReactNode
}

export function PortalAuth({ role, children }: Props) {
  const [installPrompt, setInstallPrompt] = useState<InstallPrompt | null>(null)
  const [installed, setInstalled] = useState(() => window.matchMedia('(display-mode: standalone)').matches)
  const signInForTest = role === 'admin' && new URLSearchParams(location.search).get('checkout') === 'test'
  const [installHelp, setInstallHelp] = useState(false)

  useEffect(() => {
    const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]') || document.createElement('link')
    manifest.rel = 'manifest'
    manifest.href = role === 'admin' ? '/admin-manifest.json' : '/staff-manifest.json'
    document.head.appendChild(manifest)
    document.title = role === 'admin' ? 'Inferno Admin' : 'Inferno Staff'
    const onInstallAvailable = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as InstallPrompt)
    }
    const onInstalled = () => { setInstalled(true); setInstallPrompt(null) }
    window.addEventListener('beforeinstallprompt', onInstallAvailable)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      manifest.remove()
      window.removeEventListener('beforeinstallprompt', onInstallAvailable)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [role])

  const installApp = async () => {
    if (!installPrompt) {
      setInstallHelp(true)
      return
    }
    await installPrompt.prompt()
    await installPrompt.userChoice
    setInstallPrompt(null)
  }

  const storageKey = `inferno-${role}-token`
  const nameKey = `inferno-${role}-name`

  const [loginId, setLoginId] = useState('')
  const [password, setPassword] = useState('')
  const [token, setToken] = useState(() => sessionStorage.getItem(storageKey) || '')
  const [userName, setUserName] = useState(() => sessionStorage.getItem(nameKey) || role.toUpperCase())
  const [canViewGuests, setCanViewGuests] = useState(() => sessionStorage.getItem(`${storageKey}-guest-access`) === '1')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const logout = () => {
    sessionStorage.removeItem(storageKey)
    sessionStorage.removeItem(nameKey)
    setToken('')
    setPassword('')
  }

  if (token) {
    return <>{children({ token, userName, logout, canViewGuests })}</>
  }

  const login = async (event: FormEvent) => {
    event.preventDefault()
    setError('')
    setLoading(true)
    try {
      const response = await fetch(`${API}${role === 'admin' ? '/admin/login' : '/staff/login'}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ loginId: loginId.trim(), password }),
      })
      const data = await response.json()
      if (!response.ok) {
        setError(data.error || 'Invalid credentials')
        return
      }
      const display = data.name || loginId.trim()
      sessionStorage.setItem(storageKey, data.token)
      sessionStorage.setItem(nameKey, display)
      sessionStorage.setItem(`${storageKey}-guest-access`, data.can_view_guests ? '1' : '0')
      setCanViewGuests(Boolean(data.can_view_guests))
      if (signInForTest) {
        window.location.replace('/tickets.html?paymentTest=1')
        return
      }
      setUserName(display)
      setToken(data.token)
    } catch {
      setError('Unable to reach the authentication service')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="inf-portal-page">
      <div className="inf-portal-wrap">
        <header className="inf-portal-topbar">
          <a className="inf-portal-brand" href="/">
            <img src="/misc/new-year-inferno-logo.webp" alt="New Year Inferno" />
          </a>
          <div className="inf-portal-actions">
            <a className="inf-btn-outline" href="/">
              Public site
            </a>
            <a className="inf-btn-outline" href={role === 'admin' ? '/staff' : '/admin'}>
              {role === 'admin' ? 'Staff desk' : 'Admin console'}
            </a>
          </div>
        </header>

        <div className="inf-auth-shell">
          <form className="inf-auth-card" onSubmit={login}>
            {!installed && (
              <button type="button" className="inf-btn-gold" onClick={installApp} style={{ width: '100%', marginBottom: 18 }}>
                Install Inferno {role === 'admin' ? 'Admin' : 'Staff'} App
              </button>
            )}
            {!installed && installHelp && (
              <p className="inf-status-msg" style={{ marginTop: -8, marginBottom: 18 }}>
                In Chrome, tap ⋮ (top right), then choose <strong>Install app</strong> or <strong>Add to Home screen</strong>.
              </p>
            )}
            <p className="inf-eyebrow">NEW YEAR INFERNO · {role.toUpperCase()} ACCESS</p>
            <div className="inf-portal-hero">
              <h1 style={{ fontSize: 'clamp(42px, 8vw, 56px)', marginBottom: 10 }}>
                Sign <em>in.</em>
              </h1>
            </div>
            <p className="inf-portal-sub" style={{ marginBottom: 20 }}>
              {role === 'admin'
                ? signInForTest ? 'Sign in to open the test checkout. No real payment will be taken.' : 'Manage ticket sales, guest passes, and gate staff.'
                : 'Scan QR passes and check guests in at the venue.'}
            </p>

            <div className="inf-field-grid">
              <input
                className="inf-input"
                required
                autoComplete="username"
                placeholder={role === 'admin' ? 'Admin login ID' : 'Staff login ID'}
                value={loginId}
                onChange={e => setLoginId(e.target.value)}
              />
              <input
                className="inf-input"
                required
                type="password"
                autoComplete="current-password"
                placeholder="Password"
                value={password}
                onChange={e => setPassword(e.target.value)}
              />
              <button className="inf-btn-gold" type="submit" disabled={loading}>
                {loading ? 'Signing in…' : `Open ${role} console ↗`}
              </button>
            </div>

            {error && <p className="inf-status-msg is-error">{error}</p>}
          </form>
        </div>
      </div>
    </div>
  )
}
