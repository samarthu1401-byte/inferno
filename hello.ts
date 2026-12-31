import { bookingSchema } from './server/bookingSchema'
import { eventClock } from './src/lib/eventTiming'
import { eventVenue } from './src/lib/eventVenue'
import { customerApi, customerEmail, emailSchema, normalizeEmail, ownsOrder } from './server/customerEmail'
import { initialProfile, isProfile, legacyOrderProfile, paymentKeys, profileOptions, signatureMatches } from './server/paymentProfiles'
import { neon } from '@neondatabase/serverless'
import { createBatchPdf } from './server/ticketPdf'
import { ticketEmail } from './server/ticketEmail'
import { tableLabel, safePdfText, type TicketEventSnapshot, type TicketRenderData } from './server/ticketDetails'
export { createBatchPdf, createPdf } from './server/ticketPdf'
import QRCode from 'qrcode'
import nodemailer from 'nodemailer'
import { createHmac, randomUUID, timingSafeEqual, scryptSync, randomBytes } from 'node:crypto'

const sql = neon(process.env.DATABASE_URL!)
const sanityQueryEndpoint = 'https://v8a53peq.api.sanity.io/v2025-01-01/data/query/production'
let schemaReady: Promise<void> | undefined

const smtpUser = process.env.SMTP_USER || ''
const smtpPassword = process.env.SMTP_APP_PASSWORD || ''
const smtpTransport = smtpUser && smtpPassword
  ? nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: Number(process.env.SMTP_PORT || 465),
      secure: Number(process.env.SMTP_PORT || 465) === 465,
      auth: { user: smtpUser, pass: smtpPassword.replace(/\s+/g, '') },
      connectionTimeout: 15_000,
      greetingTimeout: 10_000,
      socketTimeout: 20_000,
    })
  : null

function emailFrom() {
  return process.env.SMTP_FROM || smtpUser
}

async function ensureSchema() {
  if (schemaReady) return schemaReady
  schemaReady = (async () => {
    const statements = [
      `create extension if not exists pgcrypto`,
      `create table if not exists events (id uuid primary key default gen_random_uuid(), slug text unique not null, name text not null, date timestamptz not null, venue text not null, description text, published boolean not null default true, created_at timestamptz not null default now())`,
      `create table if not exists ticket_types (id uuid primary key default gen_random_uuid(), event_id uuid not null references events(id) on delete cascade, sanity_id text, name text not null, badge text, sort_order integer not null default 99, price_paise integer not null, inventory integer not null, sold integer not null default 0, benefits text, active boolean not null default true)`,
      `alter table ticket_types add column if not exists sanity_id text`,
      `alter table ticket_types add column if not exists badge text`,
      `alter table ticket_types add column if not exists sort_order integer not null default 99`,
      `create unique index if not exists ticket_types_sanity_id_unique on ticket_types(sanity_id) where sanity_id is not null`,
      `create table if not exists orders (id uuid primary key default gen_random_uuid(), razorpay_order_id text unique, razorpay_payment_id text unique, status text not null default 'created', customer_name text not null, email text not null, mobile text not null, gender text, date_of_birth date, city text, custom_fields jsonb not null default '{}'::jsonb, event_snapshot jsonb not null default '{}'::jsonb, ticket_snapshot jsonb not null default '{}'::jsonb, amount_paise integer not null, ticket_type_id uuid references ticket_types(id), created_at timestamptz not null default now(), paid_at timestamptz)`,
      `create table if not exists inferno_payment_settings (
        id integer primary key check (id = 1),
        profile text not null check (profile in ('razorpay:test','razorpay:live','cashfree:test','cashfree:live')),
        processing_fee_enabled boolean not null default true,
        processing_fee_rate numeric(6,4) not null default 2.36,
        revision integer not null default 1, changed_at timestamptz not null default now()
      )`,
      `alter table inferno_payment_settings add column if not exists processing_fee_enabled boolean not null default true`,
      `alter table inferno_payment_settings add column if not exists processing_fee_rate numeric(6,4) not null default 2.36`,
      `alter table orders add column if not exists payment_profile text`,
      `alter table orders add column if not exists custom_fields jsonb not null default '{}'::jsonb`,
      `alter table orders add column if not exists event_snapshot jsonb not null default '{}'::jsonb`,
      `alter table orders add column if not exists ticket_snapshot jsonb not null default '{}'::jsonb`,
      ...emailSchema,
      `create table if not exists tickets (id uuid primary key default gen_random_uuid(), order_id uuid not null references orders(id) on delete cascade, ticket_number text unique not null, qr_token text unique not null, checked_in boolean not null default false, checked_in_at timestamptz, pdf_key text, email_status text not null default 'pending', created_at timestamptz not null default now())`,
      `create table if not exists staff_users (id uuid primary key default gen_random_uuid(), email text unique not null, role text not null check (role in ('admin','staff')), active boolean not null default true, created_at timestamptz not null default now())`,
      `alter table staff_users add column if not exists login_id text unique`,
      `alter table staff_users add column if not exists display_name text`,
      `alter table staff_users add column if not exists password_hash text`,
        `alter table staff_users add column if not exists failed_attempts integer not null default 0`,
        `alter table staff_users add column if not exists locked_until timestamptz`,
        `alter table staff_users add column if not exists can_view_guests boolean not null default false`,
        `create table if not exists admin_credentials (id integer primary key default 1, login_id text unique not null, password_hash text not null, failed_attempts integer not null default 0, locked_until timestamptz)`,
      `alter table orders add column if not exists quantity integer not null default 1`,
      ...bookingSchema,
      `insert into events (slug,name,date,venue,description) values ('new-year-inferno','NEW YEAR INFERNO – New Year’s Eve 2026','2026-12-31T19:00:00+05:30','Banashankari Layout, Davangere','Shine. Dance. Enjoy.') on conflict (slug) do nothing`,
      `insert into ticket_types (event_id,name,price_paise,inventory,benefits) select id,'General Access',139900,500,'Dance floor access · welcome drink' from events where slug='new-year-inferno' and not exists (select 1 from ticket_types where name='General Access')`,
    ]
    for (const statement of statements) await sql.query(statement)
    await sql`insert into inferno_payment_settings (id, profile) values (1, ${initialProfile()}) on conflict (id) do nothing`
    await sql.query(
      'insert into admin_credentials (id,login_id,password_hash) values ($1,$2,$3) on conflict (id) do nothing',
      [1, process.env.ADMIN_LOGIN_ID || 'admin', passwordHash(process.env.ADMIN_PASSWORD || randomBytes(32).toString('hex'))],
    )
  })().catch(error => {
    schemaReady = undefined
    throw error
  })
  return schemaReady
}

type CmsTicketType = {
  _id: string
  name: string
  tierCode?: string
  badge?: string
  price?: number
  inventory?: number
  benefits?: string[]
  sortOrder?: number
  active?: boolean
}

type CmsEvent = {
  _id: string
  title?: string
  editionSubtitle?: string
  tagline?: string
  date?: string
  endDate?: string
  bookingCutoff?: string
  timeLabel?: string
  venue?: string
  neighborhood?: string
  city?: string
  address?: string
  posterUrl?: string
  posterAssetUrl?: string
  mapsUrl?: string
  ageRestriction?: string
  saleStatus?: 'open' | 'coming_soon' | 'sold_out' | 'closed'
  checkoutForm?: {
    maxQuantity?: number
    showCity?: boolean
    requireCity?: boolean
    showDob?: boolean
    requireDob?: boolean
    minAge?: number
    showGender?: boolean
    requireGender?: boolean
    customFields?: Array<{ key: string; label: string; required?: boolean }>
  }
  siteSettings?: {
    brandName?: string
    organizerName?: string
    contactPhone?: string
    instagramHandle?: string
  }
  ticketTypes: CmsTicketType[]
}

async function syncSanityEventAndTickets(): Promise<{ event: CmsEvent; eventId: string }> {
  const query = encodeURIComponent(`*[_type == "event" && published == true && !(_id in path("drafts.**"))][0]{
    _id, title, editionSubtitle, tagline, date, endDate, bookingCutoff, timeLabel, venue, neighborhood, city, address, posterUrl,
    "posterAssetUrl": posterImage.asset->url, mapsUrl,
    ageRestriction, saleStatus, checkoutForm, "slug": slug.current,
    "siteSettings": *[_type == "siteSettings"][0]{brandName, organizerName, contactPhone, instagramHandle},
    "ticketTypes": *[_type == "ticketType" && references(^._id)] | order(coalesce(sortOrder, 99) asc, price asc){
      _id, name, tierCode, badge, price, inventory, benefits, sortOrder, active
    }
  }`)
  const response = await fetch(`${sanityQueryEndpoint}?query=${query}`, { headers: { accept: 'application/json' } })
  if (!response.ok) throw new Error(`Sanity returned ${response.status}`)
  const payload = await response.json() as { result?: CmsEvent | null }
  const event = payload.result
  if (!event?._id) throw new Error('No published event is available in Sanity')

  const eventName = [event.title, event.editionSubtitle].filter(Boolean).join(' – ') || 'NEW YEAR INFERNO'
  const venue = eventVenue(event).fullAddress
  const eventRows = await sql`
    insert into events (slug,name,date,venue,description,published)
    values ('new-year-inferno',${eventName},${event.date || '2026-12-31T13:30:00.000Z'},${venue},${event.tagline || ''},true)
    on conflict (slug) do update set name=excluded.name,date=excluded.date,venue=excluded.venue,description=excluded.description,published=true
    returning id`
  const eventId = String(eventRows[0].id)
  const existingRows = await sql`select id,sanity_id,name from ticket_types where event_id=${eventId}`
  const mappedIds = new Set<string>()

  for (const ticket of event.ticketTypes || []) {
    if (!ticket._id || !ticket.name?.trim()) continue
    const isActive = ticket.active !== false
    const price = Number(ticket.price)
    const inventory = Math.max(0, Math.floor(Number(ticket.inventory ?? 0)))
    if (isActive && (!Number.isFinite(price) || price <= 0 || !Number.isSafeInteger(Math.round(price * 100)))) {
      throw new Error(`Sanity ticket ${ticket.name} has an invalid price`)
    }
    const pricePaise = Number.isFinite(price) && price > 0 ? Math.round(price * 100) : 0
    const benefits = Array.isArray(ticket.benefits) ? ticket.benefits.map(value => String(value).trim()).filter(Boolean).join(' · ') : ''
    const existing = existingRows.find((row: any) => row.sanity_id === ticket._id)
      || existingRows.find((row: any) => !row.sanity_id && String(row.name).trim().toLowerCase() === ticket.name.trim().toLowerCase())

    if (existing) {
      await sql`
        update ticket_types
        set sanity_id=${ticket._id},name=${ticket.name.trim()},badge=${ticket.badge || null},sort_order=${Math.floor(Number(ticket.sortOrder ?? 99))},
          price_paise=${pricePaise},inventory=${inventory},benefits=${benefits},active=${isActive}
        where id=${existing.id}`
    } else {
      await sql`
        insert into ticket_types (event_id,sanity_id,name,badge,sort_order,price_paise,inventory,benefits,active)
        values (${eventId},${ticket._id},${ticket.name.trim()},${ticket.badge || null},${Math.floor(Number(ticket.sortOrder ?? 99))},${pricePaise},${inventory},${benefits},${isActive})
        on conflict (sanity_id) where sanity_id is not null do update set
          name=excluded.name,badge=excluded.badge,sort_order=excluded.sort_order,price_paise=excluded.price_paise,
          inventory=excluded.inventory,benefits=excluded.benefits,active=excluded.active`
    }
    mappedIds.add(ticket._id)
  }

  for (const row of existingRows) {
    if (row.sanity_id && !mappedIds.has(String(row.sanity_id))) {
      await sql`update ticket_types set active=false where id=${row.id}`
    } else if (!row.sanity_id && !(event.ticketTypes || []).some(ticket => ticket.name?.trim().toLowerCase() === String(row.name).trim().toLowerCase())) {
      await sql`update ticket_types set active=false where id=${row.id}`
    }
  }

  return { event, eventId }
}

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET,POST,PATCH,OPTIONS',
  'access-control-allow-headers': 'content-type,authorization,x-razorpay-signature',
}

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...CORS_HEADERS },
  })

const body = async (request: Request) => await request.json().catch(() => ({}))
const sign = (value: string) => {
  const secret = process.env.ADMIN_TOKEN_SECRET
  if (!secret) throw new Error('Server signing key is missing')
  return createHmac('sha256', secret).update(value).digest('hex')
}
const makeToken = (role: string, subject = '') => {
    const payload = `${role}.${subject}.${Date.now() + 6 * 60 * 60 * 1000}`
  return `${payload}.${sign(payload)}`
}
const authorized = async (request: Request, roles: string[]) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || ''
  const parts = token.split('.')
  const role = parts.shift() || ''
  const signature = parts.pop()
  const expiry = parts.pop()
  const subject = parts.join('.')
  const payload = `${role}.${subject}.${expiry}`
  if (!process.env.ADMIN_TOKEN_SECRET || !role || !expiry || !signature || !roles.includes(role) || !/^\d+$/.test(expiry) || Number(expiry) < Date.now()) return false
  if (!signatureMatches(process.env.ADMIN_TOKEN_SECRET, payload, signature)) return false
  if (role === 'staff') {
    // Sessions belong to an account, even when its old login name is reused.
    if (!subject.startsWith('account:')) return false
    const rows = await sql`select active from staff_users where id::text=${subject.slice(8)} and role='staff' limit 1`
    return Boolean(rows[0]?.active)
  }
  return true
}
const staffCanViewGuests = async (request: Request) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || ''
  const parts = token.split('.')
  const role = parts.shift() || ''
  const subject = parts.slice(0, -2).join('.')
  if (role !== 'staff' || !subject.startsWith('account:')) return false
  const rows = await sql`select can_view_guests from staff_users where id::text=${subject.slice(8)} and role='staff' and active=true limit 1`
  return Boolean(rows[0]?.can_view_guests)
}
const passwordHash = (password: string, salt = randomBytes(16).toString('hex')) =>
  `${salt}:${scryptSync(password, salt, 64).toString('hex')}`
const passwordMatches = (password: string, stored: string) => {
  const [salt, hash] = stored.split(':')
  if (!salt || !hash) return false
  const actual = scryptSync(password, salt, 64).toString('hex')
  return actual.length === hash.length && timingSafeEqual(Buffer.from(actual), Buffer.from(hash))
}

function asRecord(value: unknown): Record<string, any> {
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value)
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {}
    } catch {
      return {}
    }
  }
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, any> : {}
}

function escapeHtml(value: unknown): string {
  return safePdfText(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

async function sendEmail(
  ticket: TicketRenderData,
  pdfs: Array<{ filename: string; content: Uint8Array }>,
  passNumbers: string[],
) {
  if (!smtpTransport || !emailFrom()) return { ok: false, skipped: true }
  const delivery = await smtpTransport.sendMail({
    from: { name: 'New Year Inferno', address: emailFrom() },
    to: ticket.email,
    ...ticketEmail(ticket, passNumbers),
    attachments: pdfs.map(p => ({
      filename: p.filename,
      content: Buffer.from(p.content),
      contentType: 'application/pdf',
    })),
    disableFileAccess: true,
    disableUrlAccess: true,
  })
  return { ok: !!delivery.accepted?.length }
}

async function paymentSettings() {
  const [row] = await sql`select profile, revision, changed_at, processing_fee_enabled, processing_fee_rate from inferno_payment_settings where id = 1`
  if (!row || !isProfile(row.profile)) throw new Error('Payment configuration is unavailable')
  return { profile: row.profile, revision: Number(row.revision), changedAt: row.changed_at, processingFeeEnabled: Boolean(row.processing_fee_enabled), processingFeeRate: Number(row.processing_fee_rate) }
}

async function orderGateway(orderId: string) {
  if (!orderId) return null
  const [row] = await sql`select payment_profile, verified_email, verified_mobile, amount_paise from orders where razorpay_order_id=${orderId} limit 1`
  if (!row) return null
  const profile = row.payment_profile ?? legacyOrderProfile(orderId)
  if (!isProfile(profile)) return null
  const gateway = paymentKeys(profile)
  return gateway.issue ? null : { ...gateway, amount: Number(row.amount_paise), owner: row.verified_email, legacyMobile: row.verified_mobile }
}

async function completePayment(orderId: string, paymentId: string | null, gateway: ReturnType<typeof paymentKeys>) {
  if (gateway.mode === 'test') {
    await sql`update orders set status='test_paid' where razorpay_order_id=${orderId}
      and status='created' and (payment_profile=${gateway.profile} or payment_profile is null)`
    return { test: true, status: 'test_paid' }
  }
  return fulfillPaidOrder(orderId, paymentId)
}

async function fulfillPaidOrder(razorpayOrderId: string, paymentId: string | null) {
  const [result] = await sql`select inferno_fulfill(${razorpayOrderId}, ${paymentId}) as outcome`
  if (result.outcome === 'payment_review') return { status: 'payment_review', tickets: [] }
  if (result.outcome !== 'issued') {
    const existing = await sql`
      select t.ticket_number, t.qr_token
      from orders o
      join tickets t on t.order_id = o.id
      where o.razorpay_order_id=${razorpayOrderId}
      order by t.table_slot,t.created_at asc`
    if (existing.length) {
      const tickets = existing.map((t: any) => ({
        ticketNumber: t.ticket_number,
        qrToken: t.qr_token,
        downloadUrl: `/tickets/download?ticketNumber=${encodeURIComponent(t.ticket_number)}&token=${encodeURIComponent(t.qr_token)}`,
      }))
      const bundleDownloadUrl =
        tickets.length > 1
          ? `/tickets/download?orderId=${encodeURIComponent(razorpayOrderId)}&token=${encodeURIComponent(tickets[0].qrToken)}`
          : tickets[0].downloadUrl
      return {
        duplicate: true,
        ticketNumber: tickets[0].ticketNumber,
        qrToken: tickets[0].qrToken,
        downloadUrl: bundleDownloadUrl,
        bundleDownloadUrl,
        tickets,
      }
    }
    return { duplicate: true, ticketNumber: null, qrToken: null, downloadUrl: null, bundleDownloadUrl: null, tickets: [] }
  }

  const [order] = await sql`select * from orders where razorpay_order_id=${razorpayOrderId}`
  return deliverPasses(order)
}

function expectedPasses(order: Record<string, any>) {
  return Number(order.quantity) * (asRecord(order.ticket_snapshot).passesPerUnit === 6 ? 6 : 1)
}

async function deliverPasses(order: Record<string, any>) {
  const razorpayOrderId = order.razorpay_order_id
  const tickets = await sql`select id, ticket_number, qr_token, table_slot from tickets where order_id=${order.id}
    order by table_slot, created_at, ticket_number`
  const qty = tickets.length
  if (!qty || qty !== expectedPasses(order)) throw Error('Pass count mismatch')
  const types = await sql`select name, badge, benefits from ticket_types where id=${order.ticket_type_id}`
  const eventSnapshot = asRecord(order.event_snapshot) as TicketEventSnapshot
  const ticketSnapshot = asRecord(order.ticket_snapshot)
  const typeName = String(ticketSnapshot.name || types[0]?.name || 'General Access')
  const typeBadge = String(ticketSnapshot.badge || types[0]?.badge || '')
  const benefits = Array.isArray(ticketSnapshot.benefits)
    ? ticketSnapshot.benefits.map((value: unknown) => String(value))
    : String(types[0]?.benefits || '').split(' · ').filter(Boolean)

  const createdTickets: Array<{ id: string; ticketNumber: string; qrToken: string; downloadUrl: string }> = []
  const renderList: TicketRenderData[] = []

  for (const ticket of tickets) {
    const number = ticket.ticket_number
    const qrToken = ticket.qr_token
    const renderData: TicketRenderData = {
      number,
      qrToken,
      name: order.customer_name,
      email: order.email,
      mobile: order.mobile,
      city: order.city,
      type: typeName,
      tableLabel: tableLabel(order.id, ticket.table_slot),
      badge: typeBadge,
      benefits,
      event: eventSnapshot,
    }
    renderList.push(renderData)
    createdTickets.push({
      id: ticket.id,
      ticketNumber: number,
      qrToken,
      downloadUrl: `/tickets/download?ticketNumber=${encodeURIComponent(number)}&token=${encodeURIComponent(qrToken)}`,
    })
  }

  const pdfFilename =
    qty > 1 ? `${createdTickets[0].ticketNumber}-all-${qty}-passes.pdf` : `${createdTickets[0].ticketNumber}.pdf`
  const bundleDownloadUrl =
    qty > 1
      ? `/tickets/download?orderId=${encodeURIComponent(razorpayOrderId)}&token=${encodeURIComponent(createdTickets[0].qrToken)}`
      : createdTickets[0].downloadUrl
  const mail = await createBatchPdf(renderList).then(content => sendEmail(
    renderList[0], [{ filename: pdfFilename, content }], createdTickets.map(t => t.ticketNumber),
  )).catch(() => ({ ok: false }))
  await sql`update tickets set email_status=${mail.ok ? 'sent' : 'failed'} where order_id=${order.id}`
  return {
    emailSent: mail.ok,
    duplicate: false,
    ticketNumber: createdTickets[0].ticketNumber,
    qrToken: createdTickets[0].qrToken,
    downloadUrl: bundleDownloadUrl,
    bundleDownloadUrl,
    tickets: createdTickets.map(({ ticketNumber: tn, qrToken: qt, downloadUrl: du }) => ({
      ticketNumber: tn,
      qrToken: qt,
      downloadUrl: du,
    })),
  }
}

function parseScannedCode(raw: string): { ticketNumber: string | null; qrToken: string | null } {
  const trimmed = String(raw || '').trim()
  if (!trimmed) return { ticketNumber: null, qrToken: null }
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed)
      return {
        ticketNumber: parsed.ticketNumber || null,
        qrToken: parsed.qrToken || null,
      }
    } catch {
      // fall through
    }
  }
  if (/^INF-\d{4}-[A-Z0-9]+$/i.test(trimmed)) {
    return { ticketNumber: trimmed.toUpperCase(), qrToken: trimmed }
  }
  return { ticketNumber: trimmed, qrToken: trimmed }
}

export default async function api(request: Request): Promise<Response> {
  const url = new URL(request.url)
  if (request.method === 'OPTIONS') return new Response(null, { headers: CORS_HEADERS })
  if (url.pathname === '/health') return json({ ok: true, service: 'inferno-api' })

  await ensureSchema()

  const walletFile = url.pathname === '/customer/download' || url.pathname === '/customer/qr'
  if (url.pathname.startsWith('/customer/') && !walletFile) return customerApi(sql, request, url.pathname, smtpTransport, emailFrom())

  if (url.pathname === '/admin/login' && request.method === 'POST') {
    const input = await body(request)
    const rows = await sql`select * from admin_credentials where id=1 limit 1`
    const account = rows[0]
    if (!account) return json({ error: 'Admin account is not configured' }, 503)
    if (account.locked_until && new Date(account.locked_until).getTime() > Date.now()) return json({ error: 'Account locked. Try again in 15 minutes.' }, 423)
    if (input.loginId !== account.login_id || !passwordMatches(input.password || '', account.password_hash)) {
      const attempts = Number(account.failed_attempts || 0) + 1
      await sql`update admin_credentials set failed_attempts=${attempts >= 8 ? 0 : attempts}, locked_until=${attempts >= 8 ? new Date(Date.now() + 15 * 60 * 1000) : null} where id=1`
      return json({ error: attempts >= 8 ? 'Account locked. Try again in 15 minutes.' : 'Invalid admin credentials', attemptsRemaining: Math.max(0, 8 - attempts) }, attempts >= 8 ? 423 : 401)
    }
    await sql`update admin_credentials set failed_attempts=0, locked_until=null where id=1`
    return json({ token: makeToken('admin', account.login_id), role: 'admin' })
  }

  if (url.pathname === '/staff/login' && request.method === 'POST') {
    const input = await body(request)
    const rows = await sql`
      select * from staff_users
      where login_id=${input.loginId} and role='staff' and active=true
      limit 1`
    const account = rows[0]
    if (!account) return json({ error: 'Invalid staff credentials' }, 401)
    if (account.locked_until && new Date(account.locked_until).getTime() > Date.now()) return json({ error: 'Account locked. Try again in 15 minutes.' }, 423)
    if (!account.password_hash || !passwordMatches(input.password || '', account.password_hash)) {
      const attempts = Number(account.failed_attempts || 0) + 1
      await sql`update staff_users set failed_attempts=${attempts >= 8 ? 0 : attempts}, locked_until=${attempts >= 8 ? new Date(Date.now() + 15 * 60 * 1000) : null} where id=${account.id}`
      return json({ error: attempts >= 8 ? 'Account locked. Try again in 15 minutes.' : 'Invalid staff credentials', attemptsRemaining: Math.max(0, 8 - attempts) }, attempts >= 8 ? 423 : 401)
    }
    await sql`update staff_users set failed_attempts=0, locked_until=null where id=${account.id}`
    return json({ token: makeToken('staff', 'account:' + account.id), role: 'staff', name: account.display_name || account.login_id, can_view_guests: Boolean(account.can_view_guests) })
  }

  if (url.pathname === '/admin/payments') {
    if (!(await authorized(request, ['admin']))) return json({ error: 'Admin sign-in required' }, 401)
    const options = profileOptions()
    if (request.method === 'GET') return json({ ...await paymentSettings(), options })
    if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
    const input = await body(request)
    if (!isProfile(input?.profile) || !Number.isSafeInteger(input.revision) || input.confirm !== input.profile) {
      return json({ error: 'Confirm the selected gateway and mode.' }, 400)
    }
    if (paymentKeys(input.profile).issue) return json({ error: 'Gateway settings are incomplete.' }, 422)
    const feeEnabled = input.processingFeeEnabled !== false
    const feeRate = Number(input.processingFeeRate)
    if (!Number.isFinite(feeRate) || feeRate < 0 || feeRate > 20) return json({ error: 'Processing fee must be between 0% and 20%.' }, 400)
    const [row] = await sql`update inferno_payment_settings
      set profile=${input.profile}, processing_fee_enabled=${feeEnabled}, processing_fee_rate=${feeRate}, revision=revision+1, changed_at=now()
      where id=1 and revision=${input.revision}
      returning profile, revision, changed_at, processing_fee_enabled, processing_fee_rate`
    if (!row) return json({ error: 'Another admin changed checkout. Refresh and confirm the new selection.' }, 409)
    return json({ profile: row.profile, revision: Number(row.revision), changedAt: row.changed_at, processingFeeEnabled: Boolean(row.processing_fee_enabled), processingFeeRate: Number(row.processing_fee_rate), options })
  }

  if (url.pathname === '/payments/status' && request.method === 'GET') {
    const { profile, revision, processingFeeEnabled, processingFeeRate } = await paymentSettings()
    const gateway = paymentKeys(profile)
    return json({ profile, revision, ready: !gateway.issue, processingFeeEnabled, processingFeeRate })
  }

  if (url.pathname === '/admin/overview' && request.method === 'GET') {
    if (!(await authorized(request, ['admin']))) return json({ error: 'Unauthorized' }, 401)
    try {
      await syncSanityEventAndTickets()
    } catch {
      return json({ error: 'Sanity ticket data is temporarily unavailable.' }, 503)
    }
    // Orders from before the December 20 test reset have no gateway profile.
    // Keep pre-reset checkouts in history unless they have a valid pass again.
    const historical = `(o.payment_profile is null
      and o.created_at < timestamptz '2026-12-20 00:00:00+00'
      and not exists (select 1 from tickets existing where existing.order_id=o.id))`
    const current = `coalesce(o.payment_profile,'') not like '%:test'
      and o.status <> 'test_paid' and not ${historical}`
    const historyView = url.searchParams.get('view') === 'history'
    const [summaryRow] = await sql.query(`
      select
        count(*)::int as total_orders,
        count(*) filter (where status='paid')::int as paid_orders,
        count(*) filter (where status='created')::int as pending_orders,
        coalesce(sum(amount_paise) filter (where status='paid'), 0)::bigint as total_revenue_paise
      from orders o where ${current}`)
    const [ticketRow] = await sql`
      select
        count(*)::int as total_tickets,
        count(*) filter (where checked_in=true)::int as checked_in_count
      from tickets`
    const ticketTypes = await sql`
      select id, name, price_paise, inventory, sold, benefits, active
      from ticket_types
      order by price_paise asc`
    const orders = await sql.query(`
      select
        o.id, o.status, o.payment_profile,
        o.customer_name, o.email, o.mobile, o.city, o.gender, o.custom_fields,
        o.amount_paise, o.quantity, o.created_at, o.paid_at,
        tt.name as ticket_type,
        t.ticket_number, t.qr_token, t.checked_in, t.checked_in_at, t.email_status
      from orders o
      left join ticket_types tt on tt.id = o.ticket_type_id
      left join tickets t on t.order_id = o.id
      where ${historyView ? historical : current}
      order by o.created_at desc, t.ticket_number
      limit 150`)
    const staff = await sql`
      select id, login_id, display_name, email, role, active, created_at
      from staff_users
      where role='staff'
      order by created_at desc`
    return json({
      summary: {
        totalOrders: summaryRow?.total_orders || 0,
        paidOrders: summaryRow?.paid_orders || 0,
        pendingOrders: summaryRow?.pending_orders || 0,
        totalRevenuePaise: Number(summaryRow?.total_revenue_paise || 0),
        totalTickets: ticketRow?.total_tickets || 0,
        checkedInCount: ticketRow?.checked_in_count || 0,
        activeStaffCount: staff.filter((s: any) => s.active).length,
      },
      ticketTypes,
      orderView: historyView ? 'history' : 'current',
      orders,
      staff,
    })
  }

  if (url.pathname === '/admin/recover' && request.method === 'POST') {
    if (!(await authorized(request, ['admin']))) return json({ error: 'Unauthorized' }, 401)
    const { id } = await body(request)
    const [order] = await sql`select * from orders where id::text=${String(id)}
      and status in ('paid','payment_review') and coalesce(payment_profile,'') not like '%:test'`
    if (!order) return json({ error: 'No confirmed payment found' }, 404)
    const result = await fulfillPaidOrder(order.razorpay_order_id, null)
    if ('status' in result && result.status === 'payment_review') {
      return json({ error: 'No capacity. Please review this payment with the organiser.' }, 409)
    }
    if ('duplicate' in result && result.duplicate) {
      const claimed = await sql`update tickets set email_status='sending' where order_id=${order.id}
        and (email_status='failed' or (email_status='pending' and created_at < now()-interval '5 minutes'))
        returning id`
      if (!claimed.length) return json({ error: 'Delivery already completed or in progress.' }, 409)
      const delivery = await deliverPasses(order)
      return json({ emailSent: delivery.emailSent })
    }
    return json({ emailSent: 'emailSent' in result && result.emailSent })
  }

  if (url.pathname === '/admin/staff' && request.method === 'GET') {
    if (!(await authorized(request, ['admin']))) return json({ error: 'Unauthorized' }, 401)
    return json(
      await sql`select id,login_id,display_name,email,role,active,can_view_guests,created_at from staff_users where role='staff' order by created_at desc`,
    )
  }

  if (url.pathname === '/admin/staff' && request.method === 'POST') {
    if (!(await authorized(request, ['admin']))) return json({ error: 'Unauthorized' }, 401)
    const input = await body(request)
    if (!input.loginId || !input.password) return json({ error: 'loginId and password are required' }, 400)
    const rows = await sql`
      insert into staff_users (email,login_id,display_name,password_hash,role)
      values (${input.email || input.loginId},${input.loginId},${input.displayName || input.loginId},${passwordHash(input.password)},'staff')
      returning id,login_id,display_name,email,role,active`
    return json(rows[0], 201)
  }

  if (url.pathname === '/admin/staff/remove' && request.method === 'POST') {
    if (!(await authorized(request, ['admin']))) return json({ error: 'Unauthorized' }, 401)
    const { id, confirm } = await body(request)
    if (!id || typeof id !== 'string' || confirm !== id) {
      return json({ error: 'Confirm the selected staff account.' }, 400)
    }
    const [removed] = await sql`delete from staff_users where id::text=${id} and role='staff' returning id`
    return removed ? json({ ok: true }) : json({ error: 'Staff account not found' }, 404)
  }

  if (url.pathname === '/admin/staff/toggle' && request.method === 'POST') {
    if (!(await authorized(request, ['admin']))) return json({ error: 'Unauthorized' }, 401)
    const input = await body(request)
    if (!input.id) return json({ error: 'Staff id is required' }, 400)
    const rows = await sql`
      update staff_users
      set active = ${Boolean(input.active)}
      where id=${input.id} and role='staff'
      returning id,login_id,display_name,email,role,active`
    if (!rows[0]) return json({ error: 'Staff account not found' }, 404)
    return json(rows[0])
  }

  if (url.pathname === '/admin/staff/guest-access' && request.method === 'POST') {
    if (!(await authorized(request, ['admin']))) return json({ error: 'Unauthorized' }, 401)
    const input = await body(request)
    if (!input.id) return json({ error: 'Staff id is required' }, 400)
    const rows = await sql`update staff_users set can_view_guests=${Boolean(input.canViewGuests)} where id=${input.id} and role='staff' returning id,login_id,display_name,email,role,active,can_view_guests`
    if (!rows[0]) return json({ error: 'Staff account not found' }, 404)
    return json(rows[0])
  }

  if (url.pathname === '/admin/password/reset' && request.method === 'POST') {
    if (!(await authorized(request, ['admin']))) return json({ error: 'Unauthorized' }, 401)
    const input = await body(request)
    if (!input.password || String(input.password).length < 10) return json({ error: 'Password must be at least 10 characters' }, 400)
    await sql`update admin_credentials set password_hash=${passwordHash(String(input.password))}, failed_attempts=0, locked_until=null where id=1`
    return json({ ok: true })
  }

  if (url.pathname === '/events' && request.method === 'GET') {
    try {
      await syncSanityEventAndTickets()
    } catch {
      return json({ error: 'Could not load current event and ticket settings from Sanity' }, 503)
    }
    return json(
      await sql`
        select e.*, coalesce(json_agg(to_jsonb(t) || jsonb_build_object('held',
          (select coalesce(sum(quantity),0) from orders where ticket_type_id=t.id and status='created' and hold_until>now()))
          order by t.sort_order, t.price_paise) filter (where t.id is not null and t.active),'[]') as ticket_types
        from events e
        left join ticket_types t on t.event_id=e.id
        where e.published=true
        group by e.id
        order by e.date`,
    )
  }

  if (url.pathname === '/orders' && request.method === 'POST') {
    const input = await body(request)
    const { profile, revision } = await paymentSettings()
    const gateway = paymentKeys(profile)
    if (gateway.issue) return json({ error: 'Checkout is temporarily unavailable.' }, 503)
    if ((input.paymentRevision != null && input.paymentRevision !== revision) ||
        (input.paymentProfile != null && input.paymentProfile !== profile)) {
      return json({ code: 'GATEWAY_CHANGED', error: 'Checkout changed. Review the payment option before submitting again.' }, 409)
    }
    if (gateway.mode === 'test' && (input.paymentProfile !== profile || !(await authorized(request, ['admin'])))) {
      return json({ error: 'Public bookings are paused for testing.' }, 403)
    }
    if (!input.name || !input.email || !input.mobile) {
      return json({ error: 'Name, email, and mobile are required' }, 400)
    }
    const email = normalizeEmail(input.email)
    if (!email) return json({ error: 'Enter a valid email address' }, 400)
    const verifiedEmail = await customerEmail(sql, request)
    if (!verifiedEmail || verifiedEmail !== email) {
      return json({ code: 'EMAIL_REQUIRED', error: 'Please verify your email address before payment.' }, 401)
    }
    let cms: { event: CmsEvent; eventId: string }
    try {
      cms = await syncSanityEventAndTickets()
    } catch {
      return json({ error: 'Ticket prices are temporarily unavailable. Please try again.' }, 503)
    }
    const { event, eventId } = cms
    const clock = eventClock(event)
    if (clock.closed) return json({ error: 'Online booking has closed for this event.' }, 409)
    const saleStatus = event.saleStatus || 'open'
    if (saleStatus !== 'open') {
      return json({ error: saleStatus === 'coming_soon' ? 'Ticket sales have not opened yet' : 'Ticket sales are closed' }, 409)
    }

    const maxQuantity = Math.max(1, Math.min(20, Math.floor(Number(event.checkoutForm?.maxQuantity) || 5)))
    const requestedQty = Number(input.quantity ?? 1)
    if (!Number.isInteger(requestedQty) || requestedQty < 1 || requestedQty > maxQuantity) {
      return json({ error: `Choose between 1 and ${maxQuantity} tickets` }, 400)
    }
    const qty = requestedQty
    const form = event.checkoutForm || {}
    const mobile = String(input.mobile).replace(/\D/g, '')
    if (!/^[6-9]\d{9}$/.test(mobile)) return json({ error: 'Enter a valid mobile number' }, 400)
    if (form.showCity !== false && form.requireCity !== false && !String(input.city || '').trim()) {
      return json({ error: 'City is required' }, 400)
    }
    if (form.showGender !== false && form.requireGender !== false && !String(input.gender || '').trim()) {
      return json({ error: 'Gender is required' }, 400)
    }
    const dateOfBirth = String(input.dateOfBirth || '').trim()
    if (form.showDob !== false && form.requireDob !== false && !dateOfBirth) {
      return json({ error: 'Date of birth is required' }, 400)
    }
    if (form.showDob !== false && dateOfBirth) {
      const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateOfBirth)
      if (!match) return json({ error: 'Enter a valid date of birth' }, 400)
      const [, yearValue, monthValue, dayValue] = match
      const birthYear = Number(yearValue)
      const birthMonth = Number(monthValue)
      const birthDay = Number(dayValue)
      const birth = new Date(Date.UTC(birthYear, birthMonth - 1, birthDay))
      if (birth.getUTCFullYear() !== birthYear || birth.getUTCMonth() !== birthMonth - 1 || birth.getUTCDate() !== birthDay) {
        return json({ error: 'Enter a valid date of birth' }, 400)
      }
      const parsedEventDate = new Date(event.date || '2026-12-31T19:00:00+05:30')
      const eventDate = Number.isNaN(parsedEventDate.getTime()) ? new Date('2026-12-31T19:00:00+05:30') : parsedEventDate
      const eventDateParts = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Kolkata', year: 'numeric', month: 'numeric', day: 'numeric',
      }).formatToParts(eventDate)
      const eventYear = Number(eventDateParts.find(part => part.type === 'year')?.value)
      const eventMonth = Number(eventDateParts.find(part => part.type === 'month')?.value)
      const eventDay = Number(eventDateParts.find(part => part.type === 'day')?.value)
      const ageAtEvent = eventYear - birthYear -
        (eventMonth < birthMonth || (eventMonth === birthMonth && eventDay < birthDay) ? 1 : 0)
      const minimumAge = Math.max(0, Math.floor(Number(form.minAge) || 0))
      if (minimumAge && ageAtEvent < minimumAge) return json({ error: `Entry is restricted to guests aged ${minimumAge}+ on event night` }, 400)
    }
    const customFields = input.customFields && typeof input.customFields === 'object' && !Array.isArray(input.customFields)
      ? input.customFields as Record<string, unknown>
      : {}
    for (const field of form.customFields || []) {
      if (field.required && !String(customFields[field.key] || '').trim()) {
        return json({ error: `${field.label || 'This field'} is required` }, 400)
      }
    }
    const requestedId = String(input.ticketTypeId || '')
    const requestedName = String(input.ticketTypeName || '').trim()
    const tier = event.ticketTypes?.find(t => t.active !== false && t.tierCode === requestedId)
    const type = await sql`
      select * from ticket_types
      where event_id=${eventId} and active=true and
        (id::text=${requestedId} or sanity_id=${tier?._id || requestedId}
        or (${!requestedId} and lower(name)=lower(${requestedName})))
      limit 1`
    const product = event.ticketTypes?.find(t => t.active !== false && t._id === type[0]?.sanity_id)
    if (!type[0] || !product) return json({ error: 'Ticket type unavailable' }, 400)
    if (Number(type[0].sold) + qty > Number(type[0].inventory)) {
      return json({ error: `${type[0].name} does not have enough passes remaining` }, 409)
    }

    const unitPrice = Number(type[0].price_paise)
    if (input.expectedPrice != null && input.expectedPrice !== unitPrice)
      return json({ error: 'The price changed. Refresh the ticket list before booking.' }, 409)
    const baseAmount = unitPrice * qty
    const feeSettings = await paymentSettings()
    const processingFee = feeSettings.processingFeeEnabled
      ? Math.round(baseAmount * feeSettings.processingFeeRate / 100)
      : 0
    const amount = baseAmount + processingFee
    if (!Number.isSafeInteger(amount) || amount <= 0) return json({ error: 'Invalid ticket amount' }, 503)
    const eventSnapshot = {
      title: event.title,
      brandName: event.siteSettings?.brandName,
      organizerName: event.siteSettings?.organizerName,
      editionSubtitle: event.editionSubtitle,
      tagline: event.tagline,
      date: event.date,
      timeLabel: event.timeLabel,
      venue: event.venue,
      neighborhood: event.neighborhood,
      city: event.city,
      address: event.address,
      posterUrl: event.posterAssetUrl || event.posterUrl,
      mapsUrl: event.mapsUrl,
      ageRestriction: event.ageRestriction,
      contactPhone: event.siteSettings?.contactPhone,
      instagramHandle: event.siteSettings?.instagramHandle,
    }
    const ticketSnapshot = {
      sanityId: type[0].sanity_id,
      passesPerUnit: product.tierCode === 'vvip' ? 6 : 1,
      name: type[0].name,
      badge: type[0].badge,
      pricePaise: unitPrice,
      baseAmountPaise: baseAmount,
      processingFeePaise: processingFee,
      benefits: String(type[0].benefits || '').split(' · ').filter(Boolean),
    }
    const useCashfree = gateway.provider === 'cashfree'
    let providerOrderId = ''
    let paymentSessionId = ''
    let order: any
    if (useCashfree) {
      const orderId = `inf_${Date.now()}_${randomUUID().slice(0, 8)}`
      const cf = await fetch(`${gateway.url}/orders`, {
        method: 'POST',
        headers: {
          'x-client-id': gateway.id,
          'x-client-secret': gateway.secret,
          'x-api-version': process.env.CASHFREE_API_VERSION || '2025-01-01',
          accept: 'application/json',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          order_id: orderId,
          order_amount: amount / 100,
          order_currency: 'INR',
          customer_details: { customer_id: `inf_${randomUUID()}`, customer_name: String(input.name).trim(), customer_email: email, customer_phone: mobile },
          order_note: `${qty}x ${type[0].name}`,
          order_meta: { return_url: `${process.env.CHECKOUT_RETURN_ORIGIN || 'https://newyearinferno.in'}/tickets.html?cashfree_order_id={order_id}` },
        }),
      })
      order = await cf.json()
      if (!cf.ok || !order.order_id || !order.payment_session_id) return json({ error: order.message || 'Cashfree order creation failed' }, 502)
      providerOrderId = order.order_id
      paymentSessionId = order.payment_session_id
    } else {
      const auth = btoa(`${gateway.id}:${gateway.secret}`)
      const rp = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: { Authorization: `Basic ${auth}`, 'content-type': 'application/json' },
        body: JSON.stringify({ amount, currency: 'INR', receipt: `inf-${Date.now()}`, notes: { email, ticketType: type[0].name, quantity: String(qty) } }),
      })
      order = await rp.json()
      if (!rp.ok || !order.id) return json({ error: order.error?.description || 'Razorpay order creation failed' }, 502)
      providerOrderId = order.id
    }

    const saved = await sql`
      insert into orders (payment_profile,razorpay_order_id,status,customer_name,email,mobile,verified_email,gender,date_of_birth,city,custom_fields,event_snapshot,ticket_snapshot,amount_paise,ticket_type_id,quantity,hold_until)
      select ${profile},${providerOrderId},'created',${String(input.name).trim()},${email},${mobile},${verifiedEmail},${input.gender || null},${dateOfBirth || null},${String(input.city || '').trim()},${JSON.stringify(customFields)}::jsonb,${JSON.stringify(eventSnapshot)}::jsonb,${JSON.stringify(ticketSnapshot)}::jsonb,${amount},${type[0].id},${qty},
        case when ${gateway.mode}='live' then clock_timestamp()+interval '15 minutes' end
      where inferno_available(${type[0].id},${qty},${unitPrice},${new Date(clock.cutoff).toISOString()})
      returning id`
    if (!saved.length) return json({ error: 'Availability changed. Refresh the ticket list to check the remaining passes.' }, 409)
    return json({
      orderId: providerOrderId,
      provider: useCashfree ? 'cashfree' : 'razorpay',
      mode: gateway.mode,
      checkoutToken: useCashfree ? null : sign(`checkout.${providerOrderId}`),
      cashfreeEnv: useCashfree ? gateway.cashfreeEnv : null,
      paymentSessionId: paymentSessionId || null,
      amount,
      baseAmount,
      processingFee,
      quantity: qty,
      currency: 'INR',
      orderRecordId: saved[0].id,
      keyId: useCashfree ? null : gateway.id,
    })
  }

  if (url.pathname === '/orders/cancel' && request.method === 'POST') {
    const owner = await customerEmail(sql, request)
    const origin = request.headers.get('origin')
    if (!owner || (origin !== url.origin && origin !== 'https://newyearinferno.in'))
      return json({ error: 'Sign in to check your order.' }, 401)
    const { orderId } = await body(request)
    await sql`update orders set hold_until=null,status='cancelled'
      where razorpay_order_id=${String(orderId)} and verified_email=${owner} and status='created'`
    return json({ ok: true })
  }

  if (url.pathname === '/orders/verify' && request.method === 'POST') {
    const input = await body(request)
    const cashfree = typeof input.cashfree_order_id === 'string'
    const orderId = String((cashfree ? input.cashfree_order_id : input.razorpay_order_id) || '')
    const gateway = await orderGateway(orderId)
    if (!gateway || gateway.provider !== (cashfree ? 'cashfree' : 'razorpay')) {
      return json({ error: 'Unknown order or incorrect payment provider.' }, 400)
    }
    // Always reconcile a valid payment, including a return after the browser session expires.
    const paymentResult = async (paymentId: string | null) => {
      const result = await completePayment(orderId, paymentId, gateway)
      if (!(await ownsOrder(sql, request, gateway.owner, gateway.legacyMobile))) {
        // Strength Arena verifies Razorpay before redirecting to Inferno. It never needs the passes.
        if (!cashfree && request.headers.get('origin') === 'https://www.strengtharena.in') {
          return json({ ok: true, status: 'paid' })
        }
        return json({ code: 'EMAIL_REQUIRED', error: 'Sign in to My Tickets with your verified email.' }, 401)
      }
      return json({ ok: true, ...result })
    }
    if (cashfree) {
      const cf = await fetch(`${gateway.url}/orders/${encodeURIComponent(orderId)}`, {
        headers: {
          'x-client-id': gateway.id,
          'x-client-secret': gateway.secret,
          'x-api-version': process.env.CASHFREE_API_VERSION || '2025-01-01',
          accept: 'application/json',
        },
      })
      const order = await cf.json()
      if (!cf.ok || order.order_id !== orderId || order.order_status !== 'PAID' ||
        order.order_currency !== 'INR' || Math.round(Number(order.order_amount) * 100) !== gateway.amount) {
        return json({ error: 'Cashfree payment is not confirmed yet' }, 409)
      }
      return paymentResult(null)
    }
    const paymentId = String(input.razorpay_payment_id || '')
    if (!paymentId || !signatureMatches(gateway.secret, `${orderId}|${paymentId}`, input.razorpay_signature)) {
      return json({ error: 'Invalid payment signature' }, 401)
    }
    return paymentResult(paymentId)
  }

  if (url.pathname === '/orders/checkout-session' && request.method === 'GET') {
    const orderId = url.searchParams.get('orderId') || ''
    const token = url.searchParams.get('token') || ''
    if (!orderId || !signatureMatches(process.env.ADMIN_TOKEN_SECRET || '', `checkout.${orderId}`, token)) {
      return json({ error: 'Invalid checkout session' }, 401)
    }
    const rows = await sql`
      select o.status,(o.hold_until<=now()) as expired,o.razorpay_order_id,o.amount_paise,o.quantity,o.customer_name,o.email,o.mobile,o.ticket_snapshot,o.event_snapshot
      from orders o where o.razorpay_order_id=${orderId} limit 1`
    if (!rows[0]) return json({ error: 'Checkout session not found' }, 404)
    if (['paid', 'test_paid'].includes(rows[0].status)) return json({ status: 'paid', orderId })
    const gateway = await orderGateway(orderId)
    if (rows[0].status !== 'created' || rows[0].expired)
      return json({ error: 'Checkout closed. Return to the ticket page to start again.' }, 409)
    if (!gateway || gateway.provider !== 'razorpay') return json({ error: 'Checkout unavailable' }, 409)
    return json({
      status: rows[0].status,
      orderId,
      keyId: gateway.id,
      mode: gateway.mode,
      amount: Number(rows[0].amount_paise),
      currency: 'INR',
      quantity: Number(rows[0].quantity),
      customerName: rows[0].customer_name,
      email: rows[0].email,
      mobile: rows[0].mobile,
      ticketName: rows[0].ticket_snapshot?.name || 'New Year Inferno ticket',
      eventTitle: rows[0].event_snapshot?.title || 'NEW YEAR INFERNO',
      eventDate: rows[0].event_snapshot?.date || '31 December 2026',
      venue: rows[0].event_snapshot?.venue || 'Banashankari Layout, Davangere',
    })
  }

  if (['/webhooks/razorpay', '/webhooks/cashfree'].includes(url.pathname) && request.method === 'POST') {
    const cashfree = url.pathname.endsWith('/cashfree')
    const raw = await request.text()
    let event
    try { event = JSON.parse(raw) } catch { return json({ error: 'Invalid notification' }, 400) }
    const payment = cashfree ? event?.data?.payment : event?.payload?.payment?.entity
    const order = cashfree ? event?.data?.order : event?.payload?.order?.entity
    const orderId = cashfree ? order?.order_id || event?.data?.order_id : payment?.order_id || order?.id
    if (typeof orderId !== 'string' || !orderId) return json({ ok: true, ignored: true })
    const gateway = await orderGateway(orderId)
    const timestamp = request.headers.get('x-webhook-timestamp')
    if (!gateway || gateway.provider !== (cashfree ? 'cashfree' : 'razorpay') ||
      (cashfree && !timestamp) || !signatureMatches(
        gateway.webhook, cashfree ? timestamp + raw : raw,
        request.headers.get(cashfree ? 'x-webhook-signature' : 'x-razorpay-signature'),
        cashfree ? 'base64' : 'hex',
      )) return json({ error: 'Invalid signature' }, 401)
    const paid = cashfree
      ? (payment?.payment_status || event.data?.payment_status) === 'SUCCESS'
      : ['payment.captured', 'order.paid'].includes(event.event)
    if (!paid) return json({ ok: true, ignored: true })
    const amount = cashfree ? Math.round(Number(order?.order_amount) * 100) : Number(payment?.amount ?? order?.amount)
    const currency = cashfree ? order?.order_currency : payment?.currency ?? order?.currency
    if (amount !== gateway.amount || currency !== 'INR') return json({ error: 'Unexpected amount or currency' }, 400)
    const paymentId = cashfree ? payment?.cf_payment_id || event.data?.cf_payment_id : payment?.id
    const result = await completePayment(orderId, paymentId ? String(paymentId) : null, gateway)
    return json(gateway.owner || gateway.legacyMobile ? { ok: true } : { ok: true, ...result })
  }

  if (url.pathname === '/orders/status' && request.method === 'GET') {
    const orderId = url.searchParams.get('orderId')
    if (!orderId) return json({ error: 'orderId is required' }, 400)
    const readOrder = () => sql`
      select o.status,o.quantity,o.ticket_snapshot,o.verified_email,o.verified_mobile,o.razorpay_order_id,t.ticket_number,t.qr_token
      from orders o
      left join tickets t on t.order_id=o.id
      where o.razorpay_order_id=${orderId}
      order by t.table_slot,t.created_at asc,t.ticket_number`
    let rows = await readOrder()
    if (!rows[0]) return json({ error: 'Order not found' }, 404)
    if (!(await ownsOrder(sql, request, rows[0].verified_email, rows[0].verified_mobile))) {
      return json({ code: 'EMAIL_REQUIRED', error: 'Sign in to My Tickets with your verified email.' }, 401)
    }
    if (rows[0].status === 'paid' && rows.filter(t => t.ticket_number).length < expectedPasses(rows[0])) {
      await fulfillPaidOrder(orderId,null)
      rows = await readOrder()
    }
    const tickets = rows
      .filter((r: any) => r.ticket_number && r.qr_token)
      .map((r: any) => ({
        ticketNumber: r.ticket_number,
        qrToken: r.qr_token,
        downloadUrl: `/tickets/download?ticketNumber=${encodeURIComponent(r.ticket_number)}&token=${encodeURIComponent(r.qr_token)}`,
      }))
    const bundleDownloadUrl =
      tickets.length > 1
        ? `/tickets/download?orderId=${encodeURIComponent(orderId)}&token=${encodeURIComponent(tickets[0].qrToken)}`
        : tickets[0]?.downloadUrl || null
    return json({
      status: rows[0].status,
      ticketNumber: tickets[0]?.ticketNumber || null,
      downloadUrl: bundleDownloadUrl,
      bundleDownloadUrl,
      tickets,
    })
  }

  if ((walletFile || url.pathname === '/tickets/download') && request.method === 'GET') {
    const number = url.searchParams.get('ticketNumber')
    const orderIdParam = url.searchParams.get('orderId')
    const token = url.searchParams.get('token')
    const inline = url.searchParams.get('inline') === '1'
    const owner = walletFile ? await customerEmail(sql, request) : null
    if (walletFile && !owner) return json({ error: 'Please sign in again.' }, 401)
    if (walletFile ? !number || orderIdParam : !token || (!number && !orderIdParam)) {
      return new Response('Missing ticket credentials', { status: 400 })
    }

    let rows: any[] = []
    if (orderIdParam) {
      const authMatch = await sql`
        select o.id
        from orders o
        join tickets t on t.order_id = o.id
        where o.razorpay_order_id=${orderIdParam} and t.qr_token=${token} and o.status='paid'
        limit 1`
      if (!authMatch[0]) return new Response('Ticket bundle not found', { status: 404 })
      rows = await sql`
        select t.ticket_number,t.qr_token,t.table_slot,o.id as order_id,o.customer_name,o.email,o.mobile,o.city,o.event_snapshot,o.ticket_snapshot,tt.name as ticket_type,tt.badge,tt.benefits
        from tickets t
        join orders o on o.id=t.order_id
        join ticket_types tt on tt.id=o.ticket_type_id
        where o.id=${authMatch[0].id} and o.status='paid'
        order by t.table_slot,t.created_at asc`
    } else {
      rows = await sql`
        select t.ticket_number,t.qr_token,t.table_slot,o.id as order_id,o.customer_name,o.email,o.mobile,o.city,o.event_snapshot,o.ticket_snapshot,tt.name as ticket_type,tt.badge,tt.benefits
        from tickets t
        join orders o on o.id=t.order_id
        join ticket_types tt on tt.id=o.ticket_type_id
        where t.ticket_number=${number} and o.status='paid' and
          ((${walletFile} and o.verified_email=${owner} and o.payment_profile in ('cashfree:live','razorpay:live'))
            or (not ${walletFile} and t.qr_token=${token}))
        limit 1`
    }
    if (!rows[0]) return new Response('Ticket not found', { status: 404 })

    if (url.pathname === '/customer/qr') {
      const svg = await QRCode.toString(rows[0].qr_token, { type: 'svg', margin: 4, width: 320 })
      return new Response(svg, { headers: { 'content-type': 'image/svg+xml', 'cache-control': 'private, no-store',
        'cross-origin-resource-policy': 'same-origin', 'content-security-policy': "default-src 'none'; sandbox" } })
    }

    const renderList: TicketRenderData[] = rows.map(row => {
      const eventSnapshot = asRecord(row.event_snapshot) as TicketEventSnapshot
      const ticketSnapshot = asRecord(row.ticket_snapshot)
      return {
        number: row.ticket_number,
        qrToken: row.qr_token,
        name: row.customer_name,
        email: row.email,
        mobile: row.mobile,
        city: row.city,
        type: String(ticketSnapshot.name || row.ticket_type),
        tableLabel: tableLabel(row.order_id, row.table_slot),
        badge: String(ticketSnapshot.badge || row.badge || ''),
        benefits: Array.isArray(ticketSnapshot.benefits)
          ? ticketSnapshot.benefits
          : String(row.benefits || '').split(' · ').filter(Boolean),
        event: eventSnapshot,
      }
    })

    const pdf = await createBatchPdf(renderList)
    const filename =
      renderList.length > 1
        ? `${renderList[0].number}-all-${renderList.length}-passes.pdf`
        : `${renderList[0].number}.pdf`
    const pdfBody = new ArrayBuffer(pdf.byteLength)
    new Uint8Array(pdfBody).set(pdf)
    return new Response(pdfBody, {
      headers: {
        'content-type': 'application/pdf',
        'content-disposition': `${inline ? 'inline' : 'attachment'}; filename="${filename}"`,
        'cache-control': 'private, no-store',
        ...CORS_HEADERS,
      },
    })
  }

  if (url.pathname === '/tickets' && request.method === 'GET') {
    if (!(await authorized(request, ['admin', 'staff'])) || (!(await authorized(request, ['admin'])) && !(await staffCanViewGuests(request)))) return json({ error: 'Unauthorized' }, 401)
    return json(
      await sql`
        select t.ticket_number,t.qr_token,t.checked_in,t.checked_in_at,o.customer_name,o.email,o.mobile,o.city,o.custom_fields,o.amount_paise,tt.name as ticket_type
        from tickets t
        join orders o on o.id=t.order_id
        join ticket_types tt on tt.id=o.ticket_type_id
        where o.status='paid'
        order by t.created_at desc`,
    )
  }

  if (url.pathname === '/tickets/validate' && request.method === 'POST') {
    if (!(await authorized(request, ['admin', 'staff']))) return json({ error: 'Unauthorized' }, 401)
    const staffScan = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '')?.startsWith('staff.') === true
    const staffCanSeeGuestDetails = staffScan && await staffCanViewGuests(request)
    const input = await body(request)
    const parsed = parseScannedCode(input.code || input.qrToken || input.ticketNumber || '')
    if (!parsed.ticketNumber && !parsed.qrToken) {
      return json({ error: 'Enter or scan a valid ticket number or QR code' }, 400)
    }
    const rows = await sql`
      select t.*,o.customer_name,o.email,o.mobile,o.city,o.custom_fields,o.status as order_status,tt.name as ticket_type
      from tickets t
      join orders o on o.id=t.order_id
      join ticket_types tt on tt.id=o.ticket_type_id
      where (t.ticket_number=${parsed.ticketNumber} or t.qr_token=${parsed.qrToken})
        and o.status='paid'
      limit 1`
    if (!rows[0]) return json({ error: 'Ticket not found or unpaid' }, 404)

    if (rows[0].table_slot) rows[0].ticket_type += ' · ' + tableLabel(rows[0].order_id, rows[0].table_slot)
    if (rows[0].checked_in) {
      return json(staffScan && !staffCanSeeGuestDetails
        ? { ticket_number: rows[0].ticket_number, ticket_type: rows[0].ticket_type, checked_in: true, already_checked_in: true, checked_in_at: rows[0].checked_in_at }
        : { ...rows[0], already_checked_in: true, checked_in: true })
    }
    const [updated] = await sql`
      update tickets
      set checked_in=true, checked_in_at=now()
      where id=${rows[0].id} and not checked_in
      returning checked_in_at`
    if (!updated) {
      const [first] = await sql`select checked_in_at from tickets where id=${rows[0].id}`
      return json({ ...rows[0], checked_in_at: first?.checked_in_at, already_checked_in: true, checked_in: true })
    }
    if (staffScan && !staffCanSeeGuestDetails) {
      return json({
        ticket_number: rows[0].ticket_number,
        ticket_type: rows[0].ticket_type,
        checked_in: true,
        already_checked_in: false,
        checked_in_at: updated?.checked_in_at || new Date().toISOString(),
      })
    }
    return json({
      ...rows[0],
      already_checked_in: false,
      checked_in: true,
      checked_in_at: updated?.checked_in_at || new Date().toISOString(),
    })
  }

  if (url.pathname === '/admin/tickets/reverse' && request.method === 'POST') {
    if (!(await authorized(request, ['admin']))) return json({ error: 'Unauthorized' }, 401)
    const input = await body(request)
    if (!input.ticketNumber) return json({ error: 'Ticket number is required' }, 400)
    const rows = await sql`update tickets set checked_in=false, checked_in_at=null where ticket_number=${input.ticketNumber} returning ticket_number,checked_in,checked_in_at`
    if (!rows[0]) return json({ error: 'Ticket not found' }, 404)
    return json({ ok: true, ...rows[0] })
  }

  if (url.pathname === '/contact' && request.method === 'POST') {
    const input = await body(request)
    if (input.website) return json({ ok: true })
    if (!input.name || !input.message || String(input.message).trim().length < 5) {
      return json({ error: 'Name and message are required' }, 400)
    }
    if (!smtpTransport || !emailFrom()) return json({ error: 'Email service is not configured' }, 503)
    const name = String(input.name).trim().slice(0, 100)
    const senderEmail = normalizeEmail(input.email)
    if (!senderEmail) return json({ error: 'Enter an email address for replies.' }, 400)
    const subject = String(input.subject || 'General').replace(/[\r\n]+/g, ' ').slice(0, 120)
    const message = String(input.message).trim().slice(0, 4000)
    const replyTo = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(senderEmail) ? senderEmail : undefined
    const text = `From: ${name}${replyTo ? ` <${replyTo}>` : ''}\nSubject: ${subject}\n\n${message}`
    const html = `<div style="background:#0e0805;color:#f4e9d2;padding:32px;font:15px/1.6 Arial,sans-serif"><div style="max-width:600px;margin:auto;border:1px solid #d4a55b;padding:28px"><p style="color:#d4a55b;letter-spacing:.16em">NEW YEAR INFERNO · CONTACT</p><h1 style="color:#f2d9a1">${escapeHtml(subject)}</h1><p><strong>From:</strong> ${escapeHtml(name)}${replyTo ? ` &lt;${escapeHtml(replyTo)}&gt;` : ''}</p><div style="white-space:pre-wrap">${escapeHtml(message)}</div></div></div>`
    try {
      await smtpTransport.sendMail({
        from: { name: 'NEW YEAR INFERNO', address: emailFrom() },
        to: process.env.SMTP_TO || emailFrom(),
        replyTo,
        subject: `NEW YEAR INFERNO Inquiry · ${subject} · ${name}`,
        text,
        html,
        disableFileAccess: true,
        disableUrlAccess: true,
      })
    } catch {
      return json({ error: 'Could not send the message right now' }, 502)
    }
    return json({ ok: true })
  }

  return json({ error: 'Not found' }, 404)
}
