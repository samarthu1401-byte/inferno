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
  amount: number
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

export async function createPdf(ticket: TicketRenderData) {
  const pdf = await PDFDocument.create()
  const page = pdf.addPage([595, 842])
  const serifBold = await pdf.embedFont(StandardFonts.TimesRomanBold)
  const serifItalic = await pdf.embedFont(StandardFonts.TimesRomanItalic)
  const sansBold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const sans = await pdf.embedFont(StandardFonts.Helvetica)
  const monoBold = await pdf.embedFont(StandardFonts.CourierBold)

  // Palette matching website (#0e0805, #150b07, #d4a55b, #f2d9a1, #f4e9d2, #baa98c)
  const night = rgb(0.055, 0.031, 0.020)
  const nightPanel = rgb(0.082, 0.043, 0.027)
  const nightInset = rgb(0.114, 0.063, 0.043)
  const gold = rgb(0.831, 0.647, 0.357)
  const lightGold = rgb(0.949, 0.851, 0.631)
  const cream = rgb(0.957, 0.914, 0.824)
  const muted = rgb(0.729, 0.663, 0.549)
  const goldHairline = rgb(0.42, 0.32, 0.18)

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
  page.drawText('SURYA GROUPS PRESENTS', {
    x: 52,
    y: 772,
    size: 9,
    font: sansBold,
    color: gold,
  })
  page.drawText('NEW YEAR INFERNO', {
    x: 52,
    y: 734,
    size: 30,
    font: serifBold,
    color: lightGold,
  })
  page.drawText("New Year's Eve 2026  ·  Shine · Dance · Enjoy", {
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
  const tierLabel = safePdfText(ticket.type).toUpperCase()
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

  drawLabelVal('DATE & TIME', 'Thursday, 31 December 2026 · 7:00 PM onwards', 70, 628, 13)
  drawLabelVal('VENUE', 'The Mirror Room · Indiranagar, Bengaluru', 70, 582, 12.5)
  drawLabelVal('ENTRY POLICY', '25+ · Valid Photo ID Required', 345, 582, 11)

  // Highlighted Ticket Tier Summary Bar
  page.drawText('OFFICIAL ENTRY PASS', { x: 52, y: 522, size: 9, font: sansBold, color: gold })
  page.drawText(safePdfText(ticket.type), { x: 52, y: 492, size: 22, font: serifBold, color: lightGold })
  page.drawText(
    isVip
      ? 'Priority entry · Premium bar access · Dedicated lounge zone'
      : 'Full dance floor access · Welcome drink included',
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
  page.drawText('Please present this pass (digital or printed) with a valid government photo ID at The Mirror Room.', {
    x: 68,
    y: 84,
    size: 9,
    font: sans,
    color: muted,
  })
  page.drawText('Need help? +91 88844 44652  ·  Instagram @surya.groups', {
    x: 68,
    y: 70,
    size: 8.5,
    font: sans,
    color: gold,
  })

  return await pdf.save()
}

async function sendEmail(
  ticket: TicketRenderData,
  pdfs: Array<{ filename: string; content: Uint8Array }>,
  passNumbers: string[],
) {
  if (!process.env.RESEND_API_KEY) return { ok: false, skipped: true }
  const countLabel = passNumbers.length > 1 ? `${passNumbers.length} × ${safePdfText(ticket.type)}` : safePdfText(ticket.type)
  const html = `
  <div style="background:#0e0805;color:#f4e9d2;padding:36px 24px;font-family:Georgia,serif;">
    <div style="max-width:560px;margin:0 auto;background:#150b07;border:1px solid #d4a55b;padding:32px;">
      <p style="margin:0 0 8px;font:600 11px/1.4 Arial,sans-serif;letter-spacing:0.24em;color:#d4a55b;text-transform:uppercase;">SURYA GROUPS PRESENTS</p>
      <h1 style="margin:0 0 6px;font:600 28px/1.15 Georgia,serif;color:#f2d9a1;">NEW YEAR INFERNO</h1>
      <p style="margin:0 0 24px;font:italic 15px/1.4 Georgia,serif;color:#baa98c;">New Year's Eve 2026 · Shine · Dance · Enjoy</p>
      <hr style="border:0;border-top:1px solid rgba(242,217,161,0.22);margin:0 0 22px;" />
      <p style="margin:0 0 14px;font:400 15px/1.6 Arial,sans-serif;color:#f4e9d2;">Hi <strong>${safePdfText(ticket.name)}</strong>, your <strong>${countLabel}</strong> pass is confirmed.</p>
      <div style="background:#1c0f0a;border:1px solid rgba(242,217,161,0.25);padding:16px 18px;margin:0 0 22px;font-family:Arial,sans-serif;">
        <p style="margin:0 0 6px;font-size:12px;color:#d4a55b;letter-spacing:0.12em;">TICKET NUMBER${passNumbers.length > 1 ? 'S' : ''}</p>
        <p style="margin:0 0 12px;font-size:18px;font-weight:700;color:#f2d9a1;font-family:monospace;">${passNumbers.join(' · ')}</p>
        <p style="margin:0;font-size:13px;color:#baa98c;">Thursday, 31 December 2026 · 7:00 PM onwards<br/>The Mirror Room, Indiranagar, Bengaluru · 25+</p>
      </div>
      <p style="margin:0;font:400 13px/1.6 Arial,sans-serif;color:#baa98c;">Your QR-coded luxury PDF pass${passNumbers.length > 1 ? 'es are' : ' is'} attached to this email. Present ${passNumbers.length > 1 ? 'them' : 'it'} at the gate on your phone or printed.</p>
    </div>
  </div>`
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      from: process.env.RESEND_FROM || 'onboarding@resend.dev',
      to: [ticket.email],
      subject: `Your NEW YEAR INFERNO Pass · ${passNumbers[0]}`,
      html,
      attachments: pdfs.map(p => ({ filename: p.filename, content: Buffer.from(p.content).toString('base64') })),
    }),
  })
  return { ok: response.ok, status: response.status }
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
      return {
        duplicate: true,
        ticketNumber: tickets[0].ticketNumber,
        qrToken: tickets[0].qrToken,
        downloadUrl: tickets[0].downloadUrl,
        tickets,
      }
    }
    return { duplicate: true, ticketNumber: null, qrToken: null, downloadUrl: null, tickets: [] }
  }

  const order = orders[0]
  const qty = Math.max(1, Math.min(5, Number(order.quantity || 1)))
  if (order.ticket_type_id) {
    await sql`update ticket_types set sold = sold + ${qty} where id=${order.ticket_type_id}`
  }
  const types = await sql`select name, price_paise from ticket_types where id=${order.ticket_type_id}`
  const typeName = types[0]?.name || 'General Access'
  const unitAmount = Number(types[0]?.price_paise || Math.round(Number(order.amount_paise) / qty))

  const createdTickets: Array<{ id: string; ticketNumber: string; qrToken: string; downloadUrl: string }> = []
  const pdfAttachments: Array<{ filename: string; content: Uint8Array }> = []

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
      amount: unitAmount,
    }
    const pdf = await createPdf(renderData)
    pdfAttachments.push({ filename: `${number}.pdf`, content: pdf })
    createdTickets.push({
      id: created[0].id,
      ticketNumber: number,
      qrToken,
      downloadUrl: `/tickets/download?ticketNumber=${encodeURIComponent(number)}&token=${encodeURIComponent(qrToken)}`,
    })
  }

  const mail = await sendEmail(
    {
      number: createdTickets[0].ticketNumber,
      qrToken: createdTickets[0].qrToken,
      name: order.customer_name,
      email: order.email,
      mobile: order.mobile,
      city: order.city,
      type: typeName,
      amount: unitAmount,
    },
    pdfAttachments,
    createdTickets.map(t => t.ticketNumber),
  ).catch(() => ({ ok: false }))

  for (const t of createdTickets) {
    await sql`update tickets set email_status=${mail.ok ? 'sent' : 'failed'} where id=${t.id}`
  }

  return {
    duplicate: false,
    ticketNumber: createdTickets[0].ticketNumber,
    qrToken: createdTickets[0].qrToken,
    downloadUrl: createdTickets[0].downloadUrl,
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
        o.customer_name, o.email, o.mobile, o.city, o.gender,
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
    const qty = Math.max(1, Math.min(5, Number(input.quantity || 1) || 1))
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

    const amount = Number(type[0].price_paise) * qty
    const auth = btoa(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`)
    const rp = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        amount,
        currency: 'INR',
        receipt: `inf-${Date.now()}`,
        notes: {
          email: input.email,
          ticketType: type[0].name,
          quantity: String(qty),
          ...(input.customFields && typeof input.customFields === 'object' ? input.customFields : {}),
        },
      }),
    })
    const order = await rp.json()
    if (!rp.ok || !order.id) return json({ error: order.error?.description || 'Razorpay order creation failed' }, 502)

    const providerOrderId = order.id || order.order_id
    const saved = await sql`
      insert into orders (razorpay_order_id,status,customer_name,email,mobile,gender,date_of_birth,city,amount_paise,ticket_type_id,quantity)
      values (${providerOrderId},'created',${input.name},${input.email},${input.mobile},${input.gender || null},${input.dateOfBirth || null},${input.city || ''},${amount},${type[0].id},${qty})
      returning id`
    return json({
      orderId: providerOrderId,
      amount,
      quantity: qty,
      currency: 'INR',
      orderRecordId: saved[0].id,
      keyId: process.env.RAZORPAY_KEY_ID,
    })
  }

  if (url.pathname === '/orders/verify' && request.method === 'POST') {
    const input = await body(request)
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
    return json({
      status: rows[0].status,
      ticketNumber: tickets[0]?.ticketNumber || null,
      downloadUrl: tickets[0]?.downloadUrl || null,
      tickets,
    })
  }

  if (url.pathname === '/tickets/download' && request.method === 'GET') {
    const number = url.searchParams.get('ticketNumber')
    const token = url.searchParams.get('token')
    const inline = url.searchParams.get('inline') === '1'
    if (!number || !token) return new Response('Missing ticket credentials', { status: 400 })
    const rows = await sql`
      select t.ticket_number,t.qr_token,o.customer_name,o.email,o.mobile,o.city,o.amount_paise,o.quantity,tt.name as ticket_type,tt.price_paise
      from tickets t
      join orders o on o.id=t.order_id
      join ticket_types tt on tt.id=o.ticket_type_id
      where t.ticket_number=${number} and t.qr_token=${token} and o.status='paid'
      limit 1`
    if (!rows[0]) return new Response('Ticket not found', { status: 404 })
    const unitAmount = Number(rows[0].price_paise || rows[0].amount_paise)
    const pdf = await createPdf({
      number: rows[0].ticket_number,
      qrToken: rows[0].qr_token,
      name: rows[0].customer_name,
      email: rows[0].email,
      mobile: rows[0].mobile,
      city: rows[0].city,
      type: rows[0].ticket_type,
      amount: unitAmount,
    })
    return new Response(pdf, {
      headers: {
        'content-type': 'application/pdf',
        'content-disposition': `${inline ? 'inline' : 'attachment'}; filename="${rows[0].ticket_number}.pdf"`,
        'cache-control': 'private, no-store',
        ...CORS_HEADERS,
      },
    })
  }

  if (url.pathname === '/tickets' && request.method === 'GET') {
    if (!(await authorized(request, ['admin', 'staff']))) return json({ error: 'Unauthorized' }, 401)
    return json(
      await sql`
        select t.ticket_number,t.qr_token,t.checked_in,t.checked_in_at,o.customer_name,o.email,o.mobile,o.city,o.amount_paise,tt.name as ticket_type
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
      select t.*,o.customer_name,o.email,o.mobile,o.city,o.status as order_status,tt.name as ticket_type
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
    if (process.env.RESEND_API_KEY) {
      await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          from: process.env.RESEND_FROM || 'onboarding@resend.dev',
          to: [process.env.RESEND_FROM || 'onboarding@resend.dev'],
          reply_to: input.email || undefined,
          subject: `NEW YEAR INFERNO Inquiry · ${input.subject || 'General'} · ${input.name}`,
          text: `From: ${input.name}${input.email ? ` <${input.email}>` : ''}\nSubject: ${input.subject || 'General'}\n\n${input.message}`,
        }),
      }).catch(() => null)
    }
    return json({ ok: true })
  }

  return json({ error: 'Not found' }, 404)
}
