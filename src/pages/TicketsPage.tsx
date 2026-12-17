import { useEffect, useState } from 'react'
import { CheckoutModal } from '../components/CheckoutModal'
import { PaymentReturnOverlay } from '../components/PaymentReturnOverlay'
import { PageCurtain, SiteFooter, SiteNav } from '../components/SiteChrome'
import { DEFAULT_TICKETS, formatINR, loadPublicEvents } from '../lib/api'
import type { TicketOption } from '../lib/api'
import { useBodyClass, useModuleScript, useStylesheet } from '../lib/useStylesheet'
import { loadSanityEvent } from '../sanity'
import type { SanityEvent } from '../sanity'

export function TicketsPage() {
  useStylesheet('/assets/tickets-BU4jNiQx.css')
  useBodyClass('detail-page ticket-page')
  useModuleScript('/assets/tickets-0djewX9U.js?v=1796712672')

  const [content, setContent] = useState<SanityEvent | null>(null)
  const [liveTickets, setLiveTickets] = useState<TicketOption[] | null>(null)
  const [selectedTicket, setSelectedTicket] = useState<TicketOption | null>(null)

  useEffect(() => {
    loadSanityEvent().then(setContent).catch(() => undefined)
    loadPublicEvents()
      .then(apiEvents => {
        const firstEv = Array.isArray(apiEvents) ? (apiEvents[0] as { ticket_types?: any[] }) : null
        if (firstEv?.ticket_types?.length) {
          setLiveTickets(
            firstEv.ticket_types
              .filter((t: any) => t.active !== false)
              .map((t: any) => ({
                id: t.id,
                sanityId: t.sanity_id,
                name: t.name,
                price: Math.round(Number(t.price_paise) / 100),
                inventory: Number(t.inventory),
                sold: Number(t.sold || 0),
                note: t.benefits || undefined,
              })),
          )
        }
      })
      .catch(() => undefined)
  }, [])

  const title = content?.title || 'NEW YEAR INFERNO'
  const editionSubtitle = content?.editionSubtitle || 'New Year’s Eve 2026'
  const venue = content?.venue || 'The Mirror Room'
  const city = content?.city || 'Bengaluru'
  const age = content?.ageRestriction || '25+'
  const timeLabel = content?.timeLabel || '7:00 PM onwards'
  const evDate = content?.date ? new Date(content.date) : new Date('2026-12-31T19:00:00+05:30')
  const fullDateText = evDate.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  })
  const saleIsOpen = !content?.saleStatus || content.saleStatus === 'open'
  const unavailableTicketLabel = content?.saleStatus === 'coming_soon'
    ? content.ticketComingSoonLabel || 'Tickets coming soon'
    : content?.saleStatus === 'closed'
      ? content.ticketClosedLabel || 'Ticket sales closed'
      : content?.ticketSoldOutLabel || 'Sold out'

  const ticketList: TicketOption[] = content?.ticketTypes?.length
    ? content.ticketTypes.map(t => {
        const matchedLive = liveTickets?.find(l => l.sanityId === t._id || l.name.toLowerCase() === t.name.toLowerCase())
        return {
          id: matchedLive?.id || t.tierCode || t.name,
          sanityId: t._id,
          tierCode: t.tierCode,
          name: t.name,
          badge: t.badge,
          price: t.price,
          benefits: t.benefits,
          note: t.benefits?.join(' · ') || matchedLive?.note,
          inventory: matchedLive?.inventory ?? t.inventory,
          sold: matchedLive?.sold ?? 0,
        }
      })
    : liveTickets || DEFAULT_TICKETS

  const icsHref = (() => {
    const start = evDate.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z')
    const end = new Date(evDate.getTime() + 6 * 3600 * 1000)
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}Z$/, 'Z')
    const ics = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//NEW YEAR INFERNO//Calendar//EN',
      'BEGIN:VEVENT',
      `DTSTART:${start}`,
      `DTEND:${end}`,
      `SUMMARY:${title} – ${editionSubtitle}`,
      `LOCATION:${venue}, ${city}`,
      'DESCRIPTION:New Year Inferno — Shine. Dance. Enjoy.',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\r\n')
    return `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`
  })()

  return (
    <>
      <PageCurtain event={content} />
      <a className="skip-link" href="#inhoud">
        {content?.siteSettings?.skipLinkLabel || 'Skip to content'}
      </a>
      <div className="ambience" aria-hidden="true" />
      <div className="ticket-wall" aria-hidden="true" />
      <SiteNav activePage="tickets" isTicketsPage event={content} />

      <main id="inhoud" className="ticket-main">
        <section className="ticketshop ticketshop--page" id="tickets" aria-labelledby="tickets-title">
          <div className="ticketshop__inner">
          <div className="shop" data-shop data-react-shop="true" data-sale={content?.saleStatus || 'open'}>
              <header className="ticketshop__head">
              <span className="eyebrow" data-shop-status>
                {content?.ticketEyebrow || 'Tickets'}
                </span>
                <h1 id="tickets-title" data-ticket-title>
                  {title}
                  <span className="title-dash"> – </span>
                  <span className="title-edition">{editionSubtitle}</span>
                </h1>
              </header>

              <p className="shop__when" data-event-details>
                {fullDateText}&nbsp;· {timeLabel}&nbsp;· {venue}, {city}&nbsp;· {age}
              </p>

              <div className="shop__list" data-shop-list>
                {ticketList.map((ticket, i) => {
                  const soldOut =
                    !saleIsOpen ||
                    (typeof ticket.inventory === 'number' &&
                      typeof ticket.sold === 'number' &&
                      ticket.sold >= ticket.inventory)
                  return (
                    <button
                      type="button"
                      className="shop__row"
                      key={ticket.id || ticket.name || i}
                      disabled={soldOut}
                      onClick={() => setSelectedTicket(ticket)}
                    >
                      <span className="shop__info">
                        <span className="shop__name">{ticket.name}</span>
                        {ticket.note && <span className="shop__benefits">{ticket.note}</span>}
                      </span>
                      <span className="shop__row-right">
                        <span className="shop__price">{soldOut ? (!saleIsOpen ? unavailableTicketLabel : content?.ticketSoldOutLabel || 'Sold out') : formatINR(ticket.price)}</span>
                      </span>
                    </button>
                  )
                })}
              </div>

              <button
                type="button"
                className="shop__cta"
                disabled={!saleIsOpen}
                onClick={() => setSelectedTicket(ticketList[0] || DEFAULT_TICKETS[0])}
              >
                {saleIsOpen ? content?.ticketOrderCtaLabel || 'Order your tickets' : unavailableTicketLabel}{' '}
              </button>
              <p className="shop__fineprint" data-shop-note>
                {content?.ticketFineprint || 'Tap a ticket tier above to book securely via Cashfree checkout.'}
              </p>
              <p className="shop__remind">
                <a className="text-link" href={icsHref} download="new-year-inferno-2026.ics">
                  {content?.calendarLabel || 'Add to calendar'}
                </a>
              </p>
              <a className="text-link ticketshop__archive" href="/edities.html">
                {content?.ticketArchiveLinkLabel || 'Look back at previous editions'}{' '}
              </a>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter activePage="tickets" event={content} />

      <PaymentReturnOverlay formConfig={content?.checkoutForm} />

      {selectedTicket && (
        <CheckoutModal
          option={selectedTicket}
          formConfig={content?.checkoutForm}
          event={content}
          close={() => setSelectedTicket(null)}
        />
      )}
    </>
  )
}
