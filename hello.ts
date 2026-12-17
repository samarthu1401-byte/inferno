import { neon } from '@neondatabase/serverless'
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib'
import QRCode from 'qrcode'
import nodemailer from 'nodemailer'
import { createHmac, randomUUID, timingSafeEqual, scryptSync, randomBytes } from 'node:crypto'

const sql = neon(process.env.DATABASE_URL!)
const sanityQueryEndpoint = 'https://v8a53peq.api.sanity.io/v2025-01-01/data/query/production'
const cashfreeBaseUrl = () => (process.env.CASHFREE_ENV || 'sandbox').toLowerCase() === 'production'
  ? 'https://api.cashfree.com/pg'
  : 'https://sandbox.cashfree.com/pg'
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
      `alter table orders add column if not exists custom_fields jsonb not null default '{}'::jsonb`,
      `alter table orders add column if not exists event_snapshot jsonb not null default '{}'::jsonb`,
      `alter table orders add column if not exists ticket_snapshot jsonb not null default '{}'::jsonb`,
      `create table if not exists tickets (id uuid primary key default gen_random_uuid(), order_id uuid not null references orders(id) on delete cascade, ticket_number text unique not null, qr_token text unique not null, checked_in boolean not null default false, checked_in_at timestamptz, pdf_key text, email_status text not null default 'pending', created_at timestamptz not null default now())`,
      `create table if not exists staff_users (id uuid primary key default gen_random_uuid(), email text unique not null, role text not null check (role in ('admin','staff')), active boolean not null default true, created_at timestamptz not null default now())`,
      `alter table staff_users add column if not exists login_id text unique`,
      `alter table staff_users add column if not exists display_name text`,
      `alter table staff_users add column if not exists password_hash text`,
        `alter table staff_users add column if not exists failed_attempts integer not null default 0`,
        `alter table staff_users add column if not exists locked_until timestamptz`,
        `create table if not exists admin_credentials (id integer primary key default 1, login_id text unique not null, password_hash text not null, failed_attempts integer not null default 0, locked_until timestamptz)`,
      `alter table orders add column if not exists quantity integer not null default 1`,
      `insert into events (slug,name,date,venue,description) values ('new-year-inferno','NEW YEAR INFERNO – New Year’s Eve 2026','2026-12-31T19:00:00+05:30','The Mirror Room, Bengaluru','Shine. Dance. Enjoy.') on conflict (slug) do nothing`,
      `insert into ticket_types (event_id,name,price_paise,inventory,benefits) select id,'General Access',139900,500,'Dance floor access · welcome drink' from events where slug='new-year-inferno' and not exists (select 1 from ticket_types where name='General Access')`,
      `insert into ticket_types (event_id,name,price_paise,inventory,benefits) select id,'VIP Experience',189900,150,'Priority entry · premium bar access' from events where slug='new-year-inferno' and not exists (select 1 from ticket_types where name='VIP Experience')`,
    ]
    for (const statement of statements) await sql.query(statement)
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
    _id, title, editionSubtitle, tagline, date, timeLabel, venue, neighborhood, city, address, posterUrl,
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
  const venue = [event.venue, event.neighborhood, event.city].filter(Boolean).join(', ') || 'The Mirror Room, Bengaluru'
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
        set sanity_id=${ticket._id},name=${ticket.name.trim()},badge=${ticket.badge || null},sort_order=${Math.floor(Number(ticket.sortOrder) || 99)},
          price_paise=${pricePaise},inventory=${inventory},benefits=${benefits},active=${isActive}
        where id=${existing.id}`
    } else {
      await sql`
        insert into ticket_types (event_id,sanity_id,name,badge,sort_order,price_paise,inventory,benefits,active)
        values (${eventId},${ticket._id},${ticket.name.trim()},${ticket.badge || null},${Math.floor(Number(ticket.sortOrder) || 99)},${pricePaise},${inventory},${benefits},${isActive})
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
    headers: { 'content-type': 'application/json', ...CORS_HEADERS },
  })

const body = async (request: Request) => await request.json().catch(() => ({}))
const ticketNumber = () => `INF-${new Date().getFullYear()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`
const sign = (value: string) =>
  createHmac('sha256', process.env.ADMIN_TOKEN_SECRET || 'inferno-test-secret').update(value).digest('hex')
const makeToken = (role: string, subject = '') => {
    const payload = `${role}.${subject}.${Date.now() + 6 * 60 * 60 * 1000}`
  return `${payload}.${sign(payload)}`
}
const authorized = async (request: Request, roles: string[]) => {
  const token = request.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || ''
  const [role, subject, expiry, signature] = token.split('.')
  const payload = `${role}.${subject}.${expiry}`
  if (!role || !expiry || !signature || !roles.includes(role) || Number(expiry) < Date.now()) return false
  const expected = sign(payload)
  if (signature.length !== expected.length || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) return false
  if (role === 'staff') {
    const rows = await sql`select active from staff_users where login_id=${subject} and role='staff' limit 1`
    return Boolean(rows[0]?.active)
  }
  return true
}
const passwordHash = (password: string, salt = randomBytes(16).toString('hex')) =>
  `${salt}:${scryptSync(password, salt, 64).toString('hex')}`
const passwordMatches = (password: string, stored: string) => {
  const [salt, hash] = stored.split(':')
  if (!salt || !hash) return false
  const actual = scryptSync(password, salt, 64).toString('hex')
  return actual.length === hash.length && timingSafeEqual(Buffer.from(actual), Buffer.from(hash))
}

function safePdfText(value: unknown, fallback = '-'): string {
  const raw = String(value ?? fallback)
    .replace(/₹/g, 'INR ')
    .replace(/[•]/g, '·')
    .replace(/[—]/g, '-')
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return raw || fallback
}

type TicketRenderData = {
  number: string
  qrToken: string
  name: string
  email: string
  mobile?: string
  city?: string
  type: string
  badge?: string
  benefits?: string[]
  amount: number
  event?: TicketEventSnapshot
}

type TicketEventSnapshot = {
  title?: string
  brandName?: string
  organizerName?: string
  editionSubtitle?: string
  tagline?: string
  date?: string
  timeLabel?: string
  venue?: string
  neighborhood?: string
  city?: string
  address?: string
  posterUrl?: string
  ageRestriction?: string
  contactPhone?: string
  instagramHandle?: string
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

function ticketDateTime(event: TicketEventSnapshot = {}): string {
  const date = event.date ? new Date(event.date) : new Date('2026-12-31T19:00:00+05:30')
  const dateLabel = Number.isNaN(date.getTime())
    ? '31 December 2026'
    : new Intl.DateTimeFormat('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }).format(date)
  return `${dateLabel} · ${event.timeLabel || '7:00 PM onwards'}`
}

function escapeHtml(value: unknown): string {
  return safePdfText(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
}

type QrColors = {
  night: ReturnType<typeof rgb>
  bronze: ReturnType<typeof rgb>
  gold: ReturnType<typeof rgb>
  lightGold: ReturnType<typeof rgb>
  cream: ReturnType<typeof rgb>
}

function drawCreativeQr(
  page: any,
  payload: string,
  boxX: number,
  boxY: number,
  boxSize: number,
  serifBold: any,
  colors: QrColors,
) {
  const { night, bronze, gold, lightGold, cream } = colors
  const qr = QRCode.create(payload, { errorCorrectionLevel: 'H' })
  const count = qr.modules.size
  const data = qr.modules.data
  const quiet = 2.4
  const pad = 12
  const innerSize = boxSize - pad * 2
  const mod = innerSize / (count + quiet * 2)
  const originX = boxX + pad + quiet * mod
  const originY = boxY + boxSize - pad - quiet * mod // top-down origin in PDF coords

  // Decorative subtle gold corner brackets inside cream card
  const brLen = 14
  const brOff = 7
  const corners = [
    [boxX + brOff, boxY + brOff, 1, 1],
    [boxX + boxSize - brOff, boxY + brOff, -1, 1],
    [boxX + brOff, boxY + boxSize - brOff, 1, -1],
    [boxX + boxSize - brOff, boxY + boxSize - brOff, -1, -1],
  ]
  for (const [cx, cy, sx, sy] of corners) {
    page.drawLine({ start: { x: cx, y: cy }, end: { x: cx + brLen * sx, y: cy }, thickness: 1.2, color: gold })
    page.drawLine({ start: { x: cx, y: cy }, end: { x: cx, y: cy + brLen * sy }, thickness: 1.2, color: gold })
  }

  const isDark = (r: number, c: number) => {
    if (r < 0 || c < 0 || r >= count || c >= count) return false
    return Boolean(data[r * count + c])
  }

  const inFinder = (r: number, c: number) =>
    (r < 7 && c < 7) || (r < 7 && c >= count - 7) || (r >= count - 7 && c < 7)

  const centerMod = (count - 1) / 2
  const badgeRadiusMods = Math.min(2.15, count * 0.072)
  const inCenterBadge = (r: number, c: number) =>
    Math.hypot(r - centerMod, c - centerMod) <= badgeRadiusMods + 0.35

  // Data modules: organic connected espresso dots & subtle deep-roast accents (high contrast for reliable scanning)
  const dotR = mod * 0.48
  for (let r = 0; r < count; r++) {
    for (let c = 0; c < count; c++) {
      if (inFinder(r, c) || inCenterBadge(r, c) || !isDark(r, c)) continue
      const cx = originX + (c + 0.5) * mod
      const cy = originY - (r + 0.5) * mod
      const edgeAccent = ((r * 7 + c * 13) % 11 === 0) && (r < 6 || r > count - 7 || c < 6 || c > count - 7)
      const moduleColor = edgeAccent ? bronze : night

      page.drawCircle({ x: cx, y: cy, size: dotR, color: moduleColor })

      // Organic bridge between adjacent active neighbors while keeping rounded silhouette
      if (isDark(r, c + 1) && !inFinder(r, c + 1) && !inCenterBadge(r, c + 1)) {
        page.drawRectangle({
          x: cx,
          y: cy - dotR * 0.92,
          width: mod,
          height: dotR * 1.84,
          color: moduleColor,
        })
      }
      if (isDark(r + 1, c) && !inFinder(r + 1, c) && !inCenterBadge(r + 1, c)) {
        page.drawRectangle({
          x: cx - dotR * 0.92,
          y: cy - mod,
          width: dotR * 1.84,
          height: mod,
          color: moduleColor,
        })
      }
    }
  }

  // Sculpted corner Finder Eyes preserving exact 1:1:3:1:1 monochrome ratio for fast scanning
  const drawFinderEye = (startRow: number, startCol: number) => {
    const eyeLeft = originX + startCol * mod
    const eyeBottom = originY - (startRow + 7) * mod
    const eyeSize = 7 * mod
    const midX = eyeLeft + eyeSize / 2
    const midY = eyeBottom + eyeSize / 2

    // Outer 7x7 dark frame
    page.drawRectangle({
      x: eyeLeft,
      y: eyeBottom,
      width: eyeSize,
      height: eyeSize,
      color: night,
    })
    // Subtle corner-chamfer accent dots in gold at outer edge without touching 1:1:3:1:1 center lines
    for (const [dx, dy] of [
      [0, 0],
      [eyeSize, 0],
      [0, eyeSize],
      [eyeSize, eyeSize],
    ]) {
      page.drawCircle({ x: eyeLeft + dx, y: eyeBottom + dy, size: mod * 0.22, color: gold })
    }
    // Inner cream moat (5x5)
    page.drawRectangle({
      x: eyeLeft + mod,
      y: eyeBottom + mod,
      width: 5 * mod,
      height: 5 * mod,
      color: cream,
    })
    // Inner 3x3 eye core + subtle inscribed gold ring inside core (safe from edge ratio detection)
    page.drawRectangle({
      x: eyeLeft + mod * 2,
      y: eyeBottom + mod * 2,
      width: 3 * mod,
      height: 3 * mod,
      color: night,
    })
    page.drawCircle({
      x: midX,
      y: midY,
      size: 1.45 * mod,
      color: night,
    })
    page.drawCircle({
      x: midX,
      y: midY,
      size: 0.45 * mod,
      color: gold,
      opacity: 0.35,
    })
  }

  drawFinderEye(0, 0)
  drawFinderEye(0, count - 7)
  drawFinderEye(count - 7, 0)

  // Center Inferno Crest Medallion inside Level-H error-correction zone
  const badgeCx = originX + (count * mod) / 2
  const badgeCy = originY - (count * mod) / 2
  const badgePx = badgeRadiusMods * mod
  page.drawCircle({ x: badgeCx, y: badgeCy, size: badgePx + 2.2, color: cream })
  page.drawCircle({ x: badgeCx, y: badgeCy, size: badgePx, color: night, borderColor: gold, borderWidth: 1.25 })
  page.drawCircle({ x: badgeCx, y: badgeCy, size: badgePx - 2.6, borderColor: lightGold, borderWidth: 0.4 })

  const crestTop = 'NYI'
  const crestW = serifBold.widthOfTextAtSize(crestTop, 7.5)
  page.drawText(crestTop, {
    x: badgeCx - crestW / 2,
    y: badgeCy - 2.4,
    size: 7.5,
    font: serifBold,
    color: lightGold,
  })
}

type PdfFonts = {
  serifBold: any
  serifItalic: any
  sansBold: any
  sans: any
  monoBold: any
}

type PdfPalette = {
  night: ReturnType<typeof rgb>
  nightPanel: ReturnType<typeof rgb>
  nightInset: ReturnType<typeof rgb>
  gold: ReturnType<typeof rgb>
  lightGold: ReturnType<typeof rgb>
  cream: ReturnType<typeof rgb>
  muted: ReturnType<typeof rgb>
  goldHairline: ReturnType<typeof rgb>
}

function drawPassPage(
  pdf: PDFDocument,
  ticket: TicketRenderData,
  fonts: PdfFonts,
  palette: PdfPalette,
  passIndex = 0,
  passTotal = 1,
) {
  const page = pdf.addPage([595, 842])
  const { serifBold, serifItalic, sansBold, sans, monoBold } = fonts
  const { night, nightPanel, nightInset, gold, lightGold, cream, muted, goldHairline } = palette

  const event = ticket.event || {}
  const isVip = /vip/i.test(ticket.type)

  // Full page night canvas
  page.drawRectangle({ x: 0, y: 0, width: 595, height: 842, color: night })

  // Outer ambient gold frame
  page.drawRectangle({
    x: 24,
    y: 24,
    width: 547,
    height: 794,
    color: nightPanel,
    borderColor: gold,
    borderWidth: 1.5,
  })
  // Inner hairline frame
  page.drawRectangle({
    x: 32,
    y: 32,
    width: 531,
    height: 778,
    borderColor: goldHairline,
    borderWidth: 0.75,
  })

  // Corner gold accents
  for (const [cx, cy] of [
    [32, 810],
    [563, 810],
    [32, 32],
    [563, 32],
  ]) {
    page.drawCircle({ x: cx, y: cy, size: 3.5, color: lightGold })
  }

  // Top Header Band
  page.drawText(safePdfText(event.organizerName || 'SURYA GROUPS').toUpperCase() + ' PRESENTS', {
    x: 52,
    y: 772,
    size: 9,
    font: sansBold,
    color: gold,
  })
  const brandTitle = safePdfText(event.brandName || event.title || 'NEW YEAR INFERNO')
  const brandTitleSize = Math.min(30, 470 / Math.max(1, serifBold.widthOfTextAtSize(brandTitle, 30)) * 30)
  page.drawText(brandTitle, {
    x: 52,
    y: 734,
    size: brandTitleSize,
    font: serifBold,
    color: lightGold,
  })
  page.drawText(safePdfText([event.editionSubtitle, event.tagline].filter(Boolean).join('  ·  ') || "New Year's Eve 2026  ·  Shine · Dance · Enjoy"), {
    x: 52,
    y: 710,
    size: 13,
    font: serifItalic,
    color: muted,
  })

  // Tier Pill Badge (Top Right)
  const badgeW = 148
  const badgeH = 30
  const badgeX = 543 - badgeW
  const badgeY = 736
  page.drawRectangle({
    x: badgeX,
    y: badgeY,
    width: badgeW,
    height: badgeH,
    color: isVip ? gold : nightInset,
    borderColor: lightGold,
    borderWidth: 1,
  })
  const tierLabel = safePdfText(ticket.badge || ticket.type).toUpperCase()
  const tierSize = tierLabel.length > 14 ? 9.5 : 11
  const tierWidth = sansBold.widthOfTextAtSize(tierLabel, tierSize)
  page.drawText(tierLabel, {
    x: badgeX + Math.max(8, (badgeW - tierWidth) / 2),
    y: badgeY + 10.5,
    size: tierSize,
    font: sansBold,
    color: isVip ? night : lightGold,
  })

  // Divider below header
  page.drawLine({
    start: { x: 52, y: 688 },
    end: { x: 543, y: 688 },
    thickness: 0.9,
    color: goldHairline,
  })

  // Event Details Panel
  page.drawRectangle({
    x: 52,
    y: 556,
    width: 491,
    height: 112,
    color: nightInset,
    borderColor: goldHairline,
    borderWidth: 0.75,
  })

  const drawLabelVal = (label: string, val: string, x: number, y: number, valSize = 12.5) => {
    page.drawText(label, { x, y: y + 16, size: 8.5, font: sansBold, color: gold })
    page.drawText(safePdfText(val), { x, y, size: valSize, font: sansBold, color: cream })
  }

  const dateTime = ticketDateTime(event)
  const venueLine = [event.venue || 'The Mirror Room', event.neighborhood, event.city].filter(Boolean).join(' · ')
  const entryPolicy = [event.ageRestriction, 'Valid Photo ID Required'].filter(Boolean).join(' · ')
  drawLabelVal('DATE & TIME', dateTime, 70, 628, dateTime.length > 42 ? 10.5 : 13)
  drawLabelVal('VENUE', venueLine, 70, 582, venueLine.length > 42 ? 9.5 : 12.5)
  drawLabelVal('ENTRY POLICY', entryPolicy, 345, 582, entryPolicy.length > 28 ? 8.5 : 11)

  // Highlighted Ticket Tier Summary Bar
  const passHeading = passTotal > 1 ? `OFFICIAL ENTRY PASS  ·  PASS ${passIndex + 1} OF ${passTotal}` : 'OFFICIAL ENTRY PASS'
  page.drawText(passHeading, { x: 52, y: 522, size: 9, font: sansBold, color: gold })
  page.drawText(safePdfText(ticket.type), { x: 52, y: 492, size: 22, font: serifBold, color: lightGold })
  const benefitLine = (ticket.benefits?.length ? ticket.benefits.join(' · ') : isVip
    ? 'Priority entry · Premium bar access · Dedicated lounge zone'
    : 'Full dance floor access · Welcome drink included').slice(0, 82)
  page.drawText(
    safePdfText(benefitLine),
    { x: 52, y: 472, size: 10.5, font: sans, color: muted },
  )

  // Perforated Ticket Stub Divider with Side Notches
  const perfY = 442
  for (let px = 42; px < 550; px += 12) {
    page.drawLine({
      start: { x: px, y: perfY },
      end: { x: px + 6, y: perfY },
      thickness: 1,
      color: gold,
    })
  }
  page.drawCircle({ x: 24, y: perfY, size: 11, color: night })
  page.drawCircle({ x: 571, y: perfY, size: 11, color: night })

  // Attendee & Pass Info (Left Column)
  drawLabelVal('TICKET HOLDER', ticket.name, 52, 384, 15)
  drawLabelVal('EMAIL', ticket.email, 52, 336, 11.5)
  drawLabelVal('MOBILE & CITY', `${ticket.mobile || 'Verified Guest'} · ${ticket.city || 'Bengaluru'}`, 52, 288, 11.5)

  page.drawText('TICKET NUMBER', { x: 52, y: 244, size: 8.5, font: sansBold, color: gold })
  page.drawText(safePdfText(ticket.number), { x: 52, y: 222, size: 17, font: monoBold, color: lightGold })

  page.drawText('AMOUNT PAID', { x: 52, y: 186, size: 8.5, font: sansBold, color: gold })
  page.drawText(`INR ${(ticket.amount / 100).toLocaleString('en-IN')}.00`, {
    x: 52,
    y: 166,
    size: 13,
    font: sansBold,
    color: cream,
  })

  // QR Code Box (Right Column)
  const qrBoxX = 342
  const qrBoxY = 194
  const qrBoxSize = 201
  page.drawRectangle({
    x: qrBoxX,
    y: qrBoxY,
    width: qrBoxSize,
    height: qrBoxSize,
    color: cream,
    borderColor: gold,
    borderWidth: 2,
  })

  const qrPayload = ticket.qrToken || ticket.number
  drawCreativeQr(page, qrPayload, qrBoxX, qrBoxY, qrBoxSize, serifBold, {
    night,
    bronze: rgb(0.24, 0.14, 0.06),
    gold,
    lightGold,
    cream,
  })

  const scanLabel = 'SCAN QR AT GATE ENTRY'
  const scanW = sansBold.widthOfTextAtSize(scanLabel, 9)
  page.drawText(scanLabel, {
    x: qrBoxX + (qrBoxSize - scanW) / 2,
    y: 174,
    size: 9,
    font: sansBold,
    color: lightGold,
  })
  const stubNo = safePdfText(ticket.number)
  const stubW = monoBold.widthOfTextAtSize(stubNo, 9.5)
  page.drawText(stubNo, {
    x: qrBoxX + (qrBoxSize - stubW) / 2,
    y: 158,
    size: 9.5,
    font: monoBold,
    color: muted,
  })

  // Admission & Footer Strip
  page.drawRectangle({
    x: 52,
    y: 62,
    width: 491,
    height: 64,
    color: nightInset,
    borderColor: goldHairline,
    borderWidth: 0.75,
  })
  page.drawText('ADMIT ONE · NON-TRANSFERABLE · SINGLE SCAN ENTRY', {
    x: 68,
    y: 102,
    size: 9,
    font: sansBold,
    color: lightGold,
  })
  const venueName = event.venue || 'The Mirror Room'
  page.drawText(safePdfText(`Please present this pass (digital or printed) with a valid government photo ID at ${venueName}.`), {
    x: 68,
    y: 84,
    size: 9,
    font: sans,
    color: muted,
  })
  page.drawText(safePdfText(`Need help? ${event.contactPhone || '+91 88844 44652'}  ·  Instagram ${event.instagramHandle || '@surya.groups'}`), {
    x: 68,
    y: 70,
    size: 8.5,
    font: sans,
    color: gold,
  })
}

export async function createBatchPdf(tickets: TicketRenderData[]) {
  if (!tickets.length) throw new Error('At least one ticket is required')
  const pdf = await PDFDocument.create()
  const fonts: PdfFonts = {
    serifBold: await pdf.embedFont(StandardFonts.TimesRomanBold),
    serifItalic: await pdf.embedFont(StandardFonts.TimesRomanItalic),
    sansBold: await pdf.embedFont(StandardFonts.HelveticaBold),
    sans: await pdf.embedFont(StandardFonts.Helvetica),
    monoBold: await pdf.embedFont(StandardFonts.CourierBold),
  }
  const palette: PdfPalette = {
    night: rgb(0.055, 0.031, 0.020),
    nightPanel: rgb(0.082, 0.043, 0.027),
    nightInset: rgb(0.114, 0.063, 0.043),
    gold: rgb(0.831, 0.647, 0.357),
    lightGold: rgb(0.949, 0.851, 0.631),
    cream: rgb(0.957, 0.914, 0.824),
    muted: rgb(0.729, 0.663, 0.549),
    goldHairline: rgb(0.42, 0.32, 0.18),
  }
  for (let i = 0; i < tickets.length; i++) {
    drawPassPage(pdf, tickets[i], fonts, palette, i, tickets.length)
  }
  return await pdf.save()
}

export async function createPdf(ticket: TicketRenderData) {
  return createBatchPdf([ticket])
}

async function sendEmail(
  ticket: TicketRenderData,
  pdfs: Array<{ filename: string; content: Uint8Array }>,
  passNumbers: string[],
) {
  if (!smtpTransport || !emailFrom()) return { ok: false, skipped: true }
  const countLabel = passNumbers.length > 1 ? `${passNumbers.length} × ${safePdfText(ticket.type)}` : safePdfText(ticket.type)
  const event = ticket.event || {}
  const brandName = escapeHtml(event.brandName || event.title || 'NEW YEAR INFERNO')
  const organizerName = escapeHtml(event.organizerName || 'SURYA GROUPS')
  const editionSubtitle = escapeHtml([event.editionSubtitle, event.tagline].filter(Boolean).join(' · ') || "New Year's Eve 2026 · Shine · Dance · Enjoy")
  const eventDateTime = escapeHtml(ticketDateTime(event))
  const venueLine = escapeHtml([event.venue || 'The Mirror Room', event.neighborhood, event.city].filter(Boolean).join(', '))
  const ageRestriction = escapeHtml(event.ageRestriction || 'Valid photo ID required')
  const html = `
  <div style="background:#0e0805;color:#f4e9d2;padding:36px 24px;font-family:Georgia,serif;">
    <div style="max-width:560px;margin:0 auto;background:#150b07;border:1px solid #d4a55b;padding:32px;">
      ${event.posterUrl ? `<img src="${escapeHtml(event.posterUrl)}" alt="${brandName} event poster" width="560" style="display:block;width:100%;max-width:560px;height:auto;margin:0 auto 24px;border:1px solid rgba(242,217,161,0.22);" />` : ''}
      <p style="margin:0 0 8px;font:600 11px/1.4 Arial,sans-serif;letter-spacing:0.24em;color:#d4a55b;text-transform:uppercase;">${organizerName} PRESENTS</p>
      <h1 style="margin:0 0 6px;font:600 28px/1.15 Georgia,serif;color:#f2d9a1;">${brandName}</h1>
      <p style="margin:0 0 24px;font:italic 15px/1.4 Georgia,serif;color:#baa98c;">${editionSubtitle}</p>
      <hr style="border:0;border-top:1px solid rgba(242,217,161,0.22);margin:0 0 22px;" />
      <p style="margin:0 0 14px;font:400 15px/1.6 Arial,sans-serif;color:#f4e9d2;">Hi <strong>${escapeHtml(ticket.name)}</strong>, your <strong>${escapeHtml(countLabel)}</strong> pass is confirmed.</p>
      <div style="background:#1c0f0a;border:1px solid rgba(242,217,161,0.25);padding:16px 18px;margin:0 0 22px;font-family:Arial,sans-serif;">
        <p style="margin:0 0 6px;font-size:12px;color:#d4a55b;letter-spacing:0.12em;">TICKET NUMBER${passNumbers.length > 1 ? 'S' : ''}</p>
        <p style="margin:0 0 12px;font-size:18px;font-weight:700;color:#f2d9a1;font-family:monospace;">${passNumbers.map(escapeHtml).join(' · ')}</p>
        <p style="margin:0;font-size:13px;color:#baa98c;">${eventDateTime}<br/>${venueLine} · ${ageRestriction}</p>
      </div>
      <p style="margin:0;font:400 13px/1.6 Arial,sans-serif;color:#baa98c;">Your Ticket is attached to this email. Present it at the gate on your phone or printed.</p>
    </div>
  </div>`
  await smtpTransport.sendMail({
    from: { name: 'NEW YEAR INFERNO', address: emailFrom() },
    to: ticket.email,
    subject: `Your NEW YEAR INFERNO Pass · ${passNumbers[0]}`,
    html,
    text: `Hi ${ticket.name}, your ${countLabel} pass is confirmed. Ticket number${passNumbers.length > 1 ? 's' : ''}: ${passNumbers.join(', ')}. Your Ticket is attached to this email. Present it at the gate on your phone or printed.`,
    attachments: pdfs.map(p => ({
      filename: p.filename,
      content: Buffer.from(p.content),
      contentType: 'application/pdf',
    })),
    disableFileAccess: true,
    disableUrlAccess: true,
  })
  return { ok: true }
}

async function fulfillPaidOrder(razorpayOrderId: string, paymentId: string | null) {
  const orders = await sql`
    update orders
    set status='paid', razorpay_payment_id=coalesce(${paymentId}, razorpay_payment_id), paid_at=now()
    where razorpay_order_id=${razorpayOrderId} and status <> 'paid'
    returning *`

  if (!orders[0]) {
    const existing = await sql`
      select t.ticket_number, t.qr_token
      from orders o
      join tickets t on t.order_id = o.id
      where o.razorpay_order_id=${razorpayOrderId}
      order by t.created_at asc`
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

  const order = orders[0]
  const qty = Math.max(1, Math.min(20, Number(order.quantity || 1)))
  if (order.ticket_type_id) {
    await sql`update ticket_types set sold = sold + ${qty} where id=${order.ticket_type_id}`
  }
  const types = await sql`select name, badge, price_paise, benefits from ticket_types where id=${order.ticket_type_id}`
  const eventSnapshot = asRecord(order.event_snapshot) as TicketEventSnapshot
  const ticketSnapshot = asRecord(order.ticket_snapshot)
  const typeName = String(ticketSnapshot.name || types[0]?.name || 'General Access')
  const typeBadge = String(ticketSnapshot.badge || types[0]?.badge || '')
  const benefits = Array.isArray(ticketSnapshot.benefits)
    ? ticketSnapshot.benefits.map((value: unknown) => String(value))
    : String(types[0]?.benefits || '').split(' · ').filter(Boolean)
  const unitAmount = Number(ticketSnapshot.pricePaise || Math.round(Number(order.amount_paise) / qty))

  const createdTickets: Array<{ id: string; ticketNumber: string; qrToken: string; downloadUrl: string }> = []
  const renderList: TicketRenderData[] = []

  for (let i = 0; i < qty; i++) {
    const number = ticketNumber()
    const qrToken = randomUUID()
    const created = await sql`
      insert into tickets (order_id, ticket_number, qr_token)
      values (${order.id}, ${number}, ${qrToken})
      returning id`
    const renderData: TicketRenderData = {
      number,
      qrToken,
      name: order.customer_name,
      email: order.email,
      mobile: order.mobile,
      city: order.city,
      type: typeName,
      badge: typeBadge,
      benefits,
      amount: unitAmount,
      event: eventSnapshot,
    }
    renderList.push(renderData)
    createdTickets.push({
      id: created[0].id,
      ticketNumber: number,
      qrToken,
      downloadUrl: `/tickets/download?ticketNumber=${encodeURIComponent(number)}&token=${encodeURIComponent(qrToken)}`,
    })
  }

  const combinedPdf = await createBatchPdf(renderList)
  const pdfFilename =
    qty > 1 ? `${createdTickets[0].ticketNumber}-all-${qty}-passes.pdf` : `${createdTickets[0].ticketNumber}.pdf`
  const bundleDownloadUrl =
    qty > 1
      ? `/tickets/download?orderId=${encodeURIComponent(razorpayOrderId)}&token=${encodeURIComponent(createdTickets[0].qrToken)}`
      : createdTickets[0].downloadUrl

  const mail = await sendEmail(
    renderList[0],
    [{ filename: pdfFilename, content: combinedPdf }],
    createdTickets.map(t => t.ticketNumber),
  ).catch(() => ({ ok: false }))

  for (const t of createdTickets) {
    await sql`update tickets set email_status=${mail.ok ? 'sent' : 'failed'} where id=${t.id}`
  }

  return {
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
    return json({ token: makeToken('staff', account.login_id), role: 'staff', name: account.display_name || account.login_id })
  }

  if (url.pathname === '/admin/overview' && request.method === 'GET') {
    if (!(await authorized(request, ['admin']))) return json({ error: 'Unauthorized' }, 401)
    try {
      await syncSanityEventAndTickets()
    } catch {
      return json({ error: 'Sanity ticket data is temporarily unavailable.' }, 503)
    }
    const [summaryRow] = await sql`
      select
        count(*)::int as total_orders,
        count(*) filter (where status='paid')::int as paid_orders,
        count(*) filter (where status='created')::int as pending_orders,
        coalesce(sum(amount_paise) filter (where status='paid'), 0)::bigint as total_revenue_paise
      from orders`
    const [ticketRow] = await sql`
      select
        count(*)::int as total_tickets,
        count(*) filter (where checked_in=true)::int as checked_in_count
      from tickets`
    const ticketTypes = await sql`
      select id, name, price_paise, inventory, sold, benefits, active
      from ticket_types
      order by price_paise asc`
    const orders = await sql`
      select
        o.id, o.razorpay_order_id, o.razorpay_payment_id, o.status,
        o.customer_name, o.email, o.mobile, o.city, o.gender, o.custom_fields,
        o.amount_paise, o.created_at, o.paid_at,
        tt.name as ticket_type,
        t.ticket_number, t.qr_token, t.checked_in, t.checked_in_at, t.email_status
      from orders o
      left join ticket_types tt on tt.id = o.ticket_type_id
      left join tickets t on t.order_id = o.id
      order by o.created_at desc
      limit 150`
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
      orders,
      staff,
    })
  }

  if (url.pathname === '/admin/staff' && request.method === 'GET') {
    if (!(await authorized(request, ['admin']))) return json({ error: 'Unauthorized' }, 401)
    return json(
      await sql`select id,login_id,display_name,email,role,active,created_at from staff_users where role='staff' order by created_at desc`,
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
        select e.*, coalesce(json_agg(t order by t.price_paise) filter (where t.id is not null),'[]') as ticket_types
        from events e
        left join ticket_types t on t.event_id=e.id
        where e.published=true
        group by e.id
        order by e.date`,
    )
  }

  if (url.pathname === '/orders' && request.method === 'POST') {
    const input = await body(request)
    if (!input.name || !input.email || !input.mobile) {
      return json({ error: 'Name, email, and mobile are required' }, 400)
    }
    let cms: { event: CmsEvent; eventId: string }
    try {
      cms = await syncSanityEventAndTickets()
    } catch {
      return json({ error: 'Ticket prices are temporarily unavailable. Please try again.' }, 503)
    }
    const { event } = cms
    const saleStatus = event.saleStatus || 'open'
    if (saleStatus !== 'open') {
      return json({ error: saleStatus === 'coming_soon' ? 'Ticket sales have not opened yet' : 'Ticket sales are closed' }, 409)
    }

    const maxQuantity = Math.max(1, Math.min(20, Math.floor(Number(event.checkoutForm?.maxQuantity) || 5)))
    const requestedQty = Number(input.quantity || 1)
    if (!Number.isInteger(requestedQty) || requestedQty < 1 || requestedQty > maxQuantity) {
      return json({ error: `Choose between 1 and ${maxQuantity} tickets` }, 400)
    }
    const qty = requestedQty
    const email = String(input.email).trim()
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'Enter a valid email address' }, 400)
    const form = event.checkoutForm || {}
    const mobile = String(input.mobile).replace(/\D/g, '')
    if (mobile.length < 10 || mobile.length > 15) return json({ error: 'Enter a valid mobile number' }, 400)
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
    const type = await sql`
      select * from ticket_types
      where (
        id::text=${input.ticketTypeId || ''}
        or lower(name)=lower(coalesce(${input.ticketTypeName || null}, case when ${input.ticketTypeId}='general' then 'General Access' when ${input.ticketTypeId}='vip' then 'VIP Experience' else '' end))
      )
      and active=true
      limit 1`
    if (!type[0]) return json({ error: 'Ticket type unavailable' }, 400)
    if (Number(type[0].sold) + qty > Number(type[0].inventory)) {
      return json({ error: `${type[0].name} does not have enough passes remaining` }, 409)
    }

    const unitPrice = Number(type[0].price_paise)
    const amount = unitPrice * qty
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
      name: type[0].name,
      badge: type[0].badge,
      pricePaise: unitPrice,
      benefits: String(type[0].benefits || '').split(' · ').filter(Boolean),
    }
    const useCashfree = (process.env.PAYMENT_PROVIDER || 'razorpay').toLowerCase() === 'cashfree'
    let providerOrderId = ''
    let paymentSessionId = ''
    let order: any
    if (useCashfree) {
      const orderId = `inf_${Date.now()}_${randomUUID().slice(0, 8)}`
      const cf = await fetch(`${cashfreeBaseUrl()}/orders`, {
        method: 'POST',
        headers: {
          'x-client-id': process.env.CASHFREE_APP_ID || '',
          'x-client-secret': process.env.CASHFREE_SECRET_KEY || '',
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
          order_meta: { return_url: `${url.origin}/tickets.html?cashfree_order_id={order_id}` },
        }),
      })
      order = await cf.json()
      if (!cf.ok || !order.order_id || !order.payment_session_id) return json({ error: order.message || 'Cashfree order creation failed' }, 502)
      providerOrderId = order.order_id
      paymentSessionId = order.payment_session_id
    } else {
      const auth = btoa(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`)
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
      insert into orders (razorpay_order_id,status,customer_name,email,mobile,gender,date_of_birth,city,custom_fields,event_snapshot,ticket_snapshot,amount_paise,ticket_type_id,quantity)
      values (${providerOrderId},'created',${String(input.name).trim()},${email},${mobile},${input.gender || null},${dateOfBirth || null},${String(input.city || '').trim()},${JSON.stringify(customFields)}::jsonb,${JSON.stringify(eventSnapshot)}::jsonb,${JSON.stringify(ticketSnapshot)}::jsonb,${amount},${type[0].id},${qty})
      returning id`
    return json({
      orderId: providerOrderId,
      provider: useCashfree ? 'cashfree' : 'razorpay',
      checkoutToken: useCashfree ? null : sign(`checkout.${providerOrderId}`),
      cashfreeEnv: useCashfree ? ((process.env.CASHFREE_ENV || 'sandbox').toLowerCase() === 'production' ? 'production' : 'sandbox') : null,
      paymentSessionId: paymentSessionId || null,
      amount,
      quantity: qty,
      currency: 'INR',
      orderRecordId: saved[0].id,
      keyId: useCashfree ? null : process.env.RAZORPAY_KEY_ID,
    })
  }

  if (url.pathname === '/orders/verify' && request.method === 'POST') {
    const input = await body(request)
    if ((process.env.PAYMENT_PROVIDER || 'razorpay').toLowerCase() === 'cashfree') {
      const orderId = String(input.cashfree_order_id || '')
      if (!orderId) return json({ error: 'Missing Cashfree order ID' }, 400)
      const cf = await fetch(`${cashfreeBaseUrl()}/orders/${encodeURIComponent(orderId)}`, {
        headers: {
          'x-client-id': process.env.CASHFREE_APP_ID || '',
          'x-client-secret': process.env.CASHFREE_SECRET_KEY || '',
          'x-api-version': process.env.CASHFREE_API_VERSION || '2025-01-01',
          accept: 'application/json',
        },
      })
      const order = await cf.json()
      if (!cf.ok || order.order_status !== 'PAID') return json({ error: 'Cashfree payment is not confirmed yet' }, 409)
      const result = await fulfillPaidOrder(orderId, String(input.cashfree_payment_id || ''))
      return json({ ok: true, ...result })
    }
    const orderId = String(input.razorpay_order_id || '')
    const paymentId = String(input.razorpay_payment_id || '')
    const signature = String(input.razorpay_signature || '')
    if (!orderId || !paymentId || !signature) {
      return json({ error: 'Missing payment verification parameters' }, 400)
    }
    const expected = createHmac('sha256', process.env.RAZORPAY_KEY_SECRET || '')
      .update(`${orderId}|${paymentId}`)
      .digest('hex')
    if (
      signature.length !== expected.length ||
      !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
    ) {
      return json({ error: 'Invalid payment signature' }, 401)
    }
    const result = await fulfillPaidOrder(orderId, paymentId)
    return json({ ok: true, ...result })
  }

  if (url.pathname === '/orders/checkout-session' && request.method === 'GET') {
    const orderId = url.searchParams.get('orderId') || ''
    const token = url.searchParams.get('token') || ''
    const expected = sign(`checkout.${orderId}`)
    if (!orderId || !token || token.length !== expected.length || !timingSafeEqual(Buffer.from(token), Buffer.from(expected))) {
      return json({ error: 'Invalid checkout session' }, 401)
    }
    const rows = await sql`
      select o.status,o.razorpay_order_id,o.amount_paise,o.quantity,o.ticket_snapshot,o.event_snapshot
      from orders o where o.razorpay_order_id=${orderId} limit 1`
    if (!rows[0]) return json({ error: 'Checkout session not found' }, 404)
    if (rows[0].status === 'paid') return json({ status: 'paid', orderId })
    return json({
      status: rows[0].status,
      orderId,
      keyId: process.env.RAZORPAY_KEY_ID,
      amount: Number(rows[0].amount_paise),
      currency: 'INR',
      quantity: Number(rows[0].quantity),
      ticketName: rows[0].ticket_snapshot?.name || 'New Year Inferno ticket',
      eventTitle: rows[0].event_snapshot?.title || 'NEW YEAR INFERNO',
      eventDate: rows[0].event_snapshot?.date || '31 December 2026',
      venue: rows[0].event_snapshot?.venue || 'The Mirror Room, Bengaluru',
    })
  }

  if (url.pathname === '/webhooks/razorpay' && request.method === 'POST') {
    const raw = await request.text()
    const signature = request.headers.get('x-razorpay-signature') || ''
    const expected = createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET || '').update(raw).digest('hex')
    if (
      !signature ||
      signature.length !== expected.length ||
      !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))
    ) {
      return json({ error: 'Invalid signature' }, 401)
    }
    const event = JSON.parse(raw)
    if (!['payment.captured', 'order.paid'].includes(event.event)) return json({ ok: true, ignored: true })
    const payment = event.payload.payment?.entity
    const paidOrder = event.payload.order?.entity
    const razorpayOrderId = payment?.order_id || paidOrder?.id
    const paymentId = payment?.id || null
    if (!razorpayOrderId) return json({ ok: true, ignored: true })

    const result = await fulfillPaidOrder(razorpayOrderId, paymentId)
    return json({ ok: true, ...result })
  }

  if (url.pathname === '/webhooks/cashfree' && request.method === 'POST') {
    const raw = await request.text()
    const signature = request.headers.get('x-webhook-signature') || ''
    const timestamp = request.headers.get('x-webhook-timestamp') || ''
    const expected = createHmac('sha256', process.env.CASHFREE_SECRET_KEY || '')
      .update(`${timestamp}${raw}`)
      .digest('base64')
    if (!signature || signature.length !== expected.length || !timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {
      return json({ error: 'Invalid Cashfree signature' }, 401)
    }
    const event = JSON.parse(raw)
    const orderId = event.data?.order?.order_id || event.data?.order_id || ''
    const paymentId = event.data?.payment?.cf_payment_id || event.data?.cf_payment_id || null
    const paymentStatus = event.data?.payment?.payment_status || event.data?.payment_status || ''
    if (!orderId || paymentStatus !== 'SUCCESS') return json({ ok: true, ignored: true })
    const result = await fulfillPaidOrder(orderId, paymentId ? String(paymentId) : null)
    return json({ ok: true, ...result })
  }

  if (url.pathname === '/orders/status' && request.method === 'GET') {
    const orderId = url.searchParams.get('orderId')
    if (!orderId) return json({ error: 'orderId is required' }, 400)
    const rows = await sql`
      select o.status,o.razorpay_order_id,t.ticket_number,t.qr_token
      from orders o
      left join tickets t on t.order_id=o.id
      where o.razorpay_order_id=${orderId}
      order by t.created_at asc`
    if (!rows[0]) return json({ error: 'Order not found' }, 404)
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

  if (url.pathname === '/tickets/download' && request.method === 'GET') {
    const number = url.searchParams.get('ticketNumber')
    const orderIdParam = url.searchParams.get('orderId')
    const token = url.searchParams.get('token')
    const inline = url.searchParams.get('inline') === '1'
    if (!token || (!number && !orderIdParam)) {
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
        select t.ticket_number,t.qr_token,o.customer_name,o.email,o.mobile,o.city,o.amount_paise,o.quantity,o.event_snapshot,o.ticket_snapshot,tt.name as ticket_type,tt.badge,tt.benefits
        from tickets t
        join orders o on o.id=t.order_id
        join ticket_types tt on tt.id=o.ticket_type_id
        where o.id=${authMatch[0].id} and o.status='paid'
        order by t.created_at asc`
    } else {
      rows = await sql`
        select t.ticket_number,t.qr_token,o.customer_name,o.email,o.mobile,o.city,o.amount_paise,o.quantity,o.event_snapshot,o.ticket_snapshot,tt.name as ticket_type,tt.badge,tt.benefits
        from tickets t
        join orders o on o.id=t.order_id
        join ticket_types tt on tt.id=o.ticket_type_id
        where t.ticket_number=${number} and t.qr_token=${token} and o.status='paid'
        limit 1`
    }
    if (!rows[0]) return new Response('Ticket not found', { status: 404 })

    const renderList: TicketRenderData[] = rows.map(row => {
      const eventSnapshot = asRecord(row.event_snapshot) as TicketEventSnapshot
      const ticketSnapshot = asRecord(row.ticket_snapshot)
      const quantity = Math.max(1, Number(row.quantity || 1))
      const unitAmount = Number(ticketSnapshot.pricePaise || Math.round(Number(row.amount_paise) / quantity))
      return {
        number: row.ticket_number,
        qrToken: row.qr_token,
        name: row.customer_name,
        email: row.email,
        mobile: row.mobile,
        city: row.city,
        type: String(ticketSnapshot.name || row.ticket_type),
        badge: String(ticketSnapshot.badge || row.badge || ''),
        benefits: Array.isArray(ticketSnapshot.benefits)
          ? ticketSnapshot.benefits
          : String(row.benefits || '').split(' · ').filter(Boolean),
        amount: unitAmount,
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
    if (!(await authorized(request, ['admin', 'staff']))) return json({ error: 'Unauthorized' }, 401)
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

    if (rows[0].checked_in) {
      return json({ ...rows[0], already_checked_in: true, checked_in: true })
    }
    const [updated] = await sql`
      update tickets
      set checked_in=true, checked_in_at=now()
      where id=${rows[0].id}
      returning checked_in_at`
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
    const senderEmail = String(input.email || '').trim().slice(0, 200)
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
