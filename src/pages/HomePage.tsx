import { PassList } from '../components/PassList'
import { PassChoice } from '../components/PassChoice'
import { Announcement, Invite } from '../components/NightPlan'
import { VenueCard } from '../components/VenueCard'
import { eventCalendar } from '../lib/eventCalendar'
import { eventVenue } from '../lib/eventVenue'
import { NightLights } from '../components/NightLights'
import { Fireworks } from '../components/Fireworks'
import { MidnightCountdown } from '../components/MidnightCountdown'
import { useEffect, useState } from 'react'
import { EventCredits, EventViewer } from '../components/EventCredits'
import { ArrowDown, CalendarPlus, Expand, Ticket } from 'lucide-react'
import { EventGuide } from '../components/EventGuide'
import { useCheckoutGateway } from '../lib/useGateway'
import { CheckoutModal } from '../components/CheckoutModal'
import { PaymentReturnOverlay } from '../components/PaymentReturnOverlay'
import { PageCurtain, SiteFooter, SiteNav } from '../components/SiteChrome'
import { hasInventory } from '../lib/api'
import { useTicketCatalogue } from '../lib/useTicketCatalogue'
import type { TicketOption } from '../lib/api'
import { useModuleScript, useStylesheet } from '../lib/useStylesheet'
import { sanityImageUrl } from '../sanity'

declare global {
  interface Window {
    __INFERNO_EVENT__?: Record<string, unknown>
  }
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
  { url: '/sfeer/sfeer-15.jpg?v=ad8257fb', caption: 'Same time next year?', alt: 'Guests together in a photo at NEW YEAR INFERNO' },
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
    caption: 'A night in Davangere.',
    url: '/sfeer/sfeer-14-480.webp?v=d1bf5741',
    srcset: '/sfeer/sfeer-14-320.webp?v=c61ae500 320w, /sfeer/sfeer-14-480.webp?v=d1bf5741 480w',
    alt: 'A group of friends poses at NEW YEAR INFERNO',
  },
]

const LEGACY_TEMPLATE_PARTNER_RE = /extend-your-hair|zoetermeerse|francesca-kookt|mondverzorger|hardware-point|schildersbedrijf|de-groot|le-auto|zenzu/i

const DEFAULT_PARTNERS: Array<{ name: string; url?: string; logoUrl: string; invertOnDark: boolean; keepTones: boolean }> = []

export function HomePage() {
  const catalogue = useTicketCatalogue()
  return <FestivalHome catalogueData={catalogue} />
}

function FestivalHome({catalogueData}:{catalogueData:ReturnType<typeof useTicketCatalogue>}) {
  useStylesheet('/assets/main-DpVtrRou.css')
  useModuleScript('/assets/main-ASYncNpP.js?v=venue-1')

  const { content, ticketList, state: catalogue, retry } = catalogueData
  const [photoIndex,setPhotoIndex] = useState<number|null>(null)
  const [posterOpen, setPosterOpen] = useState(false)
  const checkout = useCheckoutGateway()
  const [choosing,setChoosing] = useState(false)
  const [selectedTicket, setSelectedTicket] = useState<TicketOption | null>(null)

  useEffect(() => {
    window.__INFERNO_EVENT__ = {
      title: content?.title || 'NEW YEAR INFERNO – New Year’s Eve 2026',
      shortTitle: content?.shortTitle || 'Inferno',
      posterCaption: content?.bentoMood || 'Live DJs · Fire dance',
      date: content?.date || '2026-12-31T19:00:00+05:30',
      endDate: content?.endDate || '2027-01-01T01:00:00+05:30',
      location: eventVenue(content).fullAddress,
      description: content?.tagline,
      age: content?.ageRestriction || '18+',
    }
  }, [content])

  useEffect(() => {
    // The desktop fact ribbons are hidden on phones. Skip their per-frame work there.
    const desktop = window.matchMedia?.('(min-width:901px)')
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
      if (!desktop?.matches || document.documentElement.classList.contains('reduced-motion')) return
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

  const icsHref = eventCalendar(content)
  const brandTitle = content?.title || 'NEW YEAR INFERNO'
  const editionSubtitle = content?.editionSubtitle || 'New Year’s Eve 2026'
  const shortTitle = content?.shortTitle || 'Inferno'
  const { venue, city, mapsUrl } = eventVenue(content)
  const ageRestriction = content?.ageRestriction || '18+'
  const siteCopy = content?.siteSettings
  const timeLabel = content?.timeLabel || '7:00 PM onwards'
  const igHandle = content?.instagramHandle || content?.siteSettings?.instagramHandle || '@surya.groups'
  const igUrl = content?.instagramUrl || content?.siteSettings?.instagramUrl || 'https://www.instagram.com/surya.groups/'
  const djLightsOn = content?.djLightsEnabled !== false
  const heroWords = [
    content?.heroTitle || content?.heroWords?.[0] || 'Shine.',
    content?.heroAccent || content?.heroWords?.[1] || 'Dance.',
    content?.heroFinalWord || content?.heroWords?.[2] || 'Enjoy.',
  ]
  const posterUrl = sanityImageUrl(content?.posterImage, 1080) || content?.posterUrl || 'https://cdn.sanity.io/images/v8a53peq/production/6c0884a8e806fc8ee1426f5bca73084cacbb4445-4500x5625.jpg?w=1080&auto=format'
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

  const gallery = content?.galleryItems?.length
    ? content.galleryItems.map(item => ({
      url: sanityImageUrl(item.image, 800) || item.url || '/sfeer/sfeer-07.jpg',
      caption: item.caption?.replace(/Until next Friday\?/i, 'Same time next year?'),
      alt: item.alt || item.caption,
    }))
    : DEFAULT_GALLERY

  const collectibles = content?.socialCollectibles?.length === 3
    ? content.socialCollectibles.map((c, idx) => ({
      code: c.code || `0${idx + 1} / NEW YEAR INFERNO`,
      title: c.title,
      caption: c.caption?.replace(/A Friday at/i, 'A night at'),
      url: sanityImageUrl(c.image, 480) || c.url || DEFAULT_COLLECTIBLES[idx].url,
      srcset: undefined,
      alt: c.alt || c.title,
    }))
    : DEFAULT_COLLECTIBLES

  const partners = (
    content?.partners?.length
      ? content.partners.map(p => ({
        name: p.name,
        url: p.url,
        logoUrl: sanityImageUrl(p.logo, 600) || p.logoUrl || '',
        invertOnDark: Boolean(p.invertOnDark),
        keepTones: Boolean(p.keepTones),
      }))
      : DEFAULT_PARTNERS
  ).filter(p => !LEGACY_TEMPLATE_PARTNER_RE.test(`${p.name} ${p.logoUrl}`))

  const availableTicket = ticketList.find(hasInventory)
  const saleStatusLabel =
    content?.saleStatus === 'sold_out'
      ? content?.ticketSoldOutLabel || 'Sold out'
      : content?.saleStatus === 'coming_soon'
        ? content?.ticketComingSoonLabel || 'Tickets coming soon'
        : content?.saleStatus === 'closed'
          ? content?.ticketClosedLabel || 'Ticket sales closed'
          : content?.ticketEyebrow || 'Tickets'
  const saleIsOpen = !content?.saleStatus || content.saleStatus === 'open'
  const unavailableTicketLabel = catalogue === 'loading' ? 'Checking tickets…'
    : catalogue === 'error' ? 'Tickets unavailable'
    : content?.saleStatus === 'coming_soon'
    ? content.ticketComingSoonLabel || 'Tickets coming soon'
    : content?.saleStatus === 'closed'
      ? content.ticketClosedLabel || 'Ticket sales closed'
      : content?.ticketSoldOutLabel || 'Sold out'
  const heroStageFacts = content?.heroStageFacts?.length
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
        { word: heroWords[2], tagline: 'Until the new year.', detail: undefined },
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
      <PaymentReturnOverlay formConfig={content?.checkoutForm} />
      <PageCurtain opening label={content?.preloaderLabel} />
      <a className="skip-link" href="#avond">
        {siteCopy?.skipLinkLabel || 'Skip to content'}
      </a>
      <div className="ambience" aria-hidden="true" />
      <div className="hero-atmosphere" aria-hidden="true" />
      <NightLights enabled={djLightsOn} />
      <Fireworks />
      <h1 id="brand-title" className="brand-title">
        <span>{brandTitle}</span>
      </h1>
      <div className="scene" aria-hidden="true" />

      <SiteNav activePage="home" event={content} />
      {photoIndex!==null && gallery[photoIndex] && <EventViewer label={gallery[photoIndex].caption || 'Party gallery'}
        close={()=>setPhotoIndex(null)} step={dir=>setPhotoIndex((photoIndex+dir+gallery.length)%gallery.length)}>
        <img key={photoIndex} src={gallery[photoIndex].url} alt={gallery[photoIndex].alt || 'Party photo'}/>
        <div className="gallery-controls"><button type="button" onClick={()=>setPhotoIndex((photoIndex+gallery.length-1)%gallery.length)}>← Previous</button>
          {photoIndex+1} / {gallery.length}<button type="button" onClick={()=>setPhotoIndex((photoIndex+1)%gallery.length)}>Next →</button></div>
      </EventViewer>}
      {posterOpen && <EventViewer label={`${brandTitle} event poster`} close={() => setPosterOpen(false)}>
        <img src={posterUrl} alt={`${brandTitle} · ${fullDateText} · ${venue}, ${city}`} />
        <a className="button" href="#tickets" onClick={() => setPosterOpen(false)}>View tickets</a>
      </EventViewer>}

      <main id={content?.slug?.current ? 'event-' + content.slug.current : undefined}>
        <section className="opening" aria-labelledby="brand-title">
          <div className="opening-stage">
            <span className="opening-viewport" aria-hidden="true" />
            <div className="hero-grain" aria-hidden="true" />

            <div className="hero-content">
              <div className="hero-words" aria-label={heroWords.join(' ')}>
                <span className="hero-word word-shine">{heroWords[0]}</span>
                <span className="hero-word word-dance">{heroWords[1]}</span>
                <span className="hero-word word-enjoy">{heroWords[2]}</span>
              </div>
              <div className="hero-copy">
                <p className="eyebrow hero-eyebrow" data-event-city={city}>{fullDateText} <span aria-hidden="true">✦</span> {city}</p>
                <p className="event-intro">{content?.heroCopy || 'One stage. One crowd. Count down to midnight in ' + city + '.'}</p>
                <div className="hero-actions">
                  <a className="button" data-hero-ticket href="#tickets">
                    {content?.heroCtaLabel || 'View tickets'}
                    <ArrowDown size={16} aria-hidden="true" />
                  </a>
                </div>
              </div>
            </div>

            <MidnightCountdown date={content?.date} />

            <button className="hero-poster" type="button" data-hero-poster aria-haspopup="dialog"
              aria-label={`View event poster for ${fullDateText}`} onClick={() => setPosterOpen(true)}>
              <span className="hero-poster__label">
                <span className="hero-poster__kicker">{content?.heroPosterKicker || timeLabel}</span>
                <span className="hero-poster__date">{heroDateText}</span>
              </span>
              <span className="hero-poster__frame">
                <img
                  src={sanityImageUrl(content?.posterImage, 480) || posterUrl}

                  sizes="(max-width: 560px) 96px, (max-width: 900px) 108px, 196px"
                  alt={`${brandTitle} — ${editionSubtitle}`}
                  width={640}
                  height={800}
                  decoding="async"
                />
                <span className="hero-poster__caption" aria-hidden="true">
                  <Expand size={12} aria-hidden="true" /> View poster
                </span>
              </span>
            </button>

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
                  {ballLabels[2].tagline?.replace(/Like it's your last Friday\.?/i, 'Until the new year.') || 'Until the new year.'}
                  <span className="ball-year">{Number(agendaYear) + 1}</span>
                  <small className="ball-tagline-detail">{ballLabels[2].detail || `${venue} · ${city} · ${ageRestriction}`}</small>
                </span>
              </div>
            </div>

            <div className="stage-beat-layer stage-beat-layer--two" aria-hidden="true">
              <div className="stage-beat-top">
                <span className="stage-beat-kicker">{content?.heroStageKicker || 'THE NIGHT · ONE STAGE · ONE CROWD'}</span>
                <span className="stage-beat-sub">{venue} · {city}</span>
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
              aria-label="Launch fireworks and spin the mirror ball. Use the arrow keys or Enter."
            >
              <img
                className="ball-fallback"
                src={discoBallImageUrl}
                srcSet={discoBallImageSet}
                sizes="(max-width: 900px) 58vw, 31vw"
                fetchPriority="high"
                alt={content?.heroBallAlt || ''}
                width={574}
                height={574}
                decoding="async"
              />
              <span className="ball-hint">{content?.heroBallHint || 'Launch fireworks ✦'}</span>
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

              <Announcement event={content}/>
              <PassList tickets={ticketList} state={catalogue} retry={retry} choose={setSelectedTicket}
                open={saleIsOpen} enabled={checkout.checkoutAllowed} age={ageRestriction}
                closedLabel={unavailableTicketLabel} soldLabel={content?.ticketSoldOutLabel || 'Sold out'} />

              <button
                type="button"
                className="shop__cta"
                disabled={!saleIsOpen || !availableTicket || !checkout.checkoutAllowed}
                onClick={() => ticketList.length === 1 && availableTicket ? setSelectedTicket(availableTicket) : setChoosing(true)}
              >
                {!saleIsOpen || !availableTicket ? unavailableTicketLabel
                  : !checkout.checkoutAllowed ? checkout.buttonLabel
                  : ticketList.length > 1 ? 'Choose your pass' : content?.ticketOrderCtaLabel || 'Order your tickets'}{' '}
              </button>
              {saleIsOpen && availableTicket && (
                <p className="shop__fineprint inf-shop-gateway" role="status">
                  {checkout.notice}
                </p>
              )}
              <p className="shop__fineprint" data-shop-note>
                {checkout.checkoutAllowed || !saleIsOpen
                  ? content?.ticketFineprint || 'Choose an available ticket to continue to checkout.'
                  : null}
              </p>
              <div className="shop__remind ticket-tools">
                <Invite event={content}/>
                <a href="/my-tickets"><Ticket size={17} aria-hidden="true" />My Tickets</a>
                <a href={icsHref} download="new-year-inferno.ics">
                  <CalendarPlus size={17} aria-hidden="true" />
                  {content?.calendarLabel || 'Add to calendar'}
                </a>
              </div>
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

            <div className="bento" data-event-start={evDateObj.toISOString()}>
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
                      loading="lazy"
                      width={1080}
                      height={1350}
                      decoding="async"
                    />
                    <span className="cartridge-label-side" aria-hidden="true">
                      {content?.cartridgeBottomLabel?.replace(/FRIDAY NIGHT/i, 'NEW YEAR’S EVE') || 'NEW YEAR’S EVE EDITION'}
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
                      <span className="ticket-insignia" aria-hidden="true">
                        <span className="ticket-insignia__mark" />
                      </span>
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
                    {saleIsOpen && availableTicket ? content?.ticketsOnSaleLabel || 'Tickets on sale' : unavailableTicketLabel}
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
                    <p>{content?.instagramTagline?.replace(/In between Fridays, too\.?/i, 'Behind the scenes.') || 'Behind the scenes.'}</p>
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

              <VenueCard event={content} />

              <div className="card countdown-card">
                <div className="bento-clock" aria-hidden="true" />
                <p data-countdown>{content?.countdownDefaultText || 'Save the date.'}</p>
                <a className="text-link calendar-link" href={icsHref} download="new-year-inferno.ics">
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
            {/* The scene replaces this hint between gestures. A single text child lets
                late CMS data update it without reconciling detached line breaks. */}
            <span className="hand-hint" aria-hidden="true">{content?.handHint || 'Scroll to squeeze. Or hold the ball.'}</span>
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
                    <button type="button" className="photo-select" aria-label={'View photo '+(idx+1)} onClick={()=>setPhotoIndex(idx)}>
                      <img src={photo.url} alt={photo.alt} loading="lazy" width={640} height={548} decoding="async" />
                    </button>
                    <figcaption>{photo.caption}</figcaption>
                  </figure>
                ))}
              </div>
            </div>
            <p className="gallery-note">
              <span className="wall-scroll-hint">{content?.galleryScrollHint || 'Scroll through the night'} · </span>
              {content?.memoriesNote?.replace(/The Friday/i, 'The music') || 'The faces. The music. The feeling that stays.'}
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

        <section className="finale mirror-chapter" id="tot-vrijdag" aria-label="Midnight countdown">
          <div className="mirror-run">
            <div className="finale-stage">
              <div className="finale-topline">
                <span className="eyebrow">
                  {content?.finaleEyebrow || `${city} · Since ${content?.sinceYear || '2025'}`}
                </span>
              </div>
              <a className="footer-statement" href="#tickets" aria-label="View tickets for the countdown">
                <span>{content?.finaleLine1 || 'See you'}</span>
                <em>{content?.finaleLine2?.replace(/Friday/i, 'at midnight') || 'at midnight?'}</em>
                <span className="finale-cta" data-finale-cta>
                  {content?.finaleCtaLabel || 'The next edition'}{' '}
                </span>
              </a>
            </div>
          </div>
        </section>

        <EventGuide
          event={content}
          day={agendaWeekday}
          date={fullDateText}
          time={timeLabel}
          age={ageRestriction}
          venue={venue}
          city={city}
          mapsUrl={mapsUrl}
        />

        <EventCredits cta={content?.partnerCtaLabel} extra={partners} />
      </main>

      <SiteFooter isHome event={content} />

      {choosing && <PassChoice tickets={ticketList} active={!!saleIsOpen && checkout.checkoutAllowed} choose={setSelectedTicket} close={()=>setChoosing(false)} />}
      {selectedTicket && (
        <CheckoutModal
          option={selectedTicket}
          checkout={checkout}
          formConfig={content?.checkoutForm}
          event={content}
          close={() => setSelectedTicket(null)}
        />
      )}
    </>
  )
}
