import { useEffect, useState } from 'react'
import { sanityImageUrl } from '../sanity'
import type { SanityEvent } from '../sanity'

export function PageCurtain({ event }: { event?: SanityEvent | null }) {
  const [lifted, setLifted] = useState(false)

  useEffect(() => {
    const start = performance.now()
    let done = false
    let calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    try {
      calm = calm || localStorage.getItem('le-borrel-calm') === 'true'
    } catch {
      // ignore
    }
    if (calm) document.documentElement.classList.add('curtain-calm')

    const lift = () => {
      if (done) return
      done = true
      if (calm) {
        setLifted(true)
        return
      }
      const delay = Math.max(0, 450 - (performance.now() - start))
      setTimeout(() => setLifted(true), delay)
    }

    const failsafe = setTimeout(lift, 1500)
    let rafId = 0
    const waitForStyles = () => {
      if (getComputedStyle(document.documentElement).getPropertyValue('--page-styled').trim() !== '1') {
        rafId = requestAnimationFrame(waitForStyles)
        return
      }
      const fonts = document.fonts
      if (!fonts) {
        lift()
        return
      }
      Promise.all(
        [
          '400 1em "Playfair Display"',
          'italic 400 1em "Playfair Display"',
          '1em "Pinyon Script"',
          '400 1em "Host Grotesk"',
          '700 1em "Playfair Display SC"',
        ].map(f => fonts.load(f).catch(() => {})),
      )
        .then(() => fonts.ready)
        .then(lift, lift)
    }
    rafId = requestAnimationFrame(waitForStyles)

    return () => {
      clearTimeout(failsafe)
      cancelAnimationFrame(rafId)
    }
  }, [])

  return (
    <div className={`page-curtain${lifted ? ' is-lifted' : ''}`} aria-hidden="true">
      <div className="page-curtain__inner">
        <span className="page-curtain__mark">{event?.siteSettings?.brandName || event?.title || 'NEW YEAR INFERNO'}</span>
        <span className="page-curtain__line">
          <i />
        </span>
      </div>
    </div>
  )
}

type NavProps = {
  activePage: 'home' | 'edities' | 'tickets' | 'contact'
  isTicketsPage?: boolean
  event?: SanityEvent | null
}

export function SiteNav({ activePage, isTicketsPage = false, event }: NavProps) {
  const [mobileOpen, setMobileOpen] = useState(false)
  const [scrolled, setScrolled] = useState(isTicketsPage)
  const [ticketsLater, setTicketsLater] = useState(activePage === 'home')

  useEffect(() => {
    let updateFrame = 0
    const updateNav = () => {
      setScrolled(isTicketsPage || window.scrollY > 24)
      const heroTicket = document.querySelector<HTMLElement>('[data-hero-ticket]')
      if (!heroTicket) {
        setTicketsLater(false)
        return
      }
      const rect = heroTicket.getBoundingClientRect()
      if (rect.bottom < 0 || rect.top > window.innerHeight || !rect.width) {
        setTicketsLater(false)
        return
      }
      let opacity = 1
      for (let el: HTMLElement | null = heroTicket; el && el !== document.body; el = el.parentElement) {
        opacity *= +getComputedStyle(el).opacity
      }
      setTicketsLater(opacity > 0.35)
    }

    const scheduleNavUpdate = () => {
      if (updateFrame) return
      updateFrame = requestAnimationFrame(() => {
        updateFrame = 0
        updateNav()
      })
    }

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileOpen(false)
    }
    const onDocClick = (e: MouseEvent) => {
      if (!(e.target as HTMLElement | null)?.closest('.site-nav')) setMobileOpen(false)
    }
    const onResize = () => {
      if (window.innerWidth > 900) setMobileOpen(false)
      scheduleNavUpdate()
    }

    updateNav()
    window.addEventListener('scroll', scheduleNavUpdate, { passive: true })
    document.addEventListener('keydown', onKey)
    document.addEventListener('click', onDocClick)
    window.addEventListener('resize', onResize)
    return () => {
      cancelAnimationFrame(updateFrame)
      window.removeEventListener('scroll', scheduleNavUpdate)
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('click', onDocClick)
      window.removeEventListener('resize', onResize)
    }
  }, [isTicketsPage])

  const isHome = activePage === 'home'
  const logoSrc = sanityImageUrl(event?.siteSettings?.logo, 480) || event?.siteSettings?.logoUrl || '/misc/new-year-inferno-logo.webp'
  const navNight = event?.siteSettings?.navNightLabel || 'The night'
  const navEditions = event?.siteSettings?.navEditionsLabel || 'Editions'
  const navContact = event?.siteSettings?.navContactLabel || 'Contact'
  const navTickets = event?.siteSettings?.navTicketsLabel || 'Tickets'
  const navPhotos = event?.siteSettings?.navPhotosLabel || 'The photos'
  const navPractical = event?.siteSettings?.navPracticalLabel || 'Practical'
  const navMenu = event?.siteSettings?.navMenuLabel || 'Menu'
  const calmView = event?.siteSettings?.calmViewLabel || 'Calm view'
  const brandName = event?.siteSettings?.brandName || event?.title || 'New Year Inferno'

  return (
    <header className={`site-nav${scrolled ? ' is-scrolled' : ''}${ticketsLater ? ' tickets-later' : ''}`}>
      <a className="monogram has-logo" href="/" aria-label={`${brandName} home`}>
        <img src={logoSrc} alt={brandName} width={480} height={338} decoding="async" />
      </a>

      <nav className="desktop-nav" aria-label={event?.siteSettings?.navigationAriaLabel || 'Main navigation'}>
        <a href={isHome ? '#avond' : '/'}>{navNight}</a>
        <a href="/edities.html" aria-current={activePage === 'edities' ? 'page' : undefined}>
          {navEditions}
        </a>
        <a href="/contact.html" aria-current={activePage === 'contact' ? 'page' : undefined}>
          {navContact}
        </a>
      </nav>

      <div className="nav-actions">
        <button
          className="calm-toggle"
          type="button"
          data-motion-toggle
          aria-pressed="false"
          aria-label={`Turn on ${calmView.toLowerCase()}`}
        >
          <svg className="calm-toggle__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <circle cx="12" cy="12" r="9.6" />
            <circle className="calm-toggle__head" cx="12" cy="7.1" r="1.25" />
            <path d="M7.6 9.6c1.5.4 2.9.6 4.4.6s2.9-.2 4.4-.6M12 10.2v3.5m0 0-2.3 4.1m2.3-4.1 2.3 4.1" />
          </svg>
          <span className="calm-toggle__label">{calmView}</span>
        </button>
        <a
          className="button button-small"
          href="/tickets.html"
          aria-current={activePage === 'tickets' ? 'page' : undefined}
        >
          {navTickets}{' '}
        </a>
        <button
          className="menu-toggle"
          type="button"
          aria-expanded={mobileOpen}
          aria-controls="mobile-menu"
          onClick={() => setMobileOpen(prev => !prev)}
        >
          {navMenu}
        </button>
      </div>

      <nav id="mobile-menu" className="mobile-menu" aria-label={event?.siteSettings?.navigationAriaLabel || 'Mobile navigation'} hidden={!mobileOpen}>
        <a href={isHome ? '#avond' : '/'} onClick={() => setMobileOpen(false)}>
          {navNight}
        </a>
        <a
          href="/edities.html"
          aria-current={activePage === 'edities' ? 'page' : undefined}
          onClick={() => setMobileOpen(false)}
        >
          {navEditions}
        </a>
        <a href={isHome ? '#herinneringen' : '/#herinneringen'} onClick={() => setMobileOpen(false)}>
          {navPhotos}
        </a>
        <a href={isHome ? '#info' : '/#info'} onClick={() => setMobileOpen(false)}>
          {navPractical}
        </a>
        <a
          href="/contact.html"
          aria-current={activePage === 'contact' ? 'page' : undefined}
          onClick={() => setMobileOpen(false)}
        >
          {navContact}
        </a>
      </nav>
    </header>
  )
}

type FooterProps = {
  isHome?: boolean
  activePage?: 'home' | 'edities' | 'tickets' | 'contact'
  event?: SanityEvent | null
}

export function SiteFooter({ isHome = false, activePage = 'home', event }: FooterProps) {
  const brand = event?.siteSettings?.brandName || event?.title || 'NEW YEAR INFERNO'
  const tagline = event?.tagline || 'Shine · Dance · Enjoy'
  const venue = event?.venue || 'The Mirror Room'
  const neighborhood = event?.neighborhood || 'Indiranagar'
  const city = event?.city || 'Bengaluru'
  const mapsUrl = event?.mapsUrl || 'https://www.google.com/maps/search/?api=1&query=Indiranagar%2C+Bengaluru'
  const igUrl = event?.instagramUrl || event?.siteSettings?.instagramUrl || 'https://www.instagram.com/surya.groups/'
  const legal =
    event?.siteSettings?.legalText ||
    '© 2026 NEW YEAR INFERNO · DAVANGERE'

  const dateLabel = event?.date
    ? new Date(event.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })
    : '31 December 2026'

  const statement1 = event?.siteSettings?.footerStatementLine1 || 'See you'
  const statementAccent = event?.siteSettings?.footerStatementAccent || 'Friday.'
  const exploreTitle = event?.siteSettings?.footerExploreHeading || 'Explore'
  const followTitle = event?.siteSettings?.footerFollowHeading || 'Follow us'
  const nextEditionLabel = event?.siteSettings?.footerNextEditionLabel || 'Next edition'
  const homeBaseLabel = event?.siteSettings?.footerHomeBaseLabel || 'Home base'
  const partnerLabel = event?.siteSettings?.footerPartnerLabel || 'Become a partner'
  const instagramLabel = event?.siteSettings?.footerInstagramLabel || 'Instagram'

  return (
    <footer className={`site-footer${isHome ? ' finale' : ''}`}>
      {!isHome && (
        <a
          className="footer-statement"
          href={activePage === 'tickets' ? '/' : '/tickets.html'}
          aria-label={activePage === 'tickets'
            ? event?.siteSettings?.footerStatementTicketsAria || `${statement1} ${statementAccent} Back to the night`
            : event?.siteSettings?.footerStatementHomeAria || `${statement1} ${statementAccent} View the next edition`}
        >
          <span>{statement1}</span> <em>{statementAccent}</em>
        </a>
      )}
      <div className={isHome ? 'finale-details' : 'footer-details'}>
        <div className="section-width">
          <div className="footer-bottom">
            <div className="footer-brand">
              <strong>{brand}</strong>
              <p>{tagline}</p>
              <dl className="footer-facts">
                <div>
                  <dt>{nextEditionLabel}</dt>
                  <dd data-next-label>
                    {dateLabel} · {brand}
                  </dd>
                </div>
                <div>
                  <dt>{homeBaseLabel}</dt>
                  <dd>
                    <a href={mapsUrl} target="_blank" rel="noopener">
                      {venue} · {neighborhood}, {city}
                    </a>
                  </dd>
                </div>
              </dl>
            </div>

            <nav className="footer-links" aria-labelledby="footer-ontdek">
              <h2 className="footer-title" id="footer-ontdek">
                {exploreTitle}
              </h2>
              <ul>
                <li>
                  <a href={isHome ? '#avond' : '/'}>{event?.siteSettings?.navNightLabel || 'The night'}</a>
                </li>
                <li>
                  <a href="/edities.html" aria-current={activePage === 'edities' ? 'page' : undefined}>
                    {event?.siteSettings?.navEditionsLabel || 'Editions'}
                  </a>
                </li>
                <li>
                  <a href="/tickets.html" aria-current={activePage === 'tickets' ? 'page' : undefined}>
                    {event?.siteSettings?.navTicketsLabel || 'Tickets'}
                  </a>
                </li>
                <li>
                  <a href="/contact.html" aria-current={activePage === 'contact' ? 'page' : undefined}>
                    {event?.siteSettings?.navContactLabel || 'Contact'}
                  </a>
                </li>
                <li>
                  <a href="/contact.html?onderwerp=partner">{partnerLabel}</a>
                </li>
              </ul>
            </nav>

            <div className="footer-links footer-social">
              <h2 className="footer-title" id="footer-volg">
                {followTitle}
              </h2>
              <ul aria-labelledby="footer-volg">
                <li>
                  <a href={igUrl} target="_blank" rel="noopener">
                    <svg
                      className="footer-icon"
                      viewBox="0 0 24 24"
                      width="18"
                      height="18"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.7"
                      aria-hidden="true"
                      focusable="false"
                    >
                      <rect x="3" y="3" width="18" height="18" rx="5.2" />
                      <circle cx="12" cy="12" r="4.1" />
                      <circle cx="17.4" cy="6.6" r="1.15" fill="currentColor" stroke="none" />
                    </svg>
                    {instagramLabel}
                  </a>
                </li>
              </ul>
            </div>
          </div>

          <div className="footer-utilities">
            <p className="legal">
              {legal} · Website by{' '}
              <a href="https://vebgenix.com" target="_blank" rel="noopener">
                vebgenix.com
              </a>
            </p>
            {!isHome && (
              <p className="legal legal-credit">
                3D hand on the homepage:{' '}
                <a
                  href="https://sketchfab.com/3d-models/rigged-hand-eae97cc2a742413cb5338ab942b12c1e"
                  target="_blank"
                  rel="noopener"
                >
                  “Rigged hand” by Elena FF
                </a>{' '}
                (
                <a href="https://creativecommons.org/licenses/by-sa/4.0/deed.nl" target="_blank" rel="noopener">
                  CC BY-SA 4.0
                </a>
                , modified)
              </p>
            )}
          </div>
        </div>
      </div>
    </footer>
  )
}
