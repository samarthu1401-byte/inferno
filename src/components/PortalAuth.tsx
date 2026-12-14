import { useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import { API } from '../lib/api'

type Props = {
  role: 'admin' | 'staff'
  children: (ctx: { token: string; userName: string; logout: () => void }) => ReactNode
}

export function PortalAuth({ role, children }: Props) {
  const storageKey = `inferno-${role}-token`
  const nameKey = `inferno-${role}-name`

  const [loginId, setLoginId] = useState('')
  const [password, setPassword] = useState('')
  const [token, setToken] = useState(() => sessionStorage.getItem(storageKey) || '')
  const [userName, setUserName] = useState(() => sessionStorage.getItem(nameKey) || role.toUpperCase())
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const logout = () => {
    sessionStorage.removeItem(storageKey)
    sessionStorage.removeItem(nameKey)
    setToken('')
    setPassword('')
  }

  if (token) {
    return <>{children({ token, userName, logout })}</>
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
            <p className="inf-eyebrow">NEW YEAR INFERNO · {role.toUpperCase()} ACCESS</p>
            <div className="inf-portal-hero">
              <h1 style={{ fontSize: 'clamp(42px, 8vw, 56px)', marginBottom: 10 }}>
                Sign <em>in.</em>
              </h1>
            </div>
            <p className="inf-portal-sub" style={{ marginBottom: 20 }}>
              {role === 'admin'
                ? 'Manage ticket sales, guest passes, and gate staff.'
                : 'Scan QR passes and check guests in at The Mirror Room.'}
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
