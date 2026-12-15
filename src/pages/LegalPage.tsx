import { SiteFooter, SiteNav } from '../components/SiteChrome'

type LegalKind = 'terms' | 'privacy' | 'refund'

const content: Record<LegalKind, { title: string; sections: Array<[string, string[]]> }> = {
  terms: {
    title: 'Terms & Conditions',
    sections: [
      ['General Information', ['New Year Inferno provides an online platform to explore event information and purchase tickets. These terms apply to all visitors, customers and ticket holders.']],
      ['Ticket Booking', ['Tickets are subject to availability.', 'A booking is confirmed only after successful payment.', 'Customers must provide accurate personal and contact information.', 'Booking confirmation and tickets are sent through the registered contact details.']],
      ['Entry Requirements', ['Customers must carry a valid ticket or digital QR code.', 'Valid government-issued photo identification may be required.', 'Entry is subject to venue capacity, security procedures, age restrictions and applicable law.']],
      ['Ticket Usage and Transfer', ['Every ticket is valid only for the specified event and category.', 'Duplicate, copied, forged or unauthorised tickets will not be accepted.', 'Unauthorised resale or commercial redistribution is prohibited.']],
      ['Event Changes and Conduct', ['The organiser may make reasonable changes to schedules or arrangements. Significant changes, postponements or cancellations will be communicated through available contact channels.', 'Attendees must follow venue rules, security instructions and applicable local laws.']],
      ['Payments and Contact', ['Prices and applicable charges are shown during checkout. Customers must never share banking credentials or OTPs with anyone claiming to represent the organiser. For assistance, use the Contact page.']],
    ],
  },
  privacy: {
    title: 'Privacy Policy',
    sections: [
      ['Information We Collect', ['Full name, mobile number, email address, ticket and booking details, ticket quantity and category, payment transaction references, and device, browser and website usage information.', 'We do not directly store complete card details, UPI PINs or banking passwords.']],
      ['How We Use Information', ['We use information to process bookings, send tickets and updates, provide support, verify entry, prevent fraud, improve the website and send permitted promotional communications.']],
      ['Payment Security', ['Online payments are processed through authorised third-party payment providers. Payment information is handled under the relevant provider policies.']],
      ['Sharing Information', ['We do not sell or rent personal information. Necessary information may be shared with event organisers, venue management, payment providers, ticket-verification providers, or authorities where required by law.']],
      ['Cookies and Security', ['Cookies and similar technologies may improve functionality and understand visitor activity. Browser settings can manage cookies. We take reasonable technical and organisational measures, but no internet system is completely secure.']],
      ['Rights and Contact', ['You may request access to, correction or deletion of personal information, subject to legal retention requirements, and request to stop promotional messages. Contact us through the Contact page for privacy requests.']],
    ],
  },
  refund: {
    title: 'Refund & Cancellation Policy',
    sections: [
      ['Ticket Booking and Confirmation', ['Bookings are subject to successful payment. Customers receive confirmation and tickets through their registered contact details and are responsible for accurate booking information.']],
      ['Customer Cancellations', ['Tickets are non-refundable and non-cancellable once successfully booked. Personal reasons, changed plans, travel difficulties or inability to attend are generally not eligible for a refund. Tickets cannot be exchanged unless approved by the organiser. These conditions do not affect rights available under applicable law.']],
      ['Event Cancellation', ['If the organiser officially cancels the event without rescheduling, eligible customers will receive a refund of the ticket amount through the original payment method wherever possible.']],
      ['Postponement or Rescheduling', ['Existing tickets may remain valid for the rescheduled event. Refund requests, where applicable, will follow the organiser’s announced arrangements and applicable law.']],
      ['Failed or Duplicate Payments', ['If money is deducted but no ticket is generated, contact support. Duplicate or incorrect charges will be verified and refunded after confirmation.']],
      ['Processing and Assistance', ['Approved refunds are generally initiated within 7–10 business days. Bank or payment-gateway processing may take longer. Include your booking ID, registered mobile number and payment reference when requesting help.']],
    ],
  },
}

export function LegalPage({ kind }: { kind: LegalKind }) {
  const page = content[kind]
  return <>
    <SiteNav activePage="contact" />
    <main className="legal-page section-width">
      <p className="eyebrow">NEW YEAR INFERNO · INFORMATION</p>
      <h1>{page.title}</h1>
      <p className="legal-updated">Last updated: December 15, 2026</p>
      {page.sections.map(([heading, paragraphs]) => <section key={heading}>
        <h2>{heading}</h2>
        {paragraphs.map(text => <p key={text}>{text}</p>)}
      </section>)}
    </main>
    <SiteFooter activePage="contact" />
  </>
}
