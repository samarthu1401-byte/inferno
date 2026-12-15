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
  closeLabel?: string
  doneLabel?: string
  checkoutDismissedLabel?: string
  checkoutUnavailableLabel?: string
  dayPlaceholder?: string
  monthPlaceholder?: string
  yearPlaceholder?: string
  optionalLabel?: string
  processingLabel?: string
  confirmedTitle?: string
  confirmedAccent?: string
  passLabel?: string
  passesLabel?: string
  passSuccessPrefix?: string
  downloadLabel?: string
  checkStatusLabel?: string
  phoneError?: string
  dobCompleteError?: string
  dobInvalidError?: string
  ageError?: string
  genderError?: string
  customFieldError?: string
  checkoutStartingLabel?: string
  paymentVerifyingLabel?: string
  paymentPendingLabel?: string
}

export type SanitySiteSettings = {
  brandName?: string
  organizerName?: string
  logo?: unknown
  logoUrl?: string
  navNightLabel?: string
  navEditionsLabel?: string
  navContactLabel?: string
  navTicketsLabel?: string
  navPhotosLabel?: string
  navPracticalLabel?: string
  navMenuLabel?: string
  calmViewLabel?: string
  skipLinkLabel?: string
  navigationAriaLabel?: string
  closeDialogLabel?: string
  contactPhone?: string
  contactEmail?: string
  contactEmailHeading?: string
  contactEmailDescription?: string
  contactEmailCtaLabel?: string
  instagramHandle?: string
  instagramUrl?: string
  contactProfileImage?: unknown
  contactProfileImageUrl?: string
  contactProfileImageAlt?: string
  editionsTitle?: string
  editionsAccent?: string
  editionsSubtitle?: string
  editionsArchiveTitle?: string
  editionsArchiveAccent?: string
  editionsNextLabel?: string
  editionsTicketsLabel?: string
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
  contactInstagramDescription?: string
  contactInstagramCtaLabel?: string
  contactPostsLabel?: string
  contactFollowersLabel?: string
  contactFollowingLabel?: string
  contactCallHeading?: string
  contactCallDescription?: string
  contactCallCtaLabel?: string
  contactVenueHeading?: string
  contactVenueDescription?: string
  contactDirectionsLabel?: string
  contactPartnerHeading?: string
  contactPartnerCtaLabel?: string
  contactFallbackStatus?: string
  contactFallbackLabel?: string
  contactSendingLabel?: string
  contactValidationMessage?: string
  contactMinLengthMessage?: string
  allEditionsLabel?: string
  admitOneLabel?: string
  sinceLabel?: string
  galleryPreviousLabel?: string
  galleryNextLabel?: string
  socialFlipLabel?: string
  socialMoreLabel?: string
  socialBackLabel?: string
  socialTapHint?: string
  mapDirectionsLabel?: string
  faqMoreQuestion?: string
  faqMoreCta?: string
  footerStatementLine1?: string
  footerStatementAccent?: string
  footerStatementTicketsAria?: string
  footerStatementHomeAria?: string
  footerExploreHeading?: string
  footerFollowHeading?: string
  footerNextEditionLabel?: string
  footerHomeBaseLabel?: string
  footerPartnerLabel?: string
  footerInstagramLabel?: string
  legalText?: string
  legalTermsContent?: string
  legalPrivacyContent?: string
  legalRefundContent?: string
  legalLastUpdated?: string
  legalAtAGlanceLabel?: string
  legalSectionsLabel?: string
  legalTermsHighlights?: string
  legalPrivacyHighlights?: string
  legalRefundHighlights?: string
}

export type SanityEvent = {
  _id?: string
  title?: string
  editionSubtitle?: string
  shortTitle?: string
  preloaderLabel?: string
  eyebrow?: string
  heroTitle?: string
  heroAccent?: string
  heroFinalWord?: string
  tagline?: string
  scrollNote?: string
  heroWords?: string[]
  ballLabels?: Array<{ word?: string; tagline?: string; detail?: string }>
  heroCopy?: string
  heroCtaLabel?: string
  heroBallHint?: string
  heroStageKicker?: string
  heroStageFacts?: Array<{ label?: string; value?: string }>
  heroPosterKicker?: string
  posterImage?: unknown
  posterUrl?: string
  posterCaption?: string
  heroBallImageUrl?: string
  heroBallAlt?: string
  heroBallAriaLabel?: string
  djLightsEnabled?: boolean
  date?: string
  endDate?: string
  timeLabel?: string
  venue?: string
  neighborhood?: string
  city?: string
  address?: string
  mapsUrl?: string
  locationImage?: unknown
  locationImageUrl?: string
  locationImageAlt?: string
  ageRestriction?: string
  dressCode?: string
  storyTitle?: string
  storyAccent?: string
  storyCopy?: string
  handChapterTitle?: string
  handHint?: string
  handImageUrl?: string
  handImageAlt?: string
  handBallAriaLabel?: string
  passageCaption?: string
  passageAriaLabel?: string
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
  archivePreviewCards?: Array<{ title?: string; image?: unknown; url?: string }>
  instagramAvatarUrl?: string
  instagramAvatarAlt?: string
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
  ticketsOnSaleLabel?: string
  ticketSoldOutLabel?: string
  ticketComingSoonLabel?: string
  ticketClosedLabel?: string
  calendarLabel?: string
  checkoutForm?: SanityCheckoutFormConfig
  galleryItems?: SanityGalleryItem[]
  instagramHandle?: string
  instagramUrl?: string
  instagramTagline?: string
  instagramPostsCount?: number
  instagramFollowersCount?: number
  instagramFollowingCount?: number
  galleryScrollHint?: string
  socialCollectibles?: SanitySocialCollectible[]
  practicalHeading?: string
  practicalAccent?: string
  practicalHomeLabel?: string
  practicalHomeValue?: string
  practicalAddressLabel?: string
  practicalTimeLabel?: string
  practicalDressCodeLabel?: string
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
  "event": *[_type == "event" && published == true && !(_id in path("drafts.**"))][0]{
    ...,
    "ticketTypes": *[_type == "ticketType" && active == true && references(^._id)] | order(coalesce(sortOrder, 99) asc, price asc) {
      _id, name, tierCode, badge, price, inventory, benefits, sortOrder
    }
  },
  "pastEditions": *[_type == "pastEdition"] | order(coalesce(sortOrder, 99) asc, editionDate desc) {
    _id, title, dateLabel, caption, description, posterImage, posterUrl
  },
  "siteSettings": *[_type == "siteSettings"][0]
}`)

let cachedSanityPromise: Promise<SanityEvent | null> | null = null
let cachedSanityAt = 0
const SANITY_CACHE_MS = 15_000

export function loadSanityEvent(forceRefresh = false): Promise<SanityEvent | null> {
  if (cachedSanityPromise && !forceRefresh && Date.now() - cachedSanityAt < SANITY_CACHE_MS) return cachedSanityPromise
  cachedSanityPromise = null
  // Use same-origin /api/sanity proxy first (avoids CORS in dev and custom domains), fallback to direct Sanity API
  const run = async (): Promise<SanityEvent | null> => {
    const endpoints = [
      `/api/sanity?query=${query}`,
      `https://${projectId}.api.sanity.io/v2025-01-01/data/query/${dataset}?query=${query}`,
    ]
    for (const url of endpoints) {
      try {
        const r = await fetch(url, { cache: 'no-store' })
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
    cachedSanityAt = 0
    return null
  }
  cachedSanityPromise = run()
  cachedSanityAt = Date.now()
  return cachedSanityPromise
}
