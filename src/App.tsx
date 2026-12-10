import { useEffect, useState } from 'react'
import type { FormEvent, ReactNode } from 'react'
import './App.css'
import { loadSanityEvent } from './sanity'

const API = import.meta.env.VITE_API_URL || ''
const tickets = [
  { id: 'general', name: 'General Access', price: 1399, note: 'Dance floor access · welcome drink' },
  { id: 'vip', name: 'VIP Experience', price: 1899, note: 'Priority entry · premium bar access' },
]
type Customer = { name: string; email: string; mobile: string; gender: string; dateOfBirth: string; city: string }

function Checkout({ type, close }: { type: number; close: () => void }) {
  const [customer, setCustomer] = useState<Customer>({ name: '', email: '', mobile: '', gender: '', dateOfBirth: '', city: '' })
  const [message, setMessage] = useState('')
  const [downloadUrl, setDownloadUrl] = useState('')
  const update = (key: keyof Customer) => (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setCustomer({ ...customer, [key]: event.target.value })
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setMessage('Creating secure checkout…')
    try {
      const response = await fetch(API + '/orders', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...customer, ticketTypeId: tickets[type].id, ticketTypeName: tickets[type].name }) })
      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Could not create order')
      if (!window.Razorpay) throw new Error('Razorpay checkout script is unavailable')
      const options = { key: data.keyId, amount: data.amount, currency: data.currency, order_id: data.orderId, name: 'NEW YEAR INFERNO', description: tickets[type].name, prefill: { name: customer.name, email: customer.email, contact: customer.mobile }, handler: async () => { setMessage('Payment received. Preparing your PDF ticket…'); for (let attempt = 0; attempt < 15; attempt++) { await new Promise(resolve => setTimeout(resolve, 2000)); const status = await fetch(API + '/orders/status?orderId=' + encodeURIComponent(data.orderId)).then(response => response.json()); if (status.downloadUrl) { setDownloadUrl(API + status.downloadUrl); setMessage('Your ticket is ready.'); break } } } }
      new window.Razorpay(options).open()
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Checkout unavailable') }
  }
  return <div className="modal-backdrop"><form className="checkout" onSubmit={submit}><button type="button" className="close" onClick={close}>×</button><p className="eyebrow">YOUR DETAILS · {tickets[type].name.toUpperCase()}</p><h3>Almost<br /><em>there.</em></h3>{(['name', 'email', 'mobile', 'city'] as const).map(key => <input key={key} required placeholder={key[0].toUpperCase() + key.slice(1)} type={key === 'email' ? 'email' : 'text'} value={customer[key]} onChange={update(key)} />)}<div className="form-row"><select required value={customer.gender} onChange={update('gender')}><option value="">Gender</option><option>Female</option><option>Male</option><option>Other</option><option>Prefer not to say</option></select><input required type="date" value={customer.dateOfBirth} onChange={update('dateOfBirth')} /></div><button className="button full" type="submit">Pay ₹{tickets[type].price.toLocaleString('en-IN')} <span>↗</span></button>{message && <p className="form-message">{message}</p>}{downloadUrl && <a className="button full" href={downloadUrl}>Download PDF ticket ↘</a>}</form></div>
}

function PublicSite() {
  const [selected, setSelected] = useState(0)
  const [checkout, setCheckout] = useState(false)
  const [content, setContent] = useState<any>(null)
  useEffect(() => { loadSanityEvent().then(setContent).catch(() => undefined) }, [])
  const title = content?.heroTitle || 'Shine.'
  const accent = content?.heroAccent || 'Dance.'
  const copy = content?.heroCopy || 'One stage, one crowd, one countdown. Let’s make the first chat of the new year louder than all of last.'
  const venue = content?.venue || 'The Mirror Room'
  const city = content?.city || 'Bengaluru'
  return <main><header className="nav shell"><a className="wordmark" href="#top">NEW YEAR <span>INFERNO</span></a><nav><a href="#story">The night</a><a href="#tickets">Tickets</a><a href="#info">Good to know</a></nav></header><section id="top" className="hero shell"><p className="eyebrow">{content?.eyebrow || 'SETTING UP THE NIGHT'} · 31 DECEMBER 2026</p><h1>{title}<br /><em>{accent}</em><br />Enjoy.</h1><p className="hero-copy">{copy}</p><a className="button" href="#tickets">Get your ticket <span>↗</span></a><div className="hero-orb"><div className="orb-grid" /><strong>2026</strong><small>{venue.toUpperCase()} · {city.toUpperCase()}</small></div></section><section id="story" className="story shell"><p className="eyebrow">FOR THE LOVE OF LIVE MUSIC</p><h2>{content?.storyTitle || 'A good drink.'}<br /><em>Together.</em></h2><p>{content?.storyCopy || 'From sing-alongs to live piano, NEW YEAR INFERNO is a night built around the people who make it unforgettable.'}</p></section><section id="tickets" className="tickets shell"><div><p className="eyebrow">TICKETS · NEW YEAR’S EVE 2026</p><h2>The night<br /><em>is yours.</em></h2><p className="muted">31 December 2026 · 7:00 PM onwards<br />{venue}, {city} · 25+</p></div><div className="ticket-card"><p className="eyebrow">CHOOSE YOUR EXPERIENCE</p>{tickets.map((ticket, i) => <button key={ticket.id} className={selected === i ? 'ticket selected' : 'ticket'} onClick={() => setSelected(i)}><span><b>{ticket.name}</b><small>{ticket.note}</small></span><strong>₹{ticket.price.toLocaleString('en-IN')}</strong></button>)}<button className="button full" onClick={() => setCheckout(true)}>Continue to payment <span>↗</span></button><small className="secure">Secure checkout · Razorpay · Instant PDF ticket</small></div></section><section id="info" className="info shell"><div><p className="eyebrow">GOOD TO KNOW</p><h2>Save this<br /><em>Friday.</em></h2></div><div className="details"><div><small>OUR HOME BASE</small><p>{venue}, {city}</p></div><div><small>THE NIGHT</small><p>Live piano · Sing-alongs · 25+</p></div><div><small>YOUR TICKET</small><p>Delivered by email as a premium PDF with a unique ticket number and QR code.</p></div></div></section><footer className="footer shell"><span>NEW YEAR INFERNO</span><span>SHINE · DANCE · ENJOY</span><a href="mailto:hello@inferno.events">hello@inferno.events</a></footer>{checkout && <Checkout type={selected} close={() => setCheckout(false)} />}</main>
}

function AdminLogin({ children, role = 'admin' }: { children: (token: string) => ReactNode; role?: 'admin' | 'staff' }) {
  const [loginId, setLoginId] = useState(''); const [password, setPassword] = useState(''); const [token, setToken] = useState(sessionStorage.getItem('inferno-admin-token') || ''); const [error, setError] = useState('')
  if (token) return <>{children(token)}</>
  const login = async (event: FormEvent) => { event.preventDefault(); const response = await fetch(API + (role === 'admin' ? '/admin/login' : '/staff/login'), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ loginId, password }) }); const data = await response.json(); if (!response.ok) return setError(data.error || 'Login failed'); sessionStorage.setItem('inferno-admin-token', data.token); setToken(data.token) }
  return <div className="portal shell"><p className="eyebrow">NEW YEAR INFERNO · {role.toUpperCase()} ACCESS</p><h1>Sign<br /><em>in.</em></h1><form className="portal-card" onSubmit={login}><input required placeholder={role === 'admin' ? 'Admin login ID' : 'Staff login ID'} value={loginId} onChange={e => setLoginId(e.target.value)} /><input required type="password" placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} /><button className="button" type="submit">Open console ↗</button>{error && <p className="form-message">{error}</p>}</form></div>
}
function StaffPortal() { return <AdminLogin role="staff">{token => { const [ticket, setTicket] = useState(''); const [result, setResult] = useState(''); const validate = async () => { const response = await fetch(API + '/tickets/validate', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ ticketNumber: ticket }) }); const data = await response.json(); setResult(response.ok ? `Valid · ${data.customer_name} · ${data.ticket_type}` : data.error || 'Ticket not found') }; return <div className="portal shell"><p className="eyebrow">STAFF CONSOLE</p><h1>Ticket<br /><em>check-in.</em></h1><div className="portal-card"><label>Ticket number or QR token<input value={ticket} onChange={e => setTicket(e.target.value)} placeholder="INF-2026-XXXXXX" /></label><button className="button" onClick={validate}>Validate ticket ↗</button>{result && <p className="result">{result}</p>}</div></div> }}</AdminLogin> }
function AdminPortal() { return <AdminLogin>{token => <StaffManager token={token} />}</AdminLogin> }
function StaffManager({ token }: { token: string }) { const [loginId, setLoginId] = useState(''); const [password, setPassword] = useState(''); const [message, setMessage] = useState(''); const create = async (event: FormEvent) => { event.preventDefault(); const response = await fetch(API + '/admin/staff', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: JSON.stringify({ loginId, password, displayName: loginId }) }); const data = await response.json(); setMessage(response.ok ? `Staff account ${data.login_id} created.` : data.error || 'Could not create staff') }; return <div className="portal shell"><p className="eyebrow">ADMIN CONSOLE · STAFF MANAGEMENT</p><h1>Event<br /><em>control.</em></h1><div className="admin-grid"><div><small>ORDERS</small><strong>—</strong><p>Orders appear after Razorpay webhooks.</p></div><div><small>TICKETS</small><strong>—</strong><p>Staff validate tickets in the staff console.</p></div><div><small>ROLES</small><strong>3</strong><p>Admin · Staff · Customer</p></div></div><form className="portal-card" onSubmit={create}><p className="eyebrow">CREATE STAFF ACCOUNT</p><input required placeholder="Staff login ID" value={loginId} onChange={e => setLoginId(e.target.value)} /><input required type="password" placeholder="Temporary password" value={password} onChange={e => setPassword(e.target.value)} /><button className="button" type="submit">Create staff ↗</button>{message && <p className="form-message">{message}</p>}</form></div> }
export default function App() { if (location.pathname.startsWith('/admin')) return <AdminPortal />; if (location.pathname.startsWith('/staff')) return <StaffPortal />; return <PublicSite /> }
