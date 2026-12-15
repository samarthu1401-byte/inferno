import { ChevronDown, Check, MessageCircle } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { PageCurtain, SiteFooter, SiteNav } from '../components/SiteChrome'
import { API } from '../lib/api'
import { useBodyClass, useModuleScript, useStylesheet } from '../lib/useStylesheet'
import { loadSanityEvent, sanityImageUrl } from '../sanity'
import type { SanityEvent } from '../sanity'

export function ContactPage() {
  useStylesheet('/assets/contact-DhOsbCI6.css')
  useBodyClass('detail-page')
  useModuleScript('/assets/events-DW9NRTjC.js?v=1796712672')

  const [content, setContent] = useState<SanityEvent | null>(null)
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [subject, setSubject] = useState(() => {
    const q = new URLSearchParams(window.location.search).get('onderwerp')
    return q && ['algemeen', 'tickets', 'vip', 'partner', 'pers'].includes(q) ? q : 'algemeen'
  })
  const [message, setMessage] = useState('')
  const [website, setWebsite] = useState('')
  const [status, setStatus] = useState('')
  const [sending, setSending] = useState(false)
  const [draft, setDraft] = useState('')
  const [subjectOpen, setSubjectOpen] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    loadSanityEvent().then(setContent).catch(() => undefined)
  }, [])

  useEffect(() => {
    if (!subjectOpen) return
    const onDown = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setSubjectOpen(false)
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSubjectOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [subjectOpen])

  const settings = content?.siteSettings
  const subjectOptions = settings?.contactSubjects?.length
    ? settings.contactSubjects
    : [
        { value: 'algemeen', label: 'A general question' },
        { value: 'tickets', label: 'Tickets & the next edition' },
        { value: 'vip', label: 'A VIP table' },
        { value: 'partner', label: 'Becoming a partner' },
        { value: 'pers', label: 'Press & media' },
      ]

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!name.trim()) {
      setStatus(settings?.contactValidationMessage || 'Please enter your name.')
      return
    }
    if (message.trim().length < 5) {
      setStatus(settings?.contactMinLengthMessage || 'Please enter a message of at least 5 characters.')
      return
    }
    setSending(true)
    setStatus(settings?.contactSendingLabel || 'Sending…')
    setDraft('')

    try {
      const res = await fetch(`${API}/contact`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name, email, subject, message, website }),
      })
      if (res.ok) {
        setName('')
        setEmail('')
        setMessage('')
        setStatus(settings?.contactSuccessMessage || 'Sent! Thank you — we’ll reply as soon as possible.')
      } else {
        throw new Error('Could not send right now')
      }
    } catch {
      const formatted = `Hello ${content?.siteSettings?.brandName || content?.title || 'NEW YEAR INFERNO'},\n\n${message.trim()}\n\nRegards,\n${name.trim()}${
        email.trim() ? `\n${email.trim()}` : ''
      }\nSubject: ${subject}`
      setDraft(formatted)
      setStatus(settings?.contactFallbackStatus || 'Direct send unavailable right now. Copy your message below and send it on Instagram DM or call us.')
    } finally {
      setSending(false)
    }
  }

  const igHandle = content?.instagramHandle || content?.siteSettings?.instagramHandle || '@surya.groups'
  const igUrl = content?.instagramUrl || content?.siteSettings?.instagramUrl || 'https://www.instagram.com/surya.groups/'
  const phone = content?.siteSettings?.contactPhone || '+91 88844 44652'
  const telHref = `tel:${phone.replace(/[^+\d]/g, '')}`
  const waDigits = phone.replace(/[^\d]/g, '')
  const waNumber = waDigits.length === 10 ? `91${waDigits}` : waDigits
  const waHref = `https://wa.me/${waNumber}?text=${encodeURIComponent('Hi NEW YEAR INFERNO team, I have a question about the upcoming edition.')}`
  const currentSubjectLabel = subjectOptions.find(opt => opt.value === subject)?.label || subjectOptions[0]?.label || 'A general question'
  const venue = content?.venue || 'The Mirror Room'
  const neighborhood = content?.neighborhood || 'Indiranagar'
  const city = content?.city || 'Bengaluru'
  const mapsUrl = content?.mapsUrl || 'https://www.google.com/maps/search/?api=1&query=Indiranagar%2C+Bengaluru'

  return (
    <>
      <PageCurtain event={content} />
      <a className="skip-link" href="#inhoud">
        {settings?.skipLinkLabel || 'Skip to content'}
      </a>
      <div className="ambience" aria-hidden="true" />
      <SiteNav activePage="contact" event={content} />

      <main id="inhoud" className="detail-main section-width">
        <header className="detail-hero">
          <h1>
            {content?.siteSettings?.contactTitle || 'Say'}{' '}
            <em>{content?.siteSettings?.contactAccent || 'hello.'}</em>
          </h1>
          <p>
            {content?.siteSettings?.contactSubtitle || (
              <>
                A question about the night? A good idea?
                <br />
                Or want to make the next Friday happen together?
              </>
            )}
          </p>
        </header>

        <div className="contact-layout">
          <section className="contact-compose" id="bericht" aria-labelledby="compose-title">
            <h2 id="compose-title">{content?.siteSettings?.contactFormTitle || 'What’s on your mind?'}</h2>
            <p className="contact-explanation">
              {content?.siteSettings?.contactFormIntro ||
                'Send your message here. It reaches NEW YEAR INFERNO and we’ll reply as soon as possible.'}
            </p>
            <form onSubmit={submit}>
              <div className="contact-trap" aria-hidden="true">
                <label>
                  Leave this field empty
                  <input name="website" tabIndex={-1} autoComplete="off" value={website} onChange={e => setWebsite(e.target.value)} />
                </label>
              </div>

              <div className="contact-fields">
                <label>
                  {settings?.contactNameLabel || 'Your name'}
                  <input
                    name="name"
                    autoComplete="name"
                    required
                    maxLength={100}
                    placeholder={settings?.contactNamePlaceholder || 'What should we call you?'}
                    value={name}
                    onChange={e => setName(e.target.value)}
                  />
                </label>
                <label>
                  {settings?.contactEmailLabel || 'Your email'}{' '}
                  <span>{settings?.contactEmailOptionalTag || '(optional)'}</span>
                  <input
                    name="email"
                    type="email"
                    autoComplete="email"
                    maxLength={200}
                    placeholder={settings?.contactEmailPlaceholder || 'If you’d like us to reach you by email'}
                    value={email}
                    onChange={e => setEmail(e.target.value)}
                  />
                </label>
              </div>

              <div className="contact-subject-field">
                <span className="contact-subject-label">{settings?.contactSubjectLabel || 'What is it about?'}</span>
                <div className={`inf-dropdown${subjectOpen ? ' is-open' : ''}`} ref={dropdownRef}>
                  <input type="hidden" name="subject" value={subject} />
                  <button
                    type="button"
                    className="inf-dropdown__trigger"
                    aria-haspopup="listbox"
                    aria-expanded={subjectOpen}
                    onClick={() => setSubjectOpen(o => !o)}
                  >
                    <span>{currentSubjectLabel}</span>
                    <ChevronDown size={16} className="inf-dropdown__chev" aria-hidden="true" />
                  </button>
                  {subjectOpen && (
                    <ul className="inf-dropdown__menu" role="listbox" aria-label={settings?.contactSubjectLabel || 'What is it about?'}>
                      {subjectOptions.map(opt => {
                        const selected = opt.value === subject
                        return (
                          <li key={opt.value} role="option" aria-selected={selected}>
                            <button
                              type="button"
                              className={`inf-dropdown__opt${selected ? ' is-selected' : ''}`}
                              onClick={() => {
                                setSubject(opt.value)
                                setSubjectOpen(false)
                              }}
                            >
                              <span>{opt.label}</span>
                              {selected && <Check size={15} aria-hidden="true" />}
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </div>
              </div>

              <label>
                {settings?.contactMessageLabel || 'Your message'}
                <textarea
                  name="message"
                  required
                  rows={3}
                  minLength={5}
                  maxLength={4000}
                  placeholder={settings?.contactMessagePlaceholder || 'Tell us…'}
                  value={message}
                  onChange={e => setMessage(e.target.value)}
                />
              </label>

              <div className="contact-submit">
                <button className="button" type="submit" disabled={sending}>
                  {sending ? settings?.contactSendingLabel || 'Sending…' : `${settings?.contactSubmitLabel || 'Send'} `}
                </button>
                <a className="text-link" href={igUrl} target="_blank" rel="noopener">
                  {settings?.contactInstagramLabel || 'Open Instagram'}{' '}
                </a>
              </div>

              {status && (
                <p role="status" className="contact-status">
                  {status}
                </p>
              )}

              {draft && (
                <div>
                  <label>
                    {settings?.contactFallbackLabel || 'Copy your message below'}
                    <textarea readOnly rows={7} value={draft} />
                  </label>
                </div>
              )}
            </form>
          </section>

          <aside className="contact-aside">
            <section>
              <div className="contact-profile">
                <img src={sanityImageUrl(settings?.contactProfileImage, 96) || settings?.contactProfileImageUrl || '/bento/surya-groups-avatar.webp'} alt={settings?.contactProfileImageAlt || ''} width={48} height={48} loading="lazy" decoding="async" />
                <h2>{igHandle}</h2>
              </div>
              <p className="instagram-stats">
                <span>
                  <strong>{content?.instagramPostsCount ?? 59}</strong> {settings?.contactPostsLabel || 'posts'}
                </span>
                <span>
                  <strong>{content?.instagramFollowersCount ?? 827}</strong> {settings?.contactFollowersLabel || 'followers'}
                </span>
                <span>
                  <strong>{content?.instagramFollowingCount ?? 709}</strong> {settings?.contactFollowingLabel || 'following'}
                </span>
              </p>
              <p>{settings?.contactInstagramDescription || 'For questions about tickets, the next edition or a night you still remember.'}</p>
              <a className="text-link" href={igUrl} target="_blank" rel="noopener">
                {settings?.contactInstagramCtaLabel || 'Send us a DM'}{' '}
              </a>
            </section>

            {settings?.contactEmail && (
              <section>
                <h2>{settings.contactEmailHeading || 'Email us'}</h2>
                <p>{settings.contactEmailDescription || 'Send us a note about the event.'}</p>
                <a className="text-link" href={`mailto:${settings.contactEmail}`}>
                  {settings.contactEmailCtaLabel || settings.contactEmail}
                </a>
              </section>
            )}

            <section>
              <h2>{settings?.contactCallHeading || 'Contact us'}</h2>
              <p className="contact-address">
                <a href={telHref}>{phone}</a>
              </p>
              <p>{settings?.contactCallDescription || 'For tickets, VIP entry or anything about the night.'}</p>
              <div className="contact-actions-row">
                <a className="text-link" href={telHref}>
                  {settings?.contactCallCtaLabel || `Call ${phone.replace(/^\+91\s*/, '')}`}{' '}
                </a>
                <a className="contact-wa-btn" href={waHref} target="_blank" rel="noopener noreferrer">
                  <MessageCircle size={15} aria-hidden="true" />
                  Message us
                </a>
              </div>
            </section>

            <section>
              <h2>{settings?.contactVenueHeading || venue}</h2>
              <p className="contact-address">
                {content?.address || `${neighborhood}, ${city}`}
              </p>
              <p>{settings?.contactVenueDescription || 'Our home base. Venue and times can vary per edition.'}</p>
              <a className="text-link" href={mapsUrl} target="_blank" rel="noopener">
                {settings?.contactDirectionsLabel || 'Get directions'}{' '}
              </a>
            </section>

            <section className="contact-partner">
              <h2>{settings?.contactPartnerHeading || 'Become a partner.'}</h2>
              <p>
                {content?.siteSettings?.partnerPitch ||
                  'NEW YEAR INFERNO is made possible by local businesses. Tell us about your business and your idea.'}
              </p>
              <a
                className="text-link"
                href="/contact.html?onderwerp=partner#bericht"
                onClick={e => {
                  e.preventDefault()
                  setSubject('partner')
                  document.getElementById('bericht')?.scrollIntoView({ behavior: 'smooth' })
                }}
              >
                {settings?.contactPartnerCtaLabel || 'Tell us'}{' '}
              </a>
            </section>
          </aside>
        </div>
      </main>

      <SiteFooter activePage="contact" event={content} />
    </>
  )
}
