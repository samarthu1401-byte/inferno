import { createImageUrlBuilder } from '@sanity/image-url'

const projectId = 'v8a53peq'
const dataset = 'production'

const builder = createImageUrlBuilder({ projectId, dataset })

export function sanityImageUrl(source: unknown, width = 960): string | null {
  if (!source || typeof source !== 'object') return null
  try {
    return builder.image(source).width(width).auto('format').url()
  } catch {
    return null
  }
}

export type SanityTicketType = {
  _id?: string
  name: string
  tierCode?: string
  badge?: string
  price: number
  inventory?: number
  benefits?: string[]
  sortOrder?: number
}

export type SanityFaqItem = {
  question: string
  answer: string
  linkLabel?: string
  linkHref?: string
}

export type SanityGalleryItem = {
  image?: unknown
  url?: string
  caption: string
  alt?: string
}

export type SanityPartner = {
  name: string
  logo?: unknown
  logoUrl?: string
  url?: string
  invertOnDark?: boolean
  keepTones?: boolean
}

export type SanitySocialCollectible = {
  code?: string
  title: string
  caption: string
  image?: unknown
  url?: string
  alt?: string
}

export type SanityPastEdition = {
  _id?: string
  title: string
  dateLabel: string
  caption?: string
  description: string
  posterImage?: unknown
  posterUrl?: string
}

export type SanityCustomField = {
  key: string
  label: string
  placeholder?: string
  type?: 'text' | 'tel' | 'select'
  options?: string[]
  required?: boolean
}

export type SanityCheckoutFormConfig = {
  eyebrow?: string
  title?: string
  titleAccent?: string
  maxQuantity?: number
  nameLabel?: string
  namePlaceholder?: string
  emailLabel?: string
  emailHint?: string
  emailPlaceholder?: string
  mobileLabel?: string
  mobilePrefix?: string
  mobilePlaceholder?: string
  showCity?: boolean
  requireCity?: boolean
  cityLabel?: string
  cityPlaceholder?: string
  showDob?: boolean
  requireDob?: boolean
  dobLabel?: string
  dobHint?: string
  minAge?: number
  showGender?: boolean
  requireGender?: boolean
  genderLabel?: string
  genderOptions?: string[]
  customFields?: SanityCustomField[]
  submitButtonLabel?: string
  secureNote?: string
}

export type SanitySiteSettings = {
  brandName?: string
  organizerName?: string
  logo?: unknown
  navNightLabel?: string
  navEditionsLabel?: string
  navContactLabel?: string
  navTicketsLabel?: string
  contactPhone?: string
  contactEmail?: string
  instagramHandle?: string
  instagramUrl?: string
  editionsTitle?: string
  editionsAccent?: string
  editionsSubtitle?: string
  editionsArchiveTitle?: string
  editionsArchiveAccent?: string
  contactTitle?: string
  contactAccent?: string
  contactSubtitle?: string
  contactFormTitle?: string
  contactFormIntro?: string
  contactNameLabel?: string
  contactNamePlaceholder?: string
  contactEmailLabel?: string
  contactEmailOptionalTag?: string
  contactEmailPlaceholder?: string
  contactSubjectLabel?: string
  contactSubjects?: Array<{ value: string; label: string }>
  contactMessageLabel?: string
  contactMessagePlaceholder?: string
  contactSubmitLabel?: string
  contactInstagramLabel?: string
  contactSuccessMessage?: string
  partnerPitch?: string
  footerStatementLine1?: string
  footerStatementAccent?: string
  footerExploreHeading?: string
  footerFollowHeading?: string
  legalText?: string
}

export type SanityEvent = {
  _id?: string
  title?: string
  editionSubtitle?: string
  shortTitle?: string
  preloaderLabel?: string
  eyebrow?: string
  tagline?: string
  scrollNote?: string
  heroWords?: string[]
  ballLabels?: Array<{ word?: string; tagline?: string }>
  heroCopy?: string
  heroCtaLabel?: string
  heroPosterKicker?: string
  posterImage?: unknown
  posterCaption?: string
  djLightsEnabled?: boolean
  date?: string
  endDate?: string
  timeLabel?: string
  venue?: string
  neighborhood?: string
  city?: string
  address?: string
  mapsUrl?: string
  ageRestriction?: string
  dressCode?: string
  storyTitle?: string
  storyAccent?: string
  storyCopy?: string
  handChapterTitle?: string
  handHint?: string
  passageCaption?: string
  passageSkipLabel?: string
  memoriesTitle?: string
  memoriesAccent?: string
  memoriesNote?: string
  floorTitle?: string
  floorCtaLabel?: string
  finaleEyebrow?: string
  finaleLine1?: string
  finaleLine2?: string
  finaleCtaLabel?: string
  bentoHeading?: string
  bentoMood?: string
  cartridgeTopLabel?: string
  cartridgeBottomLabel?: string
  archiveCardTitle?: string
  archivePreviewCards?: Array<{ title?: string; image?: unknown }>
  sinceYear?: string
  discoTitle?: string
  discoLinkLabel?: string
  discoTouchCaption?: string
  mapCaption?: string
  countdownDefaultText?: string
  ticketEyebrow?: string
  saleStatus?: 'open' | 'coming_soon' | 'sold_out' | 'closed'
  ticketOrderCtaLabel?: string
  ticketFineprint?: string
  ticketArchiveLinkLabel?: string
  checkoutForm?: SanityCheckoutFormConfig
  galleryItems?: SanityGalleryItem[]
  instagramHandle?: string
  instagramUrl?: string
  instagramTagline?: string
  instagramPostsCount?: number
  instagramFollowersCount?: number
  instagramFollowingCount?: number
  socialCollectibles?: SanitySocialCollectible[]
  practicalHeading?: string
  practicalHomeLabel?: string
  practicalNightLabel?: string
  practicalNightValue?: string
  practicalNote?: string
  infoRows?: Array<{ label: string; value: string }>
  faqHeading?: string
  faqItems?: SanityFaqItem[]
  partnerCtaLabel?: string
  partners?: SanityPartner[]
  ticketTypes?: SanityTicketType[]
  pastEditions?: SanityPastEdition[]
  siteSettings?: SanitySiteSettings
}

const query = encodeURIComponent(`{
  "event": *[_type == "event" && published == true][0]{
    ...,
    "ticketTypes": *[_type == "ticketType" && active == true && references(^._id)] | order(coalesce(sortOrder, 99) asc, price asc) {
      _id, name, tierCode, badge, price, inventory, benefits, sortOrder
    }
  },
  "pastEditions": *[_type == "pastEdition"] | order(coalesce(sortOrder, 99) asc, editionDate desc) {
    _id, title, dateLabel, caption, description, posterImage
  },
  "siteSettings": *[_type == "siteSettings"][0]
}`)

let cachedSanityPromise: Promise<SanityEvent | null> | null = null

export function loadSanityEvent(forceRefresh = false): Promise<SanityEvent | null> {
  if (cachedSanityPromise && !forceRefresh) return cachedSanityPromise
  // Use same-origin /api/sanity proxy first (avoids CORS in dev and custom domains), fallback to direct Sanity API
  const run = async (): Promise<SanityEvent | null> => {
    const endpoints = [
      `/api/sanity?query=${query}`,
      `https://${projectId}.api.sanity.io/v2025-01-01/data/query/${dataset}?query=${query}`,
    ]
    for (const url of endpoints) {
      try {
        const r = await fetch(url)
        if (!r.ok) continue
        const data = await r.json()
        if (!data?.result) continue
        const ev = data.result.event || {}
        return {
          ...ev,
          pastEditions: data.result.pastEditions || [],
          siteSettings: data.result.siteSettings || undefined,
        }
      } catch {
        // try next endpoint
      }
    }
    cachedSanityPromise = null
    return null
  }
  cachedSanityPromise = run()
  return cachedSanityPromise
}
