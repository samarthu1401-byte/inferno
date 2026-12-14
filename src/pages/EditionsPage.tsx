import { useEffect, useRef, useState } from 'react'
import { PageCurtain, SiteFooter, SiteNav } from '../components/SiteChrome'
import { useBodyClass, useModuleScript, useStylesheet } from '../lib/useStylesheet'
import { loadSanityEvent, sanityImageUrl } from '../sanity'
import type { SanityEvent } from '../sanity'

const DEFAULT_ARCHIVE = [
  {
    title: 'Dandiya Mahotsav',
    dateLabel: 'Navratri special',
    caption: 'Dandiya.',
    description: 'A festive night of dandiya and garba, colour and celebration.',
    posterUrl: '/events/dandiya-mahotsav-640.webp',
    fullUrl: '/events/dandiya-mahotsav.webp',
  },
  {
    title: 'Marathon',
    dateLabel: 'Run',
    caption: 'Fuel the miles.',
    description: 'Fuel the miles.',
    posterUrl: '/events/marathon-640.webp',
    fullUrl: '/events/marathon.webp',
  },
  {
    title: 'New Year Ignite',
    dateLabel: 'New Year’s Eve',
    caption: 'Ignite.',
    description: 'Our earlier countdown into the new year.',
    posterUrl: '/events/new-year-ignite-640.webp',
    fullUrl: '/events/new-year-ignite.webp',
  },
  {
    title: 'Pull for Glory',
    dateLabel: 'Strength',
    caption: 'Glory.',
    description: 'A strength showdown with the crowd behind every lift.',
    posterUrl: '/events/pull-for-glory-640.webp',
    fullUrl: '/events/pull-for-glory.webp',
  },
  {
    title: 'Rang Ishq De',
    dateLabel: 'Ibiza pool party',
    caption: 'Rang Ishq De.',
    description: 'Colour, music and the pool. Ibiza pool party.',
    posterUrl: '/events/rang-ishq-de-640.webp',
    fullUrl: '/events/rang-ishq-de.webp',
  },
  {
    title: 'Sunstorm',
    dateLabel: 'Lights · Beats · Memories',
    caption: 'Sunstorm.',
    description: 'Lights. Beats. Memories.',
    posterUrl: '/events/sunstorm-640.webp',
    fullUrl: '/events/sunstorm.webp',
  },
]

export function EditionsPage() {
  useStylesheet('/assets/contact-DhOsbCI6.css')
  useBodyClass('detail-page editions-page')
  useModuleScript('/assets/events-DW9NRTjC.js?v=1796712672')

  const [content, setContent] = useState<SanityEvent | null>(null)
  const [modalPoster, setModalPoster] = useState<{ src: string; title: string; date: string } | null>(null)
  const dialogRef = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    loadSanityEvent().then(setContent).catch(() => undefined)
  }, [])

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (modalPoster) {
      document.documentElement.classList.add('dialog-open')
      if (!dialog.open) dialog.showModal()
    } else {
      document.documentElement.classList.remove('dialog-open')
      if (dialog.open) dialog.close()
    }
  }, [modalPoster])

  const title = content?.title || 'NEW YEAR INFERNO'
  const editionSubtitle = content?.editionSubtitle || 'New Year’s Eve 2026'
  const venue = content?.venue || 'The Mirror Room'
  const city = content?.city || 'Bengaluru'
  const age = content?.ageRestriction || '25+'
  const timeLabel = content?.timeLabel || '7:00 PM onwards'
  const evDate = content?.date ? new Date(content.date) : new Date('2026-12-31T19:00:00+05:30')
  const formattedDate = evDate.toLocaleDateString('en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  })
  const nextPoster = sanityImageUrl(content?.posterImage, 1080) || content?.posterUrl || '/edities/new-year-inferno-2026.webp?v=1796712672'

  const archive = content?.pastEditions?.length
    ? content.pastEditions.map(item => ({
        title: item.title,
        dateLabel: item.dateLabel,
        caption: item.caption || item.title,
        description: item.description,
        posterUrl: sanityImageUrl(item.posterImage, 640) || item.posterUrl || '/events/sunstorm-640.webp',
        fullUrl: sanityImageUrl(item.posterImage, 1080) || item.posterUrl || '/events/sunstorm.webp',
      }))
    : DEFAULT_ARCHIVE

  return (
    <>
      <PageCurtain event={content} />
      <a className="skip-link" href="#inhoud">
        {content?.siteSettings?.skipLinkLabel || 'Skip to content'}
      </a>
      <div className="ambience" aria-hidden="true" />
      <SiteNav activePage="edities" event={content} />

      <main id="inhoud" className="detail-main section-width">
        <header className="detail-hero">
          <h1>
            {content?.siteSettings?.editionsTitle || 'All'}{' '}
            <em>{content?.siteSettings?.editionsAccent || 'editions.'}</em>
          </h1>
          <p>{content?.siteSettings?.editionsSubtitle || 'Every Friday has its own story — posters, line-ups and how it went.'}</p>
        </header>

        <section className="edition-next" aria-labelledby="next-title">
          <a
            className="edition-print edition-print--next"
            href={nextPoster}
            onClick={e => {
              e.preventDefault()
              setModalPoster({
                src: nextPoster,
                title: `${title} – ${editionSubtitle}`,
                date: `${formattedDate} · ${timeLabel}`,
              })
            }}
          >
            <img
              src={nextPoster}
              srcSet={!content?.posterImage && !content?.posterUrl ? '/edities/new-year-inferno-2026-200.webp?v=1796712672 200w, /edities/new-year-inferno-2026-320.webp?v=1796712672 320w, /edities/new-year-inferno-2026-640.webp?v=1796712672 640w, /edities/new-year-inferno-2026.webp?v=1796712672 1080w' : undefined}
              sizes="(max-width: 560px) 46vw, (max-width: 900px) 32vw, 340px"
              alt={`Poster ${title}`}
              width={1080}
              height={1350}
            />
            <span className="edition-print__caption" aria-hidden="true">
              {content?.posterCaption || 'See you Friday.'}
            </span>
          </a>

          <div className="edition-next__body">
            <p className="edition-next__kicker">{content?.siteSettings?.editionsNextLabel || 'Next edition'}</p>
            <h2 id="next-title">
              {title}
              <span className="title-dash"> – </span>
              <span className="title-edition">{editionSubtitle}</span>
            </h2>
            <p className="edition-next__date">
              <time dateTime={evDate.toISOString()}>
                {formattedDate} · <span className="nowrap">{timeLabel}</span>
              </time>
            </p>
            <p className="edition-next__text">
              {content?.bentoMood || 'A night of sing-alongs, live piano and ice-cold beer'} · {venue}, {city} · {age}
            </p>
            <a className="button" href="/tickets.html">
              {content?.siteSettings?.editionsTicketsLabel || 'View tickets'}
            </a>
          </div>
        </section>

        <section className="edition-archive" aria-labelledby="archive-title">
          <h2 id="archive-title">
            {content?.siteSettings?.editionsArchiveTitle || 'Our previous'}{' '}
            <em>{content?.siteSettings?.editionsArchiveAccent || 'events.'}</em>
          </h2>
          <div className="edition-grid">
            {archive.map((item, idx) => (
              <article className="edition-item" key={idx}>
                <a
                  className="edition-print"
                  href={item.fullUrl}
                  onClick={e => {
                    e.preventDefault()
                    setModalPoster({ src: item.fullUrl, title: item.title, date: item.dateLabel })
                  }}
                >
                  <img src={item.posterUrl} alt={`${item.title} logo`} loading="lazy" width={640} height={800} />
                  <span className="edition-print__caption" aria-hidden="true">
                    {item.caption}
                  </span>
                </a>
                <div className="edition-item__info">
                  <p className="edition-item__date">{item.dateLabel}</p>
                  <h3>{item.title}</h3>
                  <p>{item.description}</p>
                </div>
              </article>
            ))}
          </div>
        </section>
      </main>

      <dialog
        ref={dialogRef}
        className="poster-dialog"
        aria-labelledby="poster-title"
        onClose={() => setModalPoster(null)}
        onClick={e => {
          if (e.target === dialogRef.current) setModalPoster(null)
        }}
      >
        <button
          className="circle-button poster-dialog__close"
          type="button"
          aria-label={content?.siteSettings?.closeDialogLabel || 'Close'}
          onClick={() => setModalPoster(null)}
        >
          ×
        </button>
        <div className="poster-dialog__print">
          {modalPoster && <img src={modalPoster.src} alt={modalPoster.title} width={640} height={800} />}
        </div>
        <h2 id="poster-title">{modalPoster?.title}</h2>
        <p>{modalPoster?.date}</p>
      </dialog>

      <SiteFooter activePage="edities" event={content} />
    </>
  )
}
