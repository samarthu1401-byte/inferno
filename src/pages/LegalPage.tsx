import { ArrowUpRight, CheckCircle2, FileText, MessageCircle, RotateCcw, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { PageCurtain, SiteFooter, SiteNav } from '../components/SiteChrome'
import { useBodyClass, useModuleScript, useStylesheet } from '../lib/useStylesheet'
import { loadSanityEvent } from '../sanity'
import type { SanityEvent } from '../sanity'

type LegalKind = 'terms' | 'privacy' | 'refund'

type LegalDocument = {
  title: string
  lead: string
  accent: string
  subtitle: string
  eyebrow: string
  highlights: string[]
  sections: Array<[string, string[]]>
}

const LEGAL_TABS: Array<{ kind: LegalKind; label: string; shortLabel: string; href: string }> = [
  { kind: 'terms', label: 'Terms & Conditions', shortLabel: 'Terms', href: '/terms.html' },
  { kind: 'privacy', label: 'Privacy Policy', shortLabel: 'Privacy', href: '/privacy.html' },
  { kind: 'refund', label: 'Refund & Cancellation Policy', shortLabel: 'Refunds', href: '/refund.html' },
]

const content: Record<LegalKind, LegalDocument> = {
  terms: {
    title: 'Terms & Conditions',
    lead: 'Terms &',
    accent: 'conditions.',
    subtitle: 'Clear guidelines covering pass bookings, venue entry requirements, conduct, and official communications.',
    eyebrow: 'NEW YEAR INFERNO · POLICY & TERMS',
    highlights: [
      'Bookings confirm automatically after verified Razorpay payment.',
      'Valid digital QR pass and government photo ID required at entry.',
      'Resale, duplication, or commercial redistribution is prohibited.',
    ],
    sections: [
      [
        'General Information',
        [
          'New Year Inferno provides an online platform to explore event information and purchase tickets. These terms apply to all visitors, customers and ticket holders.',
        ],
      ],
      [
        'Ticket Booking',
        [
          'Tickets are subject to availability.',
          'A booking is confirmed only after successful payment.',
          'Customers must provide accurate personal and contact information.',
          'Booking confirmation and tickets are sent through the registered contact details.',
        ],
      ],
      [
        'Entry Requirements',
        [
          'Customers must carry a valid ticket or digital QR code.',
          'Valid government-issued photo identification may be required.',
          'Entry is subject to venue capacity, security procedures, age restrictions and applicable law.',
        ],
      ],
      [
        'Ticket Usage and Transfer',
        [
          'Every ticket is valid only for the specified event and category.',
          'Duplicate, copied, forged or unauthorised tickets will not be accepted.',
          'Unauthorised resale or commercial redistribution is prohibited.',
        ],
      ],
      [
        'Event Changes and Conduct',
        [
          'The organiser may make reasonable changes to schedules or arrangements. Significant changes, postponements or cancellations will be communicated through available contact channels.',
          'Attendees must follow venue rules, security instructions and applicable local laws.',
        ],
      ],
      [
        'Payments and Contact',
        [
          'Prices and applicable charges are shown during checkout. Customers must never share banking credentials or OTPs with anyone claiming to represent the organiser. For assistance, use the Contact page.',
        ],
      ],
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    lead: 'Privacy',
    accent: 'policy.',
    subtitle: 'How we collect, secure, and use your booking details responsibly when you attend New Year Inferno.',
    eyebrow: 'NEW YEAR INFERNO · DATA & PRIVACY',
    highlights: [
      'We never store card numbers, UPI PINs, or banking passwords.',
      'Personal data is never sold or rented to third parties.',
      'Request access, correction, or deletion anytime via Contact.',
    ],
    sections: [
      [
        'Information We Collect',
        [
          'Full name, mobile number, email address, ticket and booking details, ticket quantity and category, payment transaction references, and device, browser and website usage information.',
          'We do not directly store complete card details, UPI PINs or banking passwords.',
        ],
      ],
      [
        'How We Use Information',
        [
          'We use information to process bookings, send tickets and updates, provide support, verify entry, prevent fraud, improve the website and send permitted promotional communications.',
        ],
      ],
      [
        'Payment Security',
        [
          'Online payments are processed through authorised third-party payment providers. Payment information is handled under the relevant provider policies.',
        ],
      ],
      [
        'Sharing Information',
        [
          'We do not sell or rent personal information. Necessary information may be shared with event organisers, venue management, payment providers, ticket-verification providers, or authorities where required by law.',
        ],
      ],
      [
        'Cookies and Security',
        [
          'Cookies and similar technologies may improve functionality and understand visitor activity. Browser settings can manage cookies. We take reasonable technical and organisational measures, but no internet system is completely secure.',
        ],
      ],
      [
        'Rights and Contact',
        [
          'You may request access to, correction or deletion of personal information, subject to legal retention requirements, and request to stop promotional messages. Contact us through the Contact page for privacy requests.',
        ],
      ],
    ],
  },
  refund: {
    title: 'Refund & Cancellation Policy',
    lead: 'Refund &',
    accent: 'cancellation.',
    subtitle: 'Transparent terms on confirmed bookings, event postponements, duplicate charges, and refund timelines.',
    eyebrow: 'NEW YEAR INFERNO · REFUNDS & BILLING',
    highlights: [
      'Confirmed tickets are non-refundable for personal schedule changes.',
      'Duplicate or failed-ticket charges are verified and refunded.',
      'Approved refunds are initiated within 7–10 business days.',
    ],
    sections: [
      [
        'Ticket Booking and Confirmation',
        [
          'Bookings are subject to successful payment. Customers receive confirmation and tickets through their registered contact details and are responsible for accurate booking information.',
        ],
      ],
      [
        'Customer Cancellations',
        [
          'Tickets are non-refundable and non-cancellable once successfully booked. Personal reasons, changed plans, travel difficulties or inability to attend are generally not eligible for a refund. Tickets cannot be exchanged unless approved by the organiser. These conditions do not affect rights available under applicable law.',
        ],
      ],
      [
        'Event Cancellation',
        [
          'If the organiser officially cancels the event without rescheduling, eligible customers will receive a refund of the ticket amount through the original payment method wherever possible.',
        ],
      ],
      [
        'Postponement or Rescheduling',
        [
          'Existing tickets may remain valid for the rescheduled event. Refund requests, where applicable, will follow the organiser’s announced arrangements and applicable law.',
        ],
      ],
      [
        'Failed or Duplicate Payments',
        [
          'If money is deducted but no ticket is generated, contact support. Duplicate or incorrect charges will be verified and refunded after confirmation.',
        ],
      ],
      [
        'Processing and Assistance',
        [
          'Approved refunds are generally initiated within 7–10 business days. Bank or payment-gateway processing may take longer. Include your booking ID, registered mobile number and payment reference when requesting help.',
        ],
      ],
    ],
  },
}

const KIND_ICON: Record<LegalKind, typeof FileText> = {
  terms: FileText,
  privacy: ShieldCheck,
  refund: RotateCcw,
}

export function LegalPage({ kind }: { kind: LegalKind }) {
  useStylesheet('/assets/contact-DhOsbCI6.css')
  useBodyClass('detail-page legal-route')
  useModuleScript('/assets/events-DW9NRTjC.js?v=1796712672')

  const [eventData, setEventData] = useState<SanityEvent | null>(null)

  useEffect(() => {
    loadSanityEvent().then(setEventData).catch(() => undefined)
  }, [])

  const page = content[kind]
  const Icon = KIND_ICON[kind]
  const brandName = eventData?.siteSettings?.brandName || eventData?.title || 'NEW YEAR INFERNO'
  const cmsContent = kind === 'terms'
    ? eventData?.siteSettings?.legalTermsContent
    : kind === 'privacy'
      ? eventData?.siteSettings?.legalPrivacyContent
      : eventData?.siteSettings?.legalRefundContent
  const policyUpdated = eventData?.siteSettings?.legalLastUpdated || 'December 15, 2026'
  const cmsHighlights = kind === 'terms'
    ? eventData?.siteSettings?.legalTermsHighlights
    : kind === 'privacy'
      ? eventData?.siteSettings?.legalPrivacyHighlights
      : eventData?.siteSettings?.legalRefundHighlights
  const highlights = cmsHighlights?.trim() ? cmsHighlights.split('\n').map(item => item.trim()).filter(Boolean) : page.highlights
  const atAGlanceLabel = eventData?.siteSettings?.legalAtAGlanceLabel || 'At a glance'
  const sectionsLabel = eventData?.siteSettings?.legalSectionsLabel || 'Sections'
  const cmsSections = cmsContent?.trim() ? (() => {
    const parsed: Array<[string, string[]]> = []
    for (const line of cmsContent.trim().split('\n')) {
      const value = line.trim()
      if (!value) continue
      if (value.startsWith('### ')) parsed.push([value.slice(4), []])
      else if (parsed.length) parsed[parsed.length - 1][1].push(value.replace(/^-\s*/, ''))
    }
    return parsed.filter(([, items]) => items.length)
  })() : null
  const sections = cmsSections || page.sections

  useEffect(() => {
    document.title = `${page.title} — ${brandName}`
  }, [page.title, brandName])

  const rawPhone = eventData?.siteSettings?.contactPhone || '+91 88844 44652'
  const waDigits = rawPhone.replace(/[^0-9]/g, '')
  const waNumber = waDigits.startsWith('91') ? waDigits : `91${waDigits}`
  const waHref = `https://wa.me/${waNumber}?text=${encodeURIComponent(
    `Hi ${brandName} team, I have a question regarding the ${page.title}.`,
  )}`

  return (
    <>
      <PageCurtain event={eventData} />
      <a className="skip-link" href="#inhoud">
        {eventData?.siteSettings?.skipLinkLabel || 'Skip to content'}
      </a>
      <div className="ambience" aria-hidden="true" />
      <SiteNav activePage={kind} event={eventData} />

      <main id="inhoud" className="detail-main section-width legal-page">
        <header className="detail-hero legal-hero">
          <div className="legal-eyebrow-row">
            <span className="legal-badge">
              <Icon size={13} aria-hidden="true" />
              {page.eyebrow}
            </span>
            <span className="legal-updated-pill">Updated {policyUpdated}</span>
          </div>

          <h1>
            {page.lead} <em>{page.accent}</em>
          </h1>
          <p className="legal-subtitle">{page.subtitle}</p>

          <nav className="legal-tabs" aria-label="Legal policies">
            {LEGAL_TABS.map(tab => (
              <a
                key={tab.kind}
                href={tab.href}
                className={`legal-tab${tab.kind === kind ? ' is-active' : ''}`}
                aria-current={tab.kind === kind ? 'page' : undefined}
              >
                <span className="legal-tab__full">{tab.label}</span>
                <span className="legal-tab__short">{tab.shortLabel}</span>
              </a>
            ))}
          </nav>
        </header>

        <div className="legal-grid">
          <aside className="legal-aside">
            <div className="legal-panel legal-highlights">
              <p className="legal-panel__kicker">{atAGlanceLabel}</p>
              <ul>
                {highlights.map(item => (
                  <li key={item}>
                    <CheckCircle2 size={15} aria-hidden="true" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>
            </div>

            <nav className="legal-panel legal-toc" aria-label="On this page">
              <p className="legal-panel__kicker">{sectionsLabel}</p>
              <ol>
                {sections.map(([heading], index) => (
                  <li key={heading}>
                    <a href={`#clause-${index + 1}`}>
                      <span className="legal-toc__num">{String(index + 1).padStart(2, '0')}</span>
                      <span>{heading}</span>
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          </aside>

          <div className="legal-sections">
            {sections.map(([heading, items], index) => (
              <section key={heading} id={`clause-${index + 1}`} className="legal-card">
                <div className="legal-card__head">
                  <span className="legal-card__index">{String(index + 1).padStart(2, '0')}</span>
                  <h2>{heading}</h2>
                </div>
                {items.length > 1 ? (
                  <ul className="legal-list">
                    {items.map(text => (
                      <li key={text}>{text}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="legal-prose">{items[0]}</p>
                )}
              </section>
            ))}

            <section className="legal-support-card" aria-labelledby="legal-support-title">
              <div>
                <p className="legal-panel__kicker">Need clarification?</p>
                <h2 id="legal-support-title">Questions about your booking or these terms?</h2>
                <p>
                  Include your booking ID, registered mobile number, and payment reference if your request involves an
                  order or duplicate charge.
                </p>
              </div>
              <div className="legal-support-actions">
                <a className="button" href="/contact.html">
                  Contact support
                  <ArrowUpRight size={16} aria-hidden="true" />
                </a>
                <a className="contact-wa-btn legal-wa-btn" href={waHref} target="_blank" rel="noopener noreferrer">
                  <MessageCircle size={15} aria-hidden="true" />
                  Message us
                </a>
                <a className="text-link" href="/tickets.html">
                  View tickets
                </a>
              </div>
            </section>
          </div>
        </div>
      </main>

      <SiteFooter activePage={kind} event={eventData} />
    </>
  )
}
