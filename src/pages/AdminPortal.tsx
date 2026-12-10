import { Download, RefreshCw, Search, ShieldCheck, UserPlus } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { PortalAuth } from '../components/PortalAuth'
import { API } from '../lib/api'

type OrderRow = {
  id: string
  razorpay_order_id?: string
  status: string
  customer_name: string
  email: string
  mobile: string
  city?: string
  amount_paise: number
  ticket_type?: string
  ticket_number?: string
  qr_token?: string
  checked_in?: boolean
  email_status?: string
  created_at?: string
}

type StaffRow = {
  id: string
  login_id: string
  display_name: string
  email: string
  active: boolean
  created_at?: string
}

type TicketTypeRow = {
  id: string
  name: string
  price_paise: number
  inventory: number
  sold: number
  active: boolean
}

type Overview = {
  summary: {
    totalOrders: number
    paidOrders: number
    pendingOrders: number
    totalRevenuePaise: number
    totalTickets: number
    checkedInCount: number
    activeStaffCount: number
  }
  ticketTypes: TicketTypeRow[]
  orders: OrderRow[]
  staff: StaffRow[]
}

function AdminConsole({ token, logout }: { token: string; userName: string; logout: () => void }) {
  const [overview, setOverview] = useState<Overview | null>(null)
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [orderFilter, setOrderFilter] = useState<'all' | 'paid' | 'created' | 'checked'>('all')

  // Create staff form
  const [loginId, setLoginId] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [password, setPassword] = useState('')
  const [staffMessage, setStaffMessage] = useState('')
  const [staffError, setStaffError] = useState(false)
  const [resetPassword, setResetPassword] = useState('')
  const [resetMessage, setResetMessage] = useState('')

  const loadOverview = useCallback(async () => {
    try {
      const res = await fetch(`${API}/admin/overview`, {
        headers: { authorization: `Bearer ${token}` },
      })
      if (res.status === 401) {
        logout()
        return
      }
      if (res.ok) {
        setOverview(await res.json())
        return
      }

      // Backward-compatible fallback if Neon Function is still running an older build
      const [staffRes, ticketsRes] = await Promise.all([
        fetch(`${API}/admin/staff`, { headers: { authorization: `Bearer ${token}` } }),
        fetch(`${API}/tickets`, { headers: { authorization: `Bearer ${token}` } }),
      ])
      const staff = staffRes.ok ? await staffRes.json() : []
      const tickets = ticketsRes.ok ? await ticketsRes.json() : []
      const revenue = tickets.reduce((acc: number, t: any) => acc + Number(t.amount_paise || 0), 0)
      setOverview({
        summary: {
          totalOrders: tickets.length,
          paidOrders: tickets.length,
          pendingOrders: 0,
          totalRevenuePaise: revenue,
          totalTickets: tickets.length,
          checkedInCount: tickets.filter((t: any) => t.checked_in).length,
          activeStaffCount: staff.filter((s: any) => s.active).length,
        },
        ticketTypes: [],
        orders: tickets.map((t: any) => ({
          id: t.ticket_number,
          status: 'paid',
          customer_name: t.customer_name,
          email: t.email,
          mobile: t.mobile,
          city: t.city,
          amount_paise: Number(t.amount_paise || 0),
          ticket_type: t.ticket_type,
          ticket_number: t.ticket_number,
          qr_token: t.qr_token,
          checked_in: t.checked_in,
        })),
        staff,
      })
    } finally {
      setLoading(false)
    }
  }, [token, logout])

  useEffect(() => {
    loadOverview()
  }, [loadOverview])

  const createStaff = async (e: FormEvent) => {
    e.preventDefault()
    setStaffMessage('')
    setStaffError(false)
    const response = await fetch(`${API}/admin/staff`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        loginId: loginId.trim(),
        displayName: displayName.trim() || loginId.trim(),
        password,
      }),
    })
    const data = await response.json()
    if (!response.ok) {
      setStaffError(true)
      setStaffMessage(data.error || 'Could not create staff account')
      return
    }
    setStaffMessage(`Staff account "${data.login_id}" created.`)
    setLoginId('')
    setDisplayName('')
    setPassword('')
    loadOverview()
  }

  const toggleStaff = async (staff: StaffRow) => {
    const res = await fetch(`${API}/admin/staff/toggle`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ id: staff.id, active: !staff.active }),
    })
    if (res.ok) loadOverview()
  }

  const resetAdminPassword = async (e: FormEvent) => {
    e.preventDefault()
    const res = await fetch(`${API}/admin/password/reset`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ password: resetPassword }) })
    const data = await res.json()
    setResetMessage(res.ok ? 'Admin password updated.' : data.error || 'Could not update password')
    if (res.ok) setResetPassword('')
  }

  const reverseCheckIn = async (ticketNumber?: string) => {
    if (!ticketNumber) return
    const res = await fetch(`${API}/admin/tickets/reverse`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ ticketNumber }) })
    if (res.ok) loadOverview()
  }

  const summary = overview?.summary
  const orders = (overview?.orders || []).filter(o => {
    if (orderFilter === 'paid' && o.status !== 'paid') return false
    if (orderFilter === 'created' && o.status !== 'created') return false
    if (orderFilter === 'checked' && !o.checked_in) return false
    if (!search.trim()) return true
    const q = search.toLowerCase()
    return (
      o.customer_name.toLowerCase().includes(q) ||
      (o.email || '').toLowerCase().includes(q) ||
      (o.mobile || '').toLowerCase().includes(q) ||
      (o.ticket_number || '').toLowerCase().includes(q)
    )
  })

  return (
    <div className="inf-portal-page">
      <div className="inf-portal-wrap">
        <header className="inf-portal-topbar">
          <a className="inf-portal-brand" href="/">
            <img src="/misc/new-year-inferno-logo.webp" alt="New Year Inferno" />
            <div>
              <p className="inf-eyebrow">ADMIN CONSOLE</p>
              <small style={{ color: '#baa98c' }}>NEW YEAR INFERNO · Event Control</small>
            </div>
          </a>
          <div className="inf-portal-actions">
            <a className="inf-btn-outline" href="/staff">
              Open staff desk
            </a>
            <button type="button" className="inf-btn-outline" onClick={loadOverview}>
              <RefreshCw size={14} /> Refresh
            </button>
            <button type="button" className="inf-btn-outline" onClick={logout}>
              Sign out
            </button>
          </div>
        </header>

        <div className="inf-portal-hero">
          <p className="inf-eyebrow">SURYA GROUPS · LIVE TELEMETRY</p>
          <h1>
            Event <em>control.</em>
          </h1>
          <p className="inf-portal-sub">Track Razorpay revenue, ticket inventory, QR passes, and gate staff.</p>
        </div>

        <div className="inf-kpi-grid">
          <div className="inf-kpi">
            <p className="inf-eyebrow">GROSS REVENUE</p>
            <strong>₹{Math.round((summary?.totalRevenuePaise || 0) / 100).toLocaleString('en-IN')}</strong>
            <small>{summary?.paidOrders || 0} paid orders</small>
          </div>
          <div className="inf-kpi">
            <p className="inf-eyebrow">PASSES ISSUED</p>
            <strong>{summary?.totalTickets || 0}</strong>
            <small>{summary?.pendingOrders || 0} unpaid checkouts</small>
          </div>
          <div className="inf-kpi">
            <p className="inf-eyebrow">GATE CHECK-INS</p>
            <strong>
              {summary?.checkedInCount || 0} / {summary?.totalTickets || 0}
            </strong>
            <small>Live door entries</small>
          </div>
          <div className="inf-kpi">
            <p className="inf-eyebrow">ACTIVE STAFF</p>
            <strong>{summary?.activeStaffCount || 0}</strong>
            <small>Gate scanners enabled</small>
          </div>
        </div>

        <div className="inf-admin-split">
          <section className="inf-panel" style={{ marginBottom: 0 }}>
            <div className="inf-panel-head">
              <h2>Ticket Tiers &amp; Inventory</h2>
            </div>
            {!overview?.ticketTypes?.length ? (
              <p style={{ color: '#baa98c', margin: 0 }}>
                Deploy the updated backend function to view per-tier live inventory bars.
              </p>
            ) : (
              <div style={{ display: 'grid', gap: 16 }}>
                {overview.ticketTypes.map(t => {
                  const pct = t.inventory > 0 ? Math.min(100, Math.round((t.sold / t.inventory) * 100)) : 0
                  return (
                    <div key={t.id}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12 }}>
                        <strong>
                          {t.name} · ₹{Math.round(t.price_paise / 100).toLocaleString('en-IN')}
                        </strong>
                        <small style={{ color: '#baa98c' }}>
                          {t.sold} / {t.inventory} sold ({pct}%)
                        </small>
                      </div>
                      <div className="inf-progress">
                        <i style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          <section className="inf-panel" style={{ marginBottom: 0 }}>
            <div className="inf-panel-head">
              <h2>Create Staff Account</h2>
              <UserPlus size={18} style={{ color: '#d4a55b' }} />
            </div>
            <form onSubmit={createStaff} className="inf-field-grid">
              <div className="inf-field-row">
                <input
                  className="inf-input"
                  required
                  placeholder="Staff login ID"
                  value={loginId}
                  onChange={e => setLoginId(e.target.value)}
                />
                <input
                  className="inf-input"
                  placeholder="Display name"
                  value={displayName}
                  onChange={e => setDisplayName(e.target.value)}
                />
              </div>
              <input
                className="inf-input"
                required
                type="password"
                placeholder="Password"
                value={password}
                onChange={e => setPassword(e.target.value)}
              />
              <button className="inf-btn-gold" type="submit" style={{ marginTop: 4 }}>
                Create staff account ↗
              </button>
            </form>
            {staffMessage && (
              <p className={`inf-status-msg ${staffError ? 'is-error' : 'is-success'}`}>{staffMessage}</p>
            )}
          </section>
        </div>

        <section className="inf-panel">
          <div className="inf-panel-head">
            <h2>Orders &amp; Issued Passes ({orders.length})</h2>
            <div className="inf-tabs">
              {(['all', 'paid', 'created', 'checked'] as const).map(tab => (
                <button
                  key={tab}
                  type="button"
                  className={`inf-tab${orderFilter === tab ? ' is-active' : ''}`}
                  onClick={() => setOrderFilter(tab)}
                >
                  {tab === 'all' ? 'All' : tab === 'paid' ? 'Paid' : tab === 'created' ? 'Pending' : 'Checked in'}
                </button>
              ))}
            </div>
          </div>

          <div style={{ position: 'relative', marginBottom: 14 }}>
            <Search
              size={16}
              style={{ position: 'absolute', left: 13, top: '50%', transform: 'translateY(-50%)', color: '#baa98c' }}
            />
            <input
              className="inf-input"
              style={{ paddingLeft: 38 }}
              placeholder="Search guest, email, mobile, or ticket number…"
              value={search}
              onChange={e => setSearch(e.target.value)}
            />
          </div>

          {loading ? (
            <p style={{ color: '#baa98c' }}>Loading orders…</p>
          ) : orders.length === 0 ? (
            <p style={{ color: '#baa98c' }}>No matching orders yet.</p>
          ) : (
            <div className="inf-table-wrap">
              <table className="inf-table">
                <thead>
                  <tr>
                    <th>Guest</th>
                    <th>Pass Tier</th>
                    <th>Ticket #</th>
                    <th>Status</th>
                    <th>Check-in</th>
                    <th>PDF</th>
                  </tr>
                </thead>
                <tbody>
                  {orders.map(o => (
                    <tr key={o.id}>
                      <td>
                        <strong>{o.customer_name}</strong>
                        <div style={{ color: '#baa98c', fontSize: 12 }}>
                          {o.email} · {o.mobile}
                        </div>
                      </td>
                      <td>
                        {o.ticket_type || '—'}
                        <div style={{ color: '#baa98c', fontSize: 12 }}>
                          ₹{Math.round(o.amount_paise / 100).toLocaleString('en-IN')}
                        </div>
                      </td>
                      <td style={{ fontFamily: 'monospace', color: '#f2d9a1' }}>{o.ticket_number || '—'}</td>
                      <td>
                        <span className={`inf-pill ${o.status === 'paid' ? 'inf-pill--ok' : 'inf-pill--warn'}`}>
                          {o.status}
                        </span>
                      </td>
                      <td>
                        {o.status !== 'paid' ? (
                          <span className="inf-pill inf-pill--muted">—</span>
                        ) : o.checked_in ? (
                          <span className="inf-pill inf-pill--ok">Checked in</span>
                        ) : (
                          <span className="inf-pill inf-pill--muted">Pending</span>
                        )}
                      </td>
                      <td>
                        {o.ticket_number && o.qr_token ? (
                          <a
                            className="inf-btn-outline"
                            style={{ padding: '6px 10px', fontSize: 11 }}
                            href={`${API}/tickets/download?ticketNumber=${encodeURIComponent(o.ticket_number)}&token=${encodeURIComponent(o.qr_token)}`}
                            target="_blank"
                            rel="noopener"
                          >
                            <Download size={12} /> PDF
                          </a>
                        ) : (
                          '—'
                        )}
                        {o.checked_in && o.ticket_number && <button type="button" className="inf-btn-outline" style={{ padding: '6px 10px', fontSize: 11, marginLeft: 6 }} onClick={() => reverseCheckIn(o.ticket_number)}>Reverse</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="inf-panel">
          <div className="inf-panel-head">
            <h2>Gate Staff Accounts ({overview?.staff?.length || 0})</h2>
            <ShieldCheck size={18} style={{ color: '#d4a55b' }} />
          </div>
          {!overview?.staff?.length ? (
            <p style={{ color: '#baa98c' }}>No staff accounts created yet.</p>
          ) : (
            <div>
              {overview.staff.map(s => (
                <div className="inf-attendee-row" key={s.id}>
                  <div>
                    <strong>{s.display_name || s.login_id}</strong>
                    <small style={{ display: 'block', color: '#baa98c' }}>
                      Login ID: {s.login_id} · {s.email}
                    </small>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <span className={`inf-pill ${s.active ? 'inf-pill--ok' : 'inf-pill--err'}`}>
                      {s.active ? 'Active' : 'Disabled'}
                    </span>
                    <button
                      type="button"
                      className="inf-btn-outline"
                      style={{ padding: '7px 12px', fontSize: 11.5 }}
                      onClick={() => toggleStaff(s)}
                    >
                      {s.active ? 'Disable' : 'Enable'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="inf-panel">
          <div className="inf-panel-head"><h2>Admin password</h2><ShieldCheck size={18} style={{ color: '#d4a55b' }} /></div>
          <form onSubmit={resetAdminPassword} style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <input type="password" minLength={10} required placeholder="New password (10+ characters)" value={resetPassword} onChange={e => setResetPassword(e.target.value)} />
            <button type="submit" className="inf-btn-gold">Update password</button>
          </form>
          {resetMessage && <p className="inf-status-msg">{resetMessage}</p>}
        </section>
      </div>
    </div>
  )
}

export function AdminPortal() {
  return <PortalAuth role="admin">{ctx => <AdminConsole {...ctx} />}</PortalAuth>
}
