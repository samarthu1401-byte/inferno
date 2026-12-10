import { neon } from '@neondatabase/serverless'
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib'
import QRCode from 'qrcode'
import { createHmac, randomUUID, timingSafeEqual, scryptSync, randomBytes } from 'node:crypto'

const sql = neon(process.env.DATABASE_URL!)
let schemaReady: Promise<void> | undefined
async function ensureSchema() {
  if (schemaReady) return schemaReady
  schemaReady = (async () => {
    const statements = [
      `create extension if not exists pgcrypto`,
      `create table if not exists events (id uuid primary key default gen_random_uuid(), slug text unique not null, name text not null, date timestamptz not null, venue text not null, description text, published boolean not null default true, created_at timestamptz not null default now())`,
      `create table if not exists ticket_types (id uuid primary key default gen_random_uuid(), event_id uuid not null references events(id) on delete cascade, name text not null, price_paise integer not null, inventory integer not null, sold integer not null default 0, benefits text, active boolean not null default true)`,
      `create table if not exists orders (id uuid primary key default gen_random_uuid(), razorpay_order_id text unique, razorpay_payment_id text unique, status text not null default 'created', customer_name text not null, email text not null, mobile text not null, gender text, date_of_birth date, city text, amount_paise integer not null, ticket_type_id uuid references ticket_types(id), created_at timestamptz not null default now(), paid_at timestamptz)`,
      `create table if not exists tickets (id uuid primary key default gen_random_uuid(), order_id uuid not null references orders(id) on delete cascade, ticket_number text unique not null, qr_token text unique not null, checked_in boolean not null default false, checked_in_at timestamptz, pdf_key text, email_status text not null default 'pending', created_at timestamptz not null default now())`,
      `create table if not exists staff_users (id uuid primary key default gen_random_uuid(), email text unique not null, role text not null check (role in ('admin','staff')), active boolean not null default true, created_at timestamptz not null default now())`,
      `alter table staff_users add column if not exists login_id text unique`,
      `alter table staff_users add column if not exists display_name text`,
      `alter table staff_users add column if not exists password_hash text`,
      `insert into events (slug,name,date,venue,description) values ('new-year-inferno','NEW YEAR INFERNO – New Year’s Eve 2026','2026-12-31T19:00:00+05:30','The Mirror Room, Bengaluru','Shine. Dance. Enjoy.') on conflict (slug) do nothing`,
      `insert into ticket_types (event_id,name,price_paise,inventory,benefits) select id,'General Access',139900,500,'Dance floor access · welcome drink' from events where slug='new-year-inferno' and not exists (select 1 from ticket_types where name='General Access')`,
      `insert into ticket_types (event_id,name,price_paise,inventory,benefits) select id,'VIP Experience',189900,150,'Priority entry · premium bar access' from events where slug='new-year-inferno' and not exists (select 1 from ticket_types where name='VIP Experience')`,
    ]
    for (const statement of statements) await sql.query(statement)
  })().catch(error => { schemaReady = undefined; throw error })
  return schemaReady
}
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type,x-razorpay-signature' } })
const body = async (request: Request) => await request.json().catch(() => ({}))
const ticketNumber = () => `INF-${new Date().getFullYear()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`
const sign = (value: string) => createHmac('sha256', process.env.ADMIN_TOKEN_SECRET || 'inferno-test-secret').update(value).digest('hex')
const makeToken = (role: string) => { const payload = `${role}.${Date.now() + 12 * 60 * 60 * 1000}`; return `${payload}.${sign(payload)}` }
const authorized = (request: Request, roles: string[]) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || ''
  const [role, expiry, signature] = token.split('.'); const payload = `${role}.${expiry}`
  if (!role || !expiry || !signature || !roles.includes(role) || Number(expiry) < Date.now()) return false
  const expected = sign(payload)
  return signature.length === expected.length && timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
}
const passwordHash = (password: string, salt = randomBytes(16).toString('hex')) => `${salt}:${scryptSync(password, salt, 64).toString('hex')}`
const passwordMatches = (password: string, stored: string) => { const [salt, hash] = stored.split(':'); if (!salt || !hash) return false; const actual = scryptSync(password, salt, 64).toString('hex'); return actual.length === hash.length && timingSafeEqual(Buffer.from(actual), Buffer.from(hash)) }

async function createPdf(ticket: { number: string; name: string; email: string; type: string; amount: number }) {
  const pdf = await PDFDocument.create(); const page = pdf.addPage([595, 842])
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold); const regular = await pdf.embedFont(StandardFonts.Helvetica)
  page.drawRectangle({ x: 0, y: 0, width: 595, height: 842, color: rgb(.08,.06,.06) })
  page.drawText('NEW YEAR INFERNO', { x: 48, y: 748, size: 28, font: bold, color: rgb(1,.82,.65) })
  page.drawText('SHINE · DANCE · ENJOY', { x: 50, y: 716, size: 11, font: regular, color: rgb(.9,.45,.28) })
  page.drawText('31 DECEMBER 2026  ·  7:00 PM ONWARDS', { x: 50, y: 640, size: 14, font: bold, color: rgb(1,1,1) })
  page.drawText('THE MIRROR ROOM · BENGALURU · 25+', { x: 50, y: 616, size: 12, font: regular, color: rgb(.75,.7,.65) })
  page.drawText(ticket.type.toUpperCase(), { x: 50, y: 516, size: 22, font: bold, color: rgb(1,.45,.26) })
  page.drawText(`Ticket holder: ${ticket.name}`, { x: 50, y: 470, size: 14, font: regular, color: rgb(1,1,1) })
  page.drawText(`Ticket number: ${ticket.number}`, { x: 50, y: 444, size: 14, font: regular, color: rgb(1,1,1) })
  page.drawText(`Paid: INR ${(ticket.amount / 100).toLocaleString('en-IN')}`, { x: 50, y: 418, size: 14, font: regular, color: rgb(1,1,1) })
  const qr = await QRCode.toDataURL(ticket.number, { margin: 1, width: 180 }); const qrImage = await pdf.embedPng(Buffer.from(qr.split(',')[1], 'base64'))
  page.drawImage(qrImage, { x: 365, y: 310, width: 170, height: 170 })
  page.drawText('Present this QR code at entry.', { x: 365, y: 290, size: 10, font: regular, color: rgb(.75,.7,.65) })
  return await pdf.save()
}

async function sendEmail(ticket: { number: string; name: string; email: string; type: string; amount: number }, pdf: Uint8Array) {
  if (!process.env.RESEND_API_KEY) return { skipped: true }
  const response = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify({ from: process.env.RESEND_FROM || 'onboarding@resend.dev', to: [ticket.email], subject: `Your NEW YEAR INFERNO ticket · ${ticket.number}`, html: `<div style="background:#121010;color:#fff;padding:32px;font-family:Arial"><h1 style="color:#f47f4b">NEW YEAR INFERNO</h1><p>Hi ${ticket.name}, your ${ticket.type} ticket is confirmed.</p><p><strong>Ticket number: ${ticket.number}</strong></p><p>31 December 2026 · The Mirror Room, Bengaluru</p></div>`, attachments: [{ filename: `${ticket.number}.pdf`, content: Buffer.from(pdf).toString('base64') }] }) })
  return { ok: response.ok, status: response.status }
}

export default async function api(request: Request): Promise<Response> {
  const url = new URL(request.url)
  if (url.pathname !== '/health') await ensureSchema()
  if (request.method === 'OPTIONS') return new Response(null, { headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'content-type,x-razorpay-signature' } })
  if (url.pathname === '/health') return json({ ok: true, service: 'inferno-api' })
  if (url.pathname === '/admin/login' && request.method === 'POST') {
    const input = await body(request)
    if (input.loginId !== process.env.ADMIN_LOGIN_ID || input.password !== process.env.ADMIN_PASSWORD) return json({ error: 'Invalid admin credentials' }, 401)
    return json({ token: makeToken('admin'), role: 'admin' })
  }
  if (url.pathname === '/staff/login' && request.method === 'POST') {
    const input = await body(request); const rows = await sql`select * from staff_users where login_id=${input.loginId} and role='staff' and active=true limit 1`
    if (!rows[0] || !rows[0].password_hash || !passwordMatches(input.password, rows[0].password_hash)) return json({ error: 'Invalid staff credentials' }, 401)
    return json({ token: makeToken('staff'), role: 'staff', name: rows[0].display_name || rows[0].login_id })
  }
  if (url.pathname === '/admin/staff' && request.method === 'GET') {
    if (!authorized(request, ['admin'])) return json({ error: 'Unauthorized' }, 401)
    return json(await sql`select id,login_id,display_name,email,role,active,created_at from staff_users where role='staff' order by created_at desc`)
  }
  if (url.pathname === '/admin/staff' && request.method === 'POST') {
    if (!authorized(request, ['admin'])) return json({ error: 'Unauthorized' }, 401)
    const input = await body(request); if (!input.loginId || !input.password) return json({ error: 'loginId and password are required' }, 400)
    const rows = await sql`insert into staff_users (email,login_id,display_name,password_hash,role) values (${input.email || input.loginId},${input.loginId},${input.displayName || input.loginId},${passwordHash(input.password)},'staff') returning id,login_id,display_name,email,role,active`
    return json(rows[0], 201)
  }
  if (url.pathname === '/events' && request.method === 'GET') return json(await sql`select e.*, coalesce(json_agg(t order by t.price_paise) filter (where t.id is not null),'[]') as ticket_types from events e left join ticket_types t on t.event_id=e.id where e.published=true group by e.id order by e.date`)
  if (url.pathname === '/orders' && request.method === 'POST') {
    const input = await body(request); const type = await sql`select * from ticket_types where (id::text=${input.ticketTypeId} or lower(name)=lower(coalesce(${input.ticketTypeName || null}, case when ${input.ticketTypeId}='general' then 'General Access' when ${input.ticketTypeId}='vip' then 'VIP Experience' else '' end))) and active=true limit 1`; if (!type[0]) return json({ error: 'Ticket type unavailable' }, 400)
    const amount = Number(type[0].price_paise); const auth = btoa(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`)
    const rp = await fetch('https://api.razorpay.com/v1/orders', { method: 'POST', headers: { Authorization: `Basic ${auth}`, 'content-type': 'application/json' }, body: JSON.stringify({ amount, currency: 'INR', receipt: `inf-${Date.now()}`, notes: { email: input.email } }) }); const order = await rp.json(); if (!rp.ok || !order.id) return json({ error: order.error?.description || 'Razorpay order creation failed' }, 502)
    const providerOrderId = order.id || order.order_id
    const saved = await sql`insert into orders (razorpay_order_id,status,customer_name,email,mobile,gender,date_of_birth,city,amount_paise,ticket_type_id) values (${providerOrderId},'created',${input.name},${input.email},${input.mobile},${input.gender || null},${input.dateOfBirth || null},${input.city},${amount},${type[0].id}) returning id`
    return json({ orderId: providerOrderId, amount, currency: 'INR', orderRecordId: saved[0].id, keyId: process.env.RAZORPAY_KEY_ID })
  }
  if (url.pathname === '/webhooks/razorpay' && request.method === 'POST') {
    const raw = await request.text(); const signature = request.headers.get('x-razorpay-signature') || ''; const expected = createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET || '').update(raw).digest('hex'); if (signature !== expected) return json({ error: 'Invalid signature' }, 401)
    const event = JSON.parse(raw); if (!['payment.captured', 'order.paid'].includes(event.event)) return json({ ok: true, ignored: true })
    const payment = event.payload.payment?.entity; const paidOrder = event.payload.order?.entity; const razorpayOrderId = payment?.order_id || paidOrder?.id; const paymentId = payment?.id || null
    const orders = await sql`update orders set status='paid',razorpay_payment_id=coalesce(${paymentId},razorpay_payment_id),paid_at=now() where razorpay_order_id=${razorpayOrderId} and status <> 'paid' returning *`; if (!orders[0]) return json({ ok: true, duplicate: true })
    const order = orders[0]; const types = await sql`select name from ticket_types where id=${order.ticket_type_id}`; const number = ticketNumber(); const created = await sql`insert into tickets (order_id,ticket_number,qr_token) values (${order.id},${number},${randomUUID()}) returning *`; const pdf = await createPdf({ number, name: order.customer_name, email: order.email, type: types[0].name, amount: order.amount_paise }); const mail = await sendEmail({ number, name: order.customer_name, email: order.email, type: types[0].name, amount: order.amount_paise }, pdf); await sql`update tickets set email_status=${mail.ok ? 'sent' : 'failed'} where id=${created[0].id}`
    return json({ ok: true, ticketNumber: number })
  }
  if (url.pathname === '/orders/status' && request.method === 'GET') {
    const orderId = url.searchParams.get('orderId'); if (!orderId) return json({ error: 'orderId is required' }, 400)
    const rows = await sql`select o.status,o.razorpay_order_id,t.ticket_number,t.qr_token from orders o left join tickets t on t.order_id=o.id where o.razorpay_order_id=${orderId} limit 1`
    if (!rows[0]) return json({ error: 'Order not found' }, 404)
    return json({ status: rows[0].status, ticketNumber: rows[0].ticket_number || null, downloadUrl: rows[0].ticket_number && rows[0].qr_token ? `/tickets/download?ticketNumber=${encodeURIComponent(rows[0].ticket_number)}&token=${encodeURIComponent(rows[0].qr_token)}` : null })
  }
  if (url.pathname === '/tickets/download' && request.method === 'GET') {
    const number = url.searchParams.get('ticketNumber'); const token = url.searchParams.get('token'); if (!number || !token) return new Response('Missing ticket credentials', { status: 400 })
    const rows = await sql`select t.ticket_number,t.qr_token,o.customer_name,o.email,o.amount_paise,tt.name as ticket_type from tickets t join orders o on o.id=t.order_id join ticket_types tt on tt.id=o.ticket_type_id where t.ticket_number=${number} and t.qr_token=${token} and o.status='paid' limit 1`
    if (!rows[0]) return new Response('Ticket not found', { status: 404 })
    const pdf = await createPdf({ number: rows[0].ticket_number, name: rows[0].customer_name, email: rows[0].email, type: rows[0].ticket_type, amount: rows[0].amount_paise })
    return new Response(pdf, { headers: { 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="${rows[0].ticket_number}.pdf"`, 'cache-control': 'private, no-store' } })
  }
  if (url.pathname === '/tickets' && request.method === 'GET') { if (!authorized(request, ['admin', 'staff'])) return json({ error: 'Unauthorized' }, 401); return json(await sql`select t.ticket_number,t.checked_in,t.checked_in_at,o.customer_name,o.email,o.mobile,o.city,tt.name as ticket_type from tickets t join orders o on o.id=t.order_id join ticket_types tt on tt.id=o.ticket_type_id where o.status='paid' order by t.created_at desc`) }
  if (url.pathname === '/tickets/validate' && request.method === 'POST') { if (!authorized(request, ['admin', 'staff'])) return json({ error: 'Unauthorized' }, 401); const input = await body(request); const rows = await sql`select t.*,o.customer_name,o.email,o.mobile,tt.name as ticket_type from tickets t join orders o on o.id=t.order_id join ticket_types tt on tt.id=o.ticket_type_id where t.ticket_number=${input.ticketNumber || null} or t.qr_token=${input.qrToken || null} limit 1`; if (!rows[0]) return json({ error: 'Ticket not found' }, 404); if (!rows[0].checked_in) await sql`update tickets set checked_in=true,checked_in_at=now() where id=${rows[0].id}`; return json({ ...rows[0], checked_in: true }) }
  return json({ error: 'Not found' }, 404)
}
