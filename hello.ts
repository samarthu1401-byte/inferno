import { neon } from '@neondatabase/serverless'
import { PDFDocument, rgb, StandardFonts } from 'pdf-lib'
import QRCode from 'qrcode'
import { createHmac, randomUUID } from 'node:crypto'

const sql = neon(process.env.DATABASE_URL!)
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type,x-razorpay-signature' } })
const body = async (request: Request) => await request.json().catch(() => ({}))
const ticketNumber = () => `INF-${new Date().getFullYear()}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`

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
  if (request.method === 'OPTIONS') return new Response(null, { headers: { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET,POST,OPTIONS', 'access-control-allow-headers': 'content-type,x-razorpay-signature' } })
  if (url.pathname === '/health') return json({ ok: true, service: 'inferno-api' })
  if (url.pathname === '/events' && request.method === 'GET') return json(await sql`select e.*, coalesce(json_agg(t order by t.price_paise) filter (where t.id is not null),'[]') as ticket_types from events e left join ticket_types t on t.event_id=e.id where e.published=true group by e.id order by e.date`)
  if (url.pathname === '/orders' && request.method === 'POST') {
    const input = await body(request); const type = await sql`select * from ticket_types where (id::text=${input.ticketTypeId} or lower(name)=lower(coalesce(${input.ticketTypeName || null}, case when ${input.ticketTypeId}='general' then 'General Access' when ${input.ticketTypeId}='vip' then 'VIP Experience' else '' end))) and active=true limit 1`; if (!type[0]) return json({ error: 'Ticket type unavailable' }, 400)
    const amount = Number(type[0].price_paise); const auth = btoa(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`)
    const rp = await fetch('https://api.razorpay.com/v1/orders', { method: 'POST', headers: { Authorization: `Basic ${auth}`, 'content-type': 'application/json' }, body: JSON.stringify({ amount, currency: 'INR', receipt: `inf-${Date.now()}`, notes: { email: input.email } }) }); const order = await rp.json()
    const saved = await sql`insert into orders (razorpay_order_id,status,customer_name,email,mobile,gender,date_of_birth,city,amount_paise,ticket_type_id) values (${order.id},'created',${input.name},${input.email},${input.mobile},${input.gender || null},${input.dateOfBirth || null},${input.city},${amount},${type[0].id}) returning id`
    return json({ orderId: order.id, amount, currency: 'INR', orderRecordId: saved[0].id, keyId: process.env.RAZORPAY_KEY_ID })
  }
  if (url.pathname === '/webhooks/razorpay' && request.method === 'POST') {
    const raw = await request.text(); const signature = request.headers.get('x-razorpay-signature') || ''; const expected = createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET || '').update(raw).digest('hex'); if (signature !== expected) return json({ error: 'Invalid signature' }, 401)
    const event = JSON.parse(raw); if (event.event !== 'payment.captured') return json({ ok: true, ignored: true })
    const payment = event.payload.payment.entity; const orders = await sql`update orders set status='paid',razorpay_payment_id=${payment.id},paid_at=now() where razorpay_order_id=${payment.order_id} and status <> 'paid' returning *`; if (!orders[0]) return json({ ok: true, duplicate: true })
    const order = orders[0]; const types = await sql`select name from ticket_types where id=${order.ticket_type_id}`; const number = ticketNumber(); const created = await sql`insert into tickets (order_id,ticket_number,qr_token) values (${order.id},${number},${randomUUID()}) returning *`; const pdf = await createPdf({ number, name: order.customer_name, email: order.email, type: types[0].name, amount: order.amount_paise }); const mail = await sendEmail({ number, name: order.customer_name, email: order.email, type: types[0].name, amount: order.amount_paise }, pdf); await sql`update tickets set email_status=${mail.ok ? 'sent' : 'failed'} where id=${created[0].id}`
    return json({ ok: true, ticketNumber: number })
  }
  if (url.pathname === '/tickets/validate' && request.method === 'POST') { const input = await body(request); const rows = await sql`select t.*,o.customer_name,o.email,o.mobile,tt.name as ticket_type from tickets t join orders o on o.id=t.order_id join ticket_types tt on tt.id=o.ticket_type_id where t.ticket_number=${input.ticketNumber} or t.qr_token=${input.qrToken} limit 1`; return rows[0] ? json(rows[0]) : json({ error: 'Ticket not found' }, 404) }
  return json({ error: 'Not found' }, 404)
}
