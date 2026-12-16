import { useEffect, useState } from 'react'
import { CheckCircle2, Download, ExternalLink, X } from 'lucide-react'
import { CheckoutModal } from '../components/CheckoutModal'
import { SiteFooter, SiteNav } from '../components/SiteChrome'
import { API, DEFAULT_TICKETS, formatINR, loadPublicEvents } from '../lib/api'
import type { TicketOption } from '../lib/api'
import { useModuleScript, useStylesheet } from '../lib/useStylesheet'
import { loadSanityEvent, sanityImageUrl } from '../sanity'
import type { SanityEvent } from '../sanity'

declare global {
  interface Window {
    __INFERNO_EVENT__?: Record<string, unknown>
    __INFERNO_DATA_READY__?: Promise<void>
  }
}

function preloadImg(src: string | null | undefined): Promise<void> {
  if (!src || typeof Image === 'undefined') return Promise.resolve()
  return new Promise(resolve => {
    const img = new Image()
    img.onload = () => resolve()
    img.onerror = () => resolve()
    img.src = src
    if (typeof img.decode === 'function') {
      img.decode().then(() => resolve(), () => resolve())
    }
  })
}

function ensureHeroDataPreload(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve()
  if (window.__INFERNO_DATA_READY__) return window.__INFERNO_DATA_READY__

  const work = Promise.all([
    loadSanityEvent()
      .then(ev => {
        const poster = sanityImageUrl(ev?.posterImage, 1080) || ev?.posterUrl || '/edities/new-year-inferno-2026.webp?v=1796712672'
        const logo = sanityImageUrl(ev?.siteSettings?.logo, 480) || ev?.siteSettings?.logoUrl || '/misc/new-year-inferno-logo.webp'
        return Promise.all([preloadImg(poster), preloadImg(logo)])
      })
      .catch(() => preloadImg('/edities/new-year-inferno-2026.webp?v=1796712672')),
    loadPublicEvents().catch(() => null),
  ]).then(() => undefined)

  window.__INFERNO_DATA_READY__ = Promise.race([
    work,
    new Promise<void>(resolve => setTimeout(resolve, 2500)),
  ])
  return window.__INFERNO_DATA_READY__
}

const DEFAULT_GALLERY = [
  { url: '/sfeer/sfeer-07.jpg?v=3ff7a2e5', caption: 'Everyone knows the chorus.', alt: 'A guest sings along with her arm in the air' },
  { url: '/sfeer/sfeer-08.jpg?v=cc5ad636', caption: 'Just one more, then.', alt: 'Friends together at the bar at NEW YEAR INFERNO' },
  { url: '/sfeer/sfeer-30.jpg?v=95305a6f', caption: 'Summer evening.', alt: 'A group of friends poses in the evening sun in front of the stage' },
  { url: '/sfeer/sfeer-12.jpg?v=eda73468', caption: 'This is where you want to be.', alt: 'Guests laughing and dancing together' },
  { url: '/sfeer/sfeer-13.jpg?v=6e0a163b', caption: 'Under the letters.', alt: 'Four guests pose under the NEW YEAR INFERNO light-up letters' },
  { url: '/sfeer/sfeer-14.jpg?v=a5806e0c', caption: 'Together.', alt: 'A group of friends poses at NEW YEAR INFERNO' },
  { url: '/sfeer/sfeer-09.jpg?v=fef74fed', caption: 'The whole crew came.', alt: 'A large group of friends poses in front of the stage' },
  { url: '/sfeer/sfeer-10.jpg?v=e7655225', caption: 'A quick breath outside.', alt: 'Four guests stand arm in arm outside' },
  { url: '/sfeer/sfeer-11.jpg?v=780a703d', caption: 'In the sun, too.', alt: 'Guests in white at long tables outdoors' },
  { url: '/sfeer/sfeer-15.jpg?v=ad8257fb', caption: 'Until next Friday?', alt: 'Guests together in a photo at NEW YEAR INFERNO' },
]

const DEFAULT_COLLECTIBLES = [
  {
    code: '01 / NEW YEAR INFERNO',
    title: 'The night.',
    caption: 'A night at NEW YEAR INFERNO.',
    url: '/sfeer/sfeer-20-480.webp?v=8e54391a',
    srcset: '/sfeer/sfeer-20-320.webp?v=762e2f4f 320w, /sfeer/sfeer-20-480.webp?v=8e54391a 480w',
    alt: 'Friends together at the bar at NEW YEAR INFERNO',
  },
  {
    code: '02 / NEW YEAR INFERNO',
    title: 'Out together.',
    caption: 'Singing, laughing, one more round.',
    url: '/sfeer/sfeer-12-480.webp?v=abfb44ae',
    srcset: '/sfeer/sfeer-12-320.webp?v=e788cd1d 320w, /sfeer/sfeer-12-480.webp?v=abfb44ae 480w',
    alt: 'Guests laughing and dancing together',
  },
  {
    code: '03 / NEW YEAR INFERNO',
    title: 'Together.',
    caption: 'A Friday at The Mirror Room.',
    url: '/sfeer/sfeer-14-480.webp?v=d1bf5741',
    srcset: '/sfeer/sfeer-14-320.webp?v=c61ae500 320w, /sfeer/sfeer-14-480.webp?v=d1bf5741 480w',
    alt: 'A group of friends poses at NEW YEAR INFERNO',
  },
]

const LEGACY_TEMPLATE_PARTNER_RE = /extend-your-hair|zoetermeerse|francesca-kookt|mondverzorger|hardware-point|schildersbedrijf|de-groot|le-auto|zenzu/i

const DEFAULT_PARTNERS: Array<{ name: string; logoUrl: string; invertOnDark: boolean; keepTones: boolean }> = []

export function HomePage() {
  useEffect(() => {
    ensureHeroDataPreload()
  }, [])
  useStylesheet('/assets/main-DpVtrRou.css')
  useModuleScript('/assets/main-ASYncNpP.js?v=1796712672')

  const [content, setContent] = useState<SanityEvent | null>(null)
  const [liveTickets, setLiveTickets] = useState<TicketOption[] | null>(null)
  const [selectedTicket, setSelectedTicket] = useState<TicketOption | null>(null)
  const paymentParams = new URLSearchParams(window.location.search)
  const paymentSuccess = paymentParams.get('payment') === 'success'
  const paymentProcessing = paymentParams.get('payment') === 'processing'
  const processingOrderId = paymentParams.get('orderId')
  const paymentEmail = paymentParams.get('email') || ''
  const paidTicketNumber = paymentParams.get('ticketNumber')
  const paidDownloadUrl = paymentParams.get('downloadUrl')
  const [paymentMessage, setPaymentMessage] = useState('Confirming your payment…')

  useEffect(() => {
    if (!paymentProcessing || !processingOrderId) return
    let cancelled = false
    let attempts = 0
    const check = async () => {
      if (cancelled) return
      attempts += 1
      try {
        const response = await fetch(`${API}/orders/status?orderId=${encodeURIComponent(processingOrderId)}`, { cache: 'no-store' })
        const status = await response.json()
        if (status.status === 'paid' && status.ticketNumber && status.downloadUrl) {
          const next = new URL(window.location.href)
          next.searchParams.set('payment', 'success')
          next.searchParams.set('ticketNumber', status.ticketNumber)
          if (paymentEmail) next.searchParams.set('email', paymentEmail)
          next.searchParams.set('downloadUrl', status.downloadUrl.startsWith('http') ? status.downloadUrl : `${API}${status.downloadUrl}`)
          window.location.replace(next.toString())
          return
        }
        setPaymentMessage(attempts < 30 ? 'Payment received. Preparing your QR ticket…' : 'Payment is still being confirmed. Please check your email shortly.')
      } catch {
        setPaymentMessage('Payment received. Preparing your QR ticket…')
      }
      if (!cancelled && attempts < 30) window.setTimeout(check, 1500)
    }
    check()
    return () => { cancelled = true }
  }, [paymentProcessing, processingOrderId, paymentEmail])

  useEffect(() => {
    if (!paymentSuccess || !paidDownloadUrl || !paidTicketNumber) return
    const marker = `inferno-auto-download:${paidTicketNumber}`
    if (window.sessionStorage.getItem(marker)) return
    window.sessionStorage.setItem(marker, '1')
    const timer = window.setTimeout(() => {
      const link = document.createElement('a')
      link.href = paidDownloadUrl
      link.download = `${paidTicketNumber}.pdf`
      link.target = '_blank'
      link.rel = 'noopener'
      document.body.appendChild(link)
      link.click()
      link.remove()
    }, 500)
    return () => window.clearTimeout(timer)
  }, [paymentSuccess, paidDownloadUrl, paidTicketNumber])

  useEffect(() => {
    window.__INFERNO_EVENT__ = {
      title: 'NEW YEAR INFERNO – New Year’s Eve 2026',
      shortTitle: 'Inferno',
      posterCaption: 'Live piano · sing-alongs',
      date: '2026-12-31T19:00:00+05:30',
      endDate: '2027-01-01T01:00:00+05:30',
      location: 'The Mirror Room, Bengaluru',
      address: 'Indiranagar, Bengaluru 560038',
      age: '25+',
    }

    loadSanityEvent()
      .then(sanityData => {
        if (!sanityData) return
        setContent(sanityData)
        window.__INFERNO_EVENT__ = {
          title: sanityData.title || 'NEW YEAR INFERNO – New Year’s Eve 2026',
          shortTitle: sanityData.shortTitle || 'Inferno',
          posterCaption: sanityData.bentoMood || 'Live piano · sing-alongs',
          date: sanityData.date || '2026-12-31T19:00:00+05:30',
          endDate: sanityData.endDate || '2027-01-01T01:00:00+05:30',
          location: `${sanityData.venue || 'The Mirror Room'}, ${sanityData.city || 'Bengaluru'}`,
          address: sanityData.address || 'Indiranagar, Bengaluru 560038',
          age: sanityData.ageRestriction || '25+',
        }
      })
      .catch(() => undefined)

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

  useEffect(() => {
    const stage = document.querySelector<HTMLElement>('.opening-stage')
    if (!stage) return

    let tag: HTMLElement | null = null
    let bl: HTMLElement | null = null
    let sc: HTMLElement | null = null
    let firstSpan: HTMLElement | null = null
    let lastSpan: HTMLElement | null = null
    let cutHeight = 40
    let prevB1 = ''
    let prevB2 = ''
    let raf = 0
    let settleUntil = performance.now() + 800

    const refreshRefs = () => {
      if (!tag) tag = document.querySelector<HTMLElement>('.ball-label--left .ball-label__tagline')
      if (!bl) bl = document.querySelector<HTMLElement>('.ball-label--left')
      if (!sc) sc = document.querySelector<HTMLElement>('.story-copy')
      if (sc && (!firstSpan || !lastSpan || !firstSpan.isConnected)) {
        const spans = sc.querySelectorAll<HTMLElement>('.story-cut > span')
        if (spans.length > 0) {
          firstSpan = spans[0]
          lastSpan = spans[spans.length - 1]
          cutHeight = firstSpan.offsetHeight || 40
        }
      }
    }

    const readTy = (el: HTMLElement | null): number => {
      if (!el) return 0
      const inlineTf = el.style.transform
      if (!inlineTf) return cutHeight
      if (inlineTf === 'none') return 0
      if (inlineTf.includes('%')) {
        const pct = /translate(?:Y|3d)\([^)]*?([-\d.]+)%/.exec(inlineTf)
        return pct ? (Math.abs(parseFloat(pct[1])) / 100) * cutHeight : cutHeight
      }
      const px = /translate(?:3d)?\([^,]*,\s*([-\d.]+)px|translateY\(([-\d.]+)px/.exec(inlineTf)
      return px ? Math.abs(parseFloat(px[1] || px[2] || '0')) : 0
    }

    const sync = () => {
      refreshRefs()
      const tagP = tag ? parseFloat(tag.style.getPropertyValue('--p') || '0') || 0 : 0
      const blOp = bl && bl.style.opacity !== '' ? parseFloat(bl.style.opacity) : 1
      const beat1 = Math.max(0, Math.min(1, tagP * blOp))

      let beat2 = 0
      if (sc && firstSpan) {
        const scOp = sc.style.opacity !== '' ? parseFloat(sc.style.opacity) || 0 : 0
        if (scOp > 0.005) {
          const rFirst = Math.max(0, Math.min(1, 1 - readTy(firstSpan) / (cutHeight * 0.9)))
          const rLast = lastSpan && lastSpan !== firstSpan
            ? Math.max(0, Math.min(1, 1 - readTy(lastSpan) / (cutHeight * 0.9)))
            : rFirst
          beat2 = Math.max(0, Math.min(1, scOp * (rFirst * 0.35 + rLast * 0.65) * (1 - Math.min(1, beat1 * 2))))
        }
      }

      const b1Str = beat1.toFixed(3)
      const b2Str = beat2.toFixed(3)
      if (b1Str !== prevB1) {
        prevB1 = b1Str
        stage.style.setProperty('--beat1-p', b1Str)
      }
      if (b2Str !== prevB2) {
        prevB2 = b2Str
        stage.style.setProperty('--beat2-p', b2Str)
      }
    }

    const step = (now: number) => {
      raf = 0
      sync()
      if (now < settleUntil) {
        raf = requestAnimationFrame(step)
      }
    }

    const bump = (duration = 450) => {
      settleUntil = Math.max(settleUntil, performance.now() + duration)
      if (!raf) raf = requestAnimationFrame(step)
    }

    const onScroll = () => bump(500)
    const onResize = () => {
      if (firstSpan) cutHeight = firstSpan.offsetHeight || 40
      bump(300)
    }

    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onResize, { passive: true })
    bump(900)

    return () => {
      cancelAnimationFrame(raf)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onResize)
    }
  }, [])

  const splitStory = (() => {
    const rawTitle = (content?.storyTitle || '').trim()
    const rawAccent = (content?.storyAccent || '').trim()
    if (!rawTitle) return { lead: 'For the love of', accent: rawAccent || 'live music.' }
    if (rawAccent && !rawTitle.toLowerCase().endsWith(rawAccent.toLowerCase())) {
      return { lead: rawTitle, accent: rawAccent }
    }
    const words = rawTitle.split(/\s+/)
    if (words.length >= 3) {
      return { lead: words.slice(0, -2).join(' '), accent: words.slice(-2).join(' ') }
    }
    return { lead: rawTitle, accent: '' }
  })()

  const brandTitle = content?.title || 'NEW YEAR INFERNO'
  const editionSubtitle = content?.editionSubtitle || 'New Year’s Eve 2026'
  const shortTitle = content?.shortTitle || 'Inferno'
  const venue = content?.venue || 'The Mirror Room'
  const neighborhood = content?.neighborhood || 'Indiranagar'
  const city = content?.city || 'Bengaluru'
  const ageRestriction = content?.ageRestriction || '25+'
  const siteCopy = content?.siteSettings
  const timeLabel = content?.timeLabel || '7:00 PM onwards'
  const mapsUrl = content?.mapsUrl || 'https://www.google.com/maps/search/?api=1&query=Indiranagar%2C+Bengaluru'
  const locationImageUrl = sanityImageUrl(content?.locationImage, 1200) || content?.locationImageUrl
  const igHandle = content?.instagramHandle || content?.siteSettings?.instagramHandle || '@surya.groups'
  const igUrl = content?.instagramUrl || content?.siteSettings?.instagramUrl || 'https://www.instagram.com/surya.groups/'
  const djLightsOn = content?.djLightsEnabled !== false
  const heroWords = [
    content?.heroTitle || content?.heroWords?.[0] || 'Shine.',
    content?.heroAccent || content?.heroWords?.[1] || 'Dance.',
    content?.heroFinalWord || content?.heroWords?.[2] || 'Enjoy.',
  ]
  const posterUrl = sanityImageUrl(content?.posterImage, 1080) || content?.posterUrl || '/edities/new-year-inferno-2026.webp?v=1796712672'
  const discoBallImageUrl = content?.heroBallImageUrl || '/misc/discoball-render.webp?v=05f8c203'
  const discoBallImageSet = content?.heroBallImageUrl ? undefined : '/misc/discoball-render-400.webp?v=43ff4024 400w, /misc/discoball-render.webp?v=05f8c203 574w'

  const evDateObj = content?.date ? new Date(content.date) : new Date('2026-12-31T19:00:00+05:30')
  const heroDateText = evDateObj.toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Asia/Kolkata',
  })
  const fullDateText = evDateObj.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  })
  const agendaWeekday = evDateObj.toLocaleDateString('en-IN', { weekday: 'long', timeZone: 'Asia/Kolkata' })
  const agendaDay = evDateObj.toLocaleDateString('en-IN', { day: 'numeric', timeZone: 'Asia/Kolkata' })
  const agendaMonth = evDateObj.toLocaleDateString('en-IN', { month: 'long', timeZone: 'Asia/Kolkata' })
  const agendaYear = evDateObj.toLocaleDateString('en-IN', { year: 'numeric', timeZone: 'Asia/Kolkata' })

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

  const gallery = content?.galleryItems?.length
    ? content.galleryItems.map(item => ({
      url: sanityImageUrl(item.image, 800) || item.url || '/sfeer/sfeer-07.jpg',
      caption: item.caption,
      alt: item.alt || item.caption,
    }))
    : DEFAULT_GALLERY

  const collectibles = content?.socialCollectibles?.length === 3
    ? content.socialCollectibles.map((c, idx) => ({
      code: c.code || `0${idx + 1} / NEW YEAR INFERNO`,
      title: c.title,
      caption: c.caption,
      url: sanityImageUrl(c.image, 480) || c.url || DEFAULT_COLLECTIBLES[idx].url,
      srcset: undefined,
      alt: c.alt || c.title,
    }))
    : DEFAULT_COLLECTIBLES

  const partners = (
    content?.partners?.length
      ? content.partners.map(p => ({
        name: p.name,
        logoUrl: sanityImageUrl(p.logo, 600) || p.logoUrl || '',
        invertOnDark: Boolean(p.invertOnDark),
        keepTones: Boolean(p.keepTones),
      }))
      : DEFAULT_PARTNERS
  ).filter(p => !LEGACY_TEMPLATE_PARTNER_RE.test(`${p.name} ${p.logoUrl}`))

  const faqItems = content?.faqItems?.length
    ? content.faqItems
    : [
      {
        question: 'How do I get tickets?',
        answer: 'Select a ticket tier above to complete secure Razorpay checkout. Your QR-coded PDF pass is generated immediately and emailed to you.',
        linkLabel: 'To the next edition',
        linkHref: '#tickets',
      },
      {
        question: 'Are there VIP tickets?',
        answer: 'Yes. VIP tickets cost ₹1,899 and general tickets cost ₹1,399.',
        linkLabel: 'Ask about a VIP table',
        linkHref: '/contact.html?onderwerp=vip',
      },
      {
        question: 'Is there a dress code?',
        answer: content?.dressCode || 'Come as you are — though a little shine is always welcome.',
      },
      {
        question: `Why ${ageRestriction}?`,
        answer: `Catch up, sing and dance with people your own age. ${brandTitle} is a night for everyone aged ${ageRestriction}.`,
      },
      {
        question: 'Can I pay at the door?',
        answer: 'That depends on the edition and availability. Check the announcement before you come.',
      },
    ]

  const saleStatusLabel =
    content?.saleStatus === 'sold_out'
      ? content?.ticketSoldOutLabel || 'Sold out'
      : content?.saleStatus === 'coming_soon'
        ? content?.ticketComingSoonLabel || 'Tickets coming soon'
        : content?.saleStatus === 'closed'
          ? content?.ticketClosedLabel || 'Ticket sales closed'
          : content?.ticketEyebrow || 'Tickets'
  const saleIsOpen = !content?.saleStatus || content.saleStatus === 'open'
  const unavailableTicketLabel = content?.saleStatus === 'coming_soon'
    ? content.ticketComingSoonLabel || 'Tickets coming soon'
    : content?.saleStatus === 'closed'
      ? content.ticketClosedLabel || 'Ticket sales closed'
      : content?.ticketSoldOutLabel || 'Sold out'
  const heroStageFacts = content?.heroStageFacts?.length === 4
    ? content.heroStageFacts
    : [
      { label: 'DOORS OPEN', value: timeLabel },
      { label: 'SOUND', value: 'Live DJs & Anthems' },
      { label: 'MIDNIGHT', value: 'Countdown Drop' },
      { label: 'ENTRY', value: `${ageRestriction} · Curated Crowd` },
    ]

  const ballLabels =
    content?.ballLabels?.length === 3
      ? content.ballLabels
      : [
        { word: heroWords[0], tagline: 'All eyes on you.', detail: undefined },
        { word: heroWords[1], tagline: 'Till the lights come on.', detail: undefined },
        { word: heroWords[2], tagline: "Like it's your last Friday.", detail: undefined },
      ]
  const archivePreviews =
    content?.archivePreviewCards?.length === 3
      ? content.archivePreviewCards.map((c, idx) => ({
        title: c.title || ['Dandiya Mahotsav.', 'Rang Ishq De.', 'Sunstorm.'][idx],
        img:
          sanityImageUrl(c.image, 640) || c.url ||
          ['/events/dandiya-mahotsav-640.webp', '/events/rang-ishq-de-640.webp', '/events/sunstorm-640.webp'][idx],
      }))
      : [
        { title: 'Dandiya Mahotsav.', img: '/events/dandiya-mahotsav-640.webp' },
        { title: 'Rang Ishq De.', img: '/events/rang-ishq-de-640.webp' },
        { title: 'Sunstorm.', img: '/events/sunstorm-640.webp' },
      ]

  return (
    <>
      {paymentSuccess && (
        <div className="inf-payment-success inf-checkout-modal" role="dialog" aria-modal="true" aria-labelledby="inf-payment-success-title">
          <div className="inf-checkout-shell inf-payment-success__card">
            <button className="inf-close" type="button" aria-label="Close payment confirmation" onClick={() => window.history.replaceState({}, '', window.location.pathname)}><X size={18} /></button>
            <div className="inf-modal-heading"><span>NEW YEAR INFERNO · OFFICIAL PASS</span><h1 id="inf-payment-success-title">Pass <em>confirmed.</em></h1></div>
            <div className="inf-issued-banner"><CheckCircle2 size={22} /><div><strong>Payment successful</strong><small>1 × Ticket · {paymentEmail ? `Sent to ${paymentEmail}` : 'QR PDF ready'}</small></div></div>
            <div className="inf-issued-list">
              <div className="inf-issued-card">
                <div><span className="inf-eyebrow">PASS NUMBER</span><strong>{paidTicketNumber}</strong></div>
                <div className="inf-issued-actions">
                  {paidDownloadUrl && <a className="inf-btn-gold" href={paidDownloadUrl} download={`${paidTicketNumber}.pdf`}><Download size={15} /> DOWNLOAD PDF</a>}
                  {paidDownloadUrl && <a className="inf-btn-outline" href={`${paidDownloadUrl}&inline=1`} target="_blank" rel="noopener" title="Open PDF in new tab"><ExternalLink size={14} /></a>}
                </div>
              </div>
            </div>
            <button type="button" className="inf-btn-outline" style={{ width: '100%' }} onClick={() => window.history.replaceState({}, '', window.location.pathname)}>DONE</button>
            <p className="inf-status-msg is-success">Confirmed! Your QR PDF pass is ready below{paymentEmail ? ` and emailed to ${paymentEmail}.` : ' and emailed to you.'}</p>
          </div>
        </div>
      )}
      {paymentProcessing && (
        <div className="inf-payment-success" role="status" aria-live="polite">
          <div className="inf-payment-success__card">
            <div className="inf-payment-success__spinner" aria-hidden="true" />
            <p className="inf-payment-success__kicker">PAYMENT RECEIVED</p>
            <h1>Preparing your ticket.</h1>
            <p>{paymentMessage}</p>
            <p className="inf-payment-success__small">You can stay on this page. Your QR PDF will appear automatically when it is ready.</p>
          </div>
        </div>
      )}
      <div className="preloader" role="status">
        <div className="preloader__inner">
          <span className="preloader__mark" aria-hidden="true">
            {brandTitle}
          </span>
          <span className="preloader__count" aria-hidden="true">
            <b data-preloader-count>0</b>
            <i>%</i>
          </span>
          <span className="preloader__line" aria-hidden="true">
            <i />
          </span>
          <span className="preloader__label">{content?.preloaderLabel || 'Setting up the night'}</span>
        </div>
      </div>

      <a className="skip-link" href="#avond">
        {siteCopy?.skipLinkLabel || 'Skip to content'}
      </a>
      <div className="ambience" aria-hidden="true" />
      <div className="hero-atmosphere" aria-hidden="true" />
      <h1 id="brand-title" className="brand-title">
        <span>{brandTitle.replace(/ /g, '\u00A0')}</span>
      </h1>
      <div className="scene" aria-hidden="true" />

      <SiteNav activePage="home" event={content} />

      <main>
        <section className="opening" aria-labelledby="brand-title">
          <div className="opening-stage">
            <span className="opening-viewport" aria-hidden="true" />
            <div className="hero-grain" aria-hidden="true" />
            {djLightsOn && (
              <div className="dj-lights" aria-hidden="true">
                <span className="glow g1" />
                <span className="glow g2" />
                <span className="glow g3" />
                <span className="beam b1" />
                <span className="beam b2" />
                <span className="beam b3" />
                <span className="beam b4" />
              </div>
            )}

            <div className="hero-content">
              <div className="hero-words" aria-label={heroWords.join(' ')}>
                <span className="hero-word word-shine">{heroWords[0]}</span>
                <span className="hero-word word-dance">{heroWords[1]}</span>
                <span className="hero-word word-enjoy">{heroWords[2]}</span>
              </div>
              <div className="hero-copy">
                {content?.eyebrow && <p className="eyebrow hero-eyebrow">{content.eyebrow}</p>}
                <p>
                  {content?.heroCopy ? (
                    (() => {
                      let copy = content.heroCopy.trim().replace(/\bFIRST CHAT\b/gi, 'FIRST NIGHT')
                      if (/\bALL OF LAST$/i.test(copy)) copy = `${copy} YEAR.`
                      return copy
                    })()
                  ) : (
                    <>
                      ONE STAGE, ONE CROWD, ONE COUNTDOWN.
                      <br />
                      LET’S MAKE THE FIRST NIGHT OF THE NEW YEAR
                      <br />
                      LOUDER THAN ALL OF LAST YEAR.
                    </>
                  )}
                </p>
                <div className="hero-actions">
                  <a className="button" data-hero-ticket href="#tickets">
                    {content?.heroCtaLabel || 'The next edition'}{' '}
                  </a>
                </div>
              </div>
            </div>

            <a className="hero-poster" href="#tickets" data-hero-poster>
              <span className="hero-poster__label">
                <span className="hero-poster__kicker">{content?.heroPosterKicker || 'Next edition'}</span>
                <span className="hero-poster__date">{heroDateText}</span>
              </span>
              <span className="hero-poster__frame">
                <img
                  src={posterUrl}
                  srcSet={!content?.posterImage && !content?.posterUrl ? '/edities/new-year-inferno-2026-200.webp?v=1796712672 200w, /edities/new-year-inferno-2026-320.webp?v=1796712672 320w, /edities/new-year-inferno-2026-640.webp?v=1796712672 640w, /edities/new-year-inferno-2026.webp?v=1796712672 1080w' : undefined}
                  sizes="(max-width: 560px) 96px, (max-width: 900px) 108px, 196px"
                  alt={`${brandTitle} — ${editionSubtitle}`}
                  width={640}
                  height={800}
                  decoding="async"
                />
                <span className="hero-poster__caption" aria-hidden="true">
                  {content?.posterCaption || 'See you Friday?'}
                </span>
              </span>
            </a>

            <div className="ball-labels" aria-hidden="true">
              <div className="stage-beat-layer stage-beat-layer--one">
                <div className="stage-beat-top">
                  <span className="stage-beat-kicker">{brandTitle} · {editionSubtitle}</span>
                  <span className="stage-beat-sub">{fullDateText} · {venue}, {city}</span>
                </div>
                <div className="stage-orbital-halo" />
              </div>

              <div className="ball-label ball-label--left">
                <span className="ball-label__word-slot">{ballLabels[0].word || heroWords[0]}</span>
                <span className="ball-label__tagline">
                  {ballLabels[0].tagline || 'All eyes on you.'}
                  <small className="ball-tagline-detail">{ballLabels[0].detail || `31 Dec · ${timeLabel}`}</small>
                </span>
              </div>
              <div className="ball-label ball-label--right">
                <span className="ball-label__word-slot">{ballLabels[1].word || heroWords[1]}</span>
                <span className="ball-label__tagline">
                  {ballLabels[1].tagline || 'Till the lights come on.'}
                  <small className="ball-tagline-detail">{ballLabels[1].detail || 'Live DJs · Midnight drop'}</small>
                </span>
              </div>
              <div className="ball-label ball-label--bottom">
                <span className="ball-label__word-slot">{ballLabels[2].word || heroWords[2]}</span>
                <span className="ball-label__tagline">
                  {ballLabels[2].tagline || "Like it's your last Friday."}
                  <small className="ball-tagline-detail">{ballLabels[2].detail || `${venue} · ${neighborhood}, ${city} · ${ageRestriction}`}</small>
                </span>
              </div>
            </div>

            <div className="stage-beat-layer stage-beat-layer--two" aria-hidden="true">
              <div className="stage-beat-top">
                <span className="stage-beat-kicker">{content?.heroStageKicker || 'THE NIGHT · ONE STAGE · ONE CROWD'}</span>
                <span className="stage-beat-sub">{venue} · {neighborhood}, {city}</span>
              </div>
              <div className="stage-orbital-halo stage-orbital-halo--warm" />
              <div className="stage-beat-bottom-bar">
                {heroStageFacts.map((fact, index) => (
                  <span key={index}>
                    <b>{fact.label}</b>
                    {fact.value}
                  </span>
                ))}
              </div>
            </div>

            <button
              className="ball-control hero-ball"
              type="button"
              aria-label={content?.heroBallAriaLabel || 'Make the mirror tiles move. Use the arrow keys or Enter.'}
            >
              <img
                className="ball-fallback"
                src={discoBallImageUrl}
                srcSet={discoBallImageSet}
                sizes="(max-width: 560px) 70vw, (max-width: 900px) 44vw, 50vw"
                alt={content?.heroBallAlt || ''}
                width={574}
                height={574}
                decoding="async"
              />
              <span className="ball-hint">{content?.heroBallHint || 'Touch the night.'}</span>
            </button>

            <div className="story-copy" aria-hidden="true" />
            <span className="scroll-note" aria-hidden="true">
              {content?.scrollNote || content?.tagline || 'Shine · Dance · Enjoy'} <span />
            </span>
          </div>
        </section>

        <section className="story-readable section-width" aria-labelledby="story-readable-title">
          <h2 id="story-readable-title">
            {splitStory.lead}
            {splitStory.accent && (
              <>
                <br />
                <em>{splitStory.accent}</em>
              </>
            )}
          </h2>
          <p>
            {content?.storyCopy ? (
              content.storyCopy
            ) : (
              <>
                A good drink.
                <br />
                Together.
              </>
            )}
          </p>
        </section>

        <section className="ticketshop" id="tickets" aria-labelledby="tickets-title">
          <div className="ticketshop__inner">
            <div className="shop" data-shop data-react-shop="true" data-sale={content?.saleStatus || 'open'}>
              <header className="ticketshop__head">
                <span className="eyebrow" data-shop-status>
                  {content?.ticketEyebrow || saleStatusLabel}
                </span>
                <h2 id="tickets-title" data-ticket-title>
                  {brandTitle}
                  <span className="title-dash"> – </span>
                  <span className="title-edition">{editionSubtitle}</span>
                </h2>
              </header>

              <p className="shop__when" data-event-details>
                {fullDateText}&nbsp;· {timeLabel}&nbsp;· {venue}, {city}&nbsp;· {ageRestriction}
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
                {content?.ticketFineprint || 'Tap a ticket tier above to book securely via Razorpay.'}
              </p>
              <p className="shop__remind">
                <a className="text-link" data-calendar-link hidden>
                  {content?.calendarLabel || 'Add to calendar'}
                </a>
              </p>
              <a className="text-link ticketshop__archive" href="/edities.html">
                {content?.ticketArchiveLinkLabel || 'Look back at previous editions'}{' '}
              </a>
            </div>
          </div>
        </section>

        <section className="bento-section section-width" id="avond" aria-labelledby="bento-title">
          <div className="bento-stage">
            <header className="section-heading">
              <div>
                <h2 id="bento-title">{content?.bentoHeading || 'It all comes together.'}</h2>
              </div>
            </header>

            <div className="bento">
              <a className="card edition-card" href="#tickets" data-bento-tilt>
                <span className="edition-cartridge">
                  <svg className="cartridge-shell" viewBox="0 0 210 230" fill="none" aria-hidden="true" focusable="false">
                    <defs>
                      <linearGradient id="cartridge-plastic" x1="18" y1="0" x2="193" y2="235" gradientUnits="userSpaceOnUse">
                        <stop stopColor="#b9b3a7" />
                        <stop offset=".35" stopColor="#99958e" />
                        <stop offset="1" stopColor="#77736e" />
                      </linearGradient>
                      <linearGradient id="cartridge-rim" x2="0" y2="230" gradientUnits="userSpaceOnUse">
                        <stop stopColor="#ddd6c8" />
                        <stop offset="1" stopColor="#514d47" />
                      </linearGradient>
                      <pattern id="cartridge-ribs" width="210" height="5" patternUnits="userSpaceOnUse">
                        <path d="M0 1h210" stroke="#56524d" strokeWidth="2" />
                        <path d="M0 3h210" stroke="#d0c9bd" strokeOpacity=".65" />
                      </pattern>
                    </defs>
                    <path d="M8 3h181v10h12q6 0 6 6v201q0 7-7 7H9q-6 0-6-6V9q0-6 5-6Z" fill="#514d47" transform="translate(2 2)" />
                    <path d="M8 2h181v10h12q6 0 6 6v201q0 7-7 7H9q-6 0-6-6V8q0-6 5-6Z" fill="url(#cartridge-plastic)" stroke="url(#cartridge-rim)" strokeWidth="2" />
                    <path d="M5 17h201v23H5z" fill="url(#cartridge-ribs)" />
                    <rect x="26" y="13" width="157" height="31" rx="15.5" fill="#98948d" stroke="#c8c1b6" strokeOpacity=".7" />
                    <path d="M13 62v144M197 62v144" stroke="#67635d" strokeWidth="2" />
                    <path d="M15 62v144M199 62v144" stroke="#c6beb0" strokeOpacity=".45" />
                    <rect x="23" y="50" width="164" height="153" rx="7" fill="#68645e" stroke="#cac3b6" strokeWidth="1.5" />
                    <path d="M91 212h28l-14 12-14-12Z" fill="#827d75" stroke="#c3baac" strokeWidth="1" />
                  </svg>
                  <span className="cartridge-brand" aria-hidden="true">
                    {brandTitle}
                  </span>
                  <span className="cartridge-label">
                    <span className="cartridge-label-side" aria-hidden="true">
                      {content?.cartridgeTopLabel || 'SHINE · DANCE · ENJOY'}
                    </span>
                    <img
                      className="edition-poster"
                      data-edition-poster
                      src={posterUrl}
                      alt={`Poster ${brandTitle}`}
                      loading="eager"
                      width={1080}
                      height={1350}
                      decoding="async"
                    />
                    <span className="cartridge-label-side" aria-hidden="true">
                      {content?.cartridgeBottomLabel || 'FRIDAY NIGHT EDITION'}
                    </span>
                  </span>
                </span>
                <div className="card-foot">
                  <div>
                    <span className="eyebrow" data-edition-mood>
                      {content?.bentoMood || 'Live piano · sing-alongs'}
                    </span>
                    <h3 data-bento-title>{shortTitle}</h3>
                  </div>
                </div>
              </a>

              <a className="card archive-card" href="/edities.html">
                <div className="archive-prints" aria-hidden="true">
                  {archivePreviews.map((p, idx) => (
                    <figure key={idx}>
                      <img src={p.img} alt="" loading="lazy" width={640} height={800} decoding="async" />
                      <figcaption>{p.title}</figcaption>
                    </figure>
                  ))}
                </div>
                <div className="card-foot">
                  <h3>{content?.archiveCardTitle || 'Our events'}</h3>
                </div>
              </a>

              <div className="card agenda-card">
                <header className="agenda-head">
                  <a className="agenda-all-editions" href="/edities.html">
                    {siteCopy?.allEditionsLabel || 'All editions'}
                  </a>
                </header>
                <div className="agenda-ticket-stage" data-ticket-stage>
                  <div className="agenda-ticket-shadow" aria-hidden="true" />
                  <div className="agenda-ticket-back agenda-ticket-back--far" aria-hidden="true">
                    <span>{brandTitle}</span>
                    <i>{siteCopy?.admitOneLabel || 'ADMIT ONE'}</i>
                  </div>
                  <div className="agenda-ticket-back agenda-ticket-back--near" aria-hidden="true">
                    <span>{brandTitle}</span>
                    <i>{siteCopy?.admitOneLabel || 'ADMIT ONE'}</i>
                  </div>
                  <a className="agenda-ticket" href="#tickets" aria-describedby="agenda-ticket-status">
                    <span className="agenda-ticket-foil" aria-hidden="true" />
                    <span className="agenda-ticket-grain" aria-hidden="true" />
                    <span className="agenda-ticket-glare" aria-hidden="true" />
                    <span className="agenda-ticket-main">
                      <span className="agenda-ticket-presenter">{brandTitle} PRESENTS</span>
                      <strong className="agenda-ticket-title" data-bento-title>
                        {shortTitle}
                      </strong>
                      <time className="agenda-ticket-date" data-agenda-date dateTime={evDateObj.toISOString()}>
                        <span data-agenda-weekday>{agendaWeekday}</span> <b data-agenda-day>{agendaDay}</b>{' '}
                        <span data-agenda-month>{agendaMonth}</span> <span data-agenda-year>{agendaYear}</span>
                      </time>
                      <span className="agenda-ticket-time" data-agenda-time>
                        {timeLabel}
                      </span>
                      <span className="agenda-ticket-place" data-agenda-place>
                        {venue}, {city} · {ageRestriction}
                      </span>
                    </span>
                    <span className="agenda-ticket-stub" aria-hidden="true">
                      <span className="agenda-ticket-year" data-agenda-year>
                        {agendaYear}
                      </span>
                      <span className="agenda-ticket-admit">{siteCopy?.admitOneLabel || 'ADMIT ONE'}</span>
                    </span>
                  </a>
                </div>
                <div className="agenda-ticket-footer">
                  <span id="agenda-ticket-status" data-bento-ticket-status>
                    {content?.ticketsOnSaleLabel || 'Tickets on sale'}
                  </span>
                </div>
              </div>

              <div className="card disco-card">
                <button
                  className="ball-control dock-ball"
                  type="button"
                  aria-label={content?.heroBallAriaLabel || 'Play with the disco ball. Use the arrow keys or Enter.'}
                >
                  <img
                    className="ball-fallback"
                    src={discoBallImageUrl}
                    srcSet={discoBallImageSet}
                    sizes="(max-width: 560px) 48vw, (max-width: 900px) 32vw, 304px"
                    alt={content?.heroBallAlt || ''}
                    loading="lazy"
                    width={574}
                    height={574}
                    decoding="async"
                  />
                </button>
                <div className="card-foot">
                  <h3>{content?.discoTitle || 'The disco ball'}</h3>
                  <a className="disco-caption passage-link" href="#herinneringen">
                    {content?.discoLinkLabel || 'Follow the mirrors'}{' '}
                  </a>
                </div>
                <span className="touch-caption" aria-hidden="true">
                  {content?.discoTouchCaption || 'Move across the mirrors'}{' '}
                </span>
                <button
                  className="since-tile"
                  type="button"
                  aria-label={`${brandTitle}, since ${content?.sinceYear || '2025'}. Tap to make the mirrors dance.`}
                >
                  <span className="eyebrow">{siteCopy?.sinceLabel || 'Since'}</span>
                  <span className="since-year" data-since-year>
                    {content?.sinceYear || '2025'}
                  </span>
                  <canvas aria-hidden="true" />
                </button>
              </div>

              <div className="card instagram-card" id="instagram">
                <a className="instagram-profile" href={igUrl} target="_blank" rel="noopener">
                  <img src={content?.instagramAvatarUrl || '/bento/surya-groups-avatar.webp'} alt={content?.instagramAvatarAlt || ''} loading="lazy" width={112} height={112} />
                  <div>
                    <h3>{igHandle}</h3>
                    <p>{content?.instagramTagline || 'In between Fridays, too.'}</p>
                    <p className="instagram-stats" data-ig-stats />
                  </div>
                </a>
                <div className="social-collectibles" aria-label={`Three moments of ${brandTitle}`}>
                  {collectibles.map((item, idx) => (
                    <article className="social-collectible" data-bento-tilt key={idx}>
                      <div className="collectible-tilt">
                        <div className="collectible-turn">
                          <button
                            type="button"
                            className="collectible-front"
                            data-photo-flip
                            aria-expanded="false"
                            aria-controls={`social-card-${idx + 1}`}
                            aria-label={`Flip photo: ${item.title}`}
                          >
                            <img
                              src={item.url}
                              srcSet={item.srcset}
                              sizes="(max-width: 560px) 238px, (max-width: 900px) 204px, 199px"
                              alt={item.alt}
                              loading="lazy"
                              width={480}
                              height={411}
                              decoding="async"
                            />
                            <span className="collectible-foil" aria-hidden="true" />
                            <span className="collectible-caption">
                              <small>{item.code}</small>
                              <strong>{item.title}</strong>
                              <span aria-hidden="true">{siteCopy?.socialFlipLabel || 'Flip'} </span>
                            </span>
                          </button>
                          <div className="collectible-back" id={`social-card-${idx + 1}`} aria-hidden="true">
                            <p>{item.caption}</p>
                            <a className="text-link" href={igUrl} target="_blank" rel="noopener">
                              {siteCopy?.socialMoreLabel || 'More on Instagram'}{' '}
                            </a>
                            <button type="button" data-photo-back aria-label={`Show the front: ${item.title}`}>
                              {siteCopy?.socialBackLabel || 'Back'}
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
                <span className="card-tag">
                  <span>{siteCopy?.socialTapHint || 'Tap a photo'} </span>
                </span>
              </div>

              <div className="card location-card">
                <div className="location-copy">
                  <h3>{venue}</h3>
                  <p>
                    {neighborhood}
                    <br />
                    {city}
                  </p>
                  <a className="text-link" href={mapsUrl} target="_blank" rel="noopener">
                    {siteCopy?.mapDirectionsLabel || 'Get directions'}{' '}
                  </a>
                </div>
                <div className="location-map">
                  {locationImageUrl && (
                    <img
                      src={locationImageUrl}
                      alt={content?.locationImageAlt || `${venue} in ${city}`}
                      loading="lazy"
                      decoding="async"
                      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', opacity: 0.58 }}
                    />
                  )}
                  <div className="location-tiles" aria-hidden="true" />
                  <a
                    className="location-marker"
                    href={mapsUrl}
                    target="_blank"
                    rel="noopener"
                    aria-label={`Get directions to ${venue}, ${neighborhood}`}
                  >
                    <span className="map-label">
                      {venue} <span>{content?.mapCaption || 'This is where Friday happens.'}</span>
                    </span>
                    <span className="map-pin" aria-hidden="true">
                      ✦
                    </span>
                  </a>
                  <a className="map-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">
                    © OpenStreetMap contributors
                  </a>
                </div>
              </div>

              <div className="card countdown-card">
                <div className="bento-clock" aria-hidden="true" />
                <p data-countdown>{content?.countdownDefaultText || 'A date to look forward to.'}</p>
                <a className="text-link calendar-link" data-calendar-link hidden>
                  {content?.calendarLabel || 'Add to calendar'}{' '}
                </a>
              </div>
            </div>
          </div>
        </section>

        <section className="hand-chapter" id="in-je-handen" aria-labelledby="hand-title">
          <div className="hand-stage">
            <div className="hand-copy">
              <h2 id="hand-title">
                {content?.handChapterTitle || (
                  <>
                    The night is
                    <br /> in your hands.
                  </>
                )}
              </h2>
            </div>
            <button
              className="ball-control hand-ball"
              type="button"
              aria-label={content?.handBallAriaLabel || 'Hold the disco ball to squeeze it. Hold Space or Enter.'}
            >
              <img
                className="hand-fallback"
                src={content?.handImageUrl || '/misc/hand-discobal-concept.jpg?v=5ea190f2'}
                alt={content?.handImageAlt || 'A bronze hand holds a disco ball'}
                loading="lazy"
                width={1254}
                height={1254}
              />
            </button>
            <span className="hand-hint" aria-hidden="true">
              {content?.handHint || (
                <>
                  Scroll to squeeze.
                  <br />
                  Or hold the ball.
                </>
              )}
            </span>
          </div>
        </section>

        <section className="passage" id="binnen" aria-label={content?.passageAriaLabel || 'From mirrors to memories'}>
          <div className="portal-frame" aria-hidden="true" />
          <div className="passage-caption" aria-hidden="true">
            <p data-passage-caption>{content?.passageCaption || 'Follow the mirrors.'}</p>
            <div className="passage-progress">
              <i />
            </div>
          </div>
          <a className="passage-skip text-link" href="#herinneringen">
            {content?.passageSkipLabel || 'Skip to the photos'}{' '}
          </a>
        </section>

        <section className="memories section-width" id="herinneringen" aria-labelledby="memories-title">
          <div className="memories-stage">
            <div className="wall-viewfinder" aria-hidden="true">
              <span className="vf__corner vf__corner--tl" />
              <span className="vf__corner vf__corner--tr" />
              <span className="vf__corner vf__corner--bl" />
              <span className="vf__corner vf__corner--br" />
              <span className="vf__thirds" />
              <span className="vf__focus" data-vf-focus>
                <b />
                <b />
                <b />
                <b />
              </span>
            </div>
            <header className="section-heading">
              <div>
                {(() => {
                  const title = (content?.memoriesTitle || 'You should’ve').trim()
                  const accent = (content?.memoriesAccent || 'there.').trim()
                  const needsBeen = /^you should['’]?ve$/i.test(title) && /^there[.!?]?$/i.test(accent)
                  return (
                    <h2 id="memories-title" tabIndex={-1}>
                      {title}
                      <br />
                      {needsBeen ? 'been ' : ''}
                      <em>{accent}</em>
                    </h2>
                  )
                })()}
              </div>
              <div className="gallery-navigation">
                <span data-gallery-count aria-live="polite">
                  01 / {String(gallery.length).padStart(2, '0')}
                </span>
                <button className="circle-button" type="button" data-gallery-prev aria-label={siteCopy?.galleryPreviousLabel || 'Previous photo'}>
                  {siteCopy?.galleryPreviousLabel || 'Previous'}
                </button>
                <button className="circle-button" type="button" data-gallery-next aria-label={siteCopy?.galleryNextLabel || 'Next photo'}>
                  {siteCopy?.galleryNextLabel || 'Next'}
                </button>
              </div>
            </header>

            <div className="gallery-frame">
              <div
                className="gallery"
                tabIndex={0}
                role="region"
                aria-label={`Memories of ${brandTitle}. Browse with the arrow keys.`}
              >
                {gallery.map((photo, idx) => (
                  <figure className="polaroid" key={idx}>
                    <div className="photo-select">
                      <img src={photo.url} alt={photo.alt} loading="lazy" width={640} height={548} decoding="async" />
                    </div>
                    <figcaption>{photo.caption}</figcaption>
                  </figure>
                ))}
              </div>
            </div>
            <p className="gallery-note">
              <span className="wall-scroll-hint">{content?.galleryScrollHint || 'Scroll through the night'} · </span>
              {content?.memoriesNote || 'The faces. The Friday. The feeling that stays.'}
            </p>
          </div>
        </section>

        <section className="floor-landing" id="dansvloer" aria-labelledby="floor-title">
          <div className="floor-horizon" aria-hidden="true" />
          <div className="floor-fallback" aria-hidden="true">
            <i />
          </div>
          <div className="floor-copy">
            <h2 id="floor-title">{content?.floorTitle || 'The floor is ours.'}</h2>
            <a className="button" data-hero-ticket href="#tickets">
              {content?.floorCtaLabel || 'The next edition'}{' '}
            </a>
          </div>
        </section>

        <section className="finale mirror-chapter" id="tot-vrijdag" aria-label="See you Friday">
          <div className="mirror-run">
            <div className="finale-stage">
              <div className="finale-topline">
                <span className="eyebrow">
                  {content?.finaleEyebrow || `${city} · Since ${content?.sinceYear || '2025'}`}
                </span>
              </div>
              <a className="footer-statement" href="#tickets" aria-label="See you Friday? View the next edition">
                <span>{content?.finaleLine1 || 'See you'}</span>
                <em>{content?.finaleLine2 || 'Friday?'}</em>
                <span className="finale-cta" data-finale-cta>
                  {content?.finaleCtaLabel || 'The next edition'}{' '}
                </span>
              </a>
            </div>
          </div>
        </section>

        <section className="stage-morning" id="info" aria-labelledby="info-title">
          <header className="morning-head section-width">
            <h2 id="info-title">
              {content?.practicalHeading || 'Good to'} <em>{content?.practicalAccent || 'know.'}</em>
            </h2>
          </header>

          <div className="practical section-width">
            <div>
              <dl>
                <div>
                  <dt>{content?.practicalHomeLabel || 'Our home base'}</dt>
                  <dd>
                    {content?.practicalHomeValue || `${venue}, ${city}`}
                  </dd>
                </div>
                {content?.address && (
                  <div>
                    <dt>{content?.practicalAddressLabel || 'Address'}</dt>
                    <dd>{content.address}</dd>
                  </div>
                )}
                {content?.timeLabel && (
                  <div>
                    <dt>{content?.practicalTimeLabel || 'Doors / time'}</dt>
                    <dd>{content.timeLabel}</dd>
                  </div>
                )}
                {content?.dressCode && (
                  <div>
                    <dt>{content?.practicalDressCodeLabel || 'Dress code'}</dt>
                    <dd>{content.dressCode}</dd>
                  </div>
                )}
                <div>
                  <dt>{content?.practicalNightLabel || 'The night'}</dt>
                  <dd>
                    {content?.practicalNightValue || `On Fridays · ${ageRestriction}`}
                  </dd>
                </div>
                {content?.infoRows?.map((row, idx) => (
                  <div key={idx}>
                    <dt>{row.label}</dt>
                    <dd>{row.value}</dd>
                  </div>
                ))}
              </dl>
              <p className="practical-note">
                {content?.practicalNote || 'Venue and times can vary per edition. You’ll find them in the announcement.'}
              </p>
            </div>

            <div className="faq-list">
              <h3 className="faq-title">{content?.faqHeading || 'Frequently asked questions'}</h3>
              {faqItems.map((item, idx) => (
                <details key={idx}>
                  <summary>{item.question}</summary>
                  <p>{item.answer}</p>
                  {item.linkLabel && item.linkHref && (
                    <a className="text-link" href={item.linkHref}>
                      {item.linkLabel}{' '}
                    </a>
                  )}
                </details>
              ))}
              <p className="faq-more">
              {siteCopy?.faqMoreQuestion || 'Can’t find your question?'}{' '}
                <a className="text-link" href="/contact.html">
                {siteCopy?.faqMoreCta || 'Send us a message'}
                </a>
              </p>
            </div>
          </div>

          <div className="partners section-width" id="partners" role="group" aria-label={`Partners of ${brandTitle}`}>
            <div className="partners-head">
              <a className="text-link" href="/contact.html?onderwerp=partner">
                {content?.partnerCtaLabel || 'Want to become a partner?'}{' '}
              </a>
            </div>
            {partners.length > 0 ? (
              <div className="partner-grid">
                {partners.map((partner, idx) =>
                  partner.logoUrl ? (
                    <img
                      key={idx}
                      className={partner.invertOnDark ? 'invert-logo' : partner.keepTones ? 'keeps-tones' : undefined}
                      src={partner.logoUrl}
                      alt={partner.name}
                      loading="lazy"
                      decoding="async"
                    />
                  ) : null,
                )}
              </div>
            ) : (
              <div className="partners-open">
                <span>Presented by {content?.siteSettings?.organizerName || 'Surya Groups'}</span>
                <span>{city} Edition · Partnerships Open</span>
              </div>
            )}
          </div>
        </section>
      </main>

      <SiteFooter isHome event={content} />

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
