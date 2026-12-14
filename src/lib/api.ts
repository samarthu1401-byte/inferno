export const API = import.meta.env.VITE_API_URL || '/api'

export type TicketOption = {
  id?: string
  sanityId?: string
  tierCode?: string
  name: string
  badge?: string
  price: number
  benefits?: string[]
  note?: string
  inventory?: number
  sold?: number
}

export const DEFAULT_TICKETS: TicketOption[] = [
  {
    id: 'general',
    tierCode: 'general',
    name: 'General Access',
    badge: 'Standard',
    price: 1399,
    benefits: ['Dance floor access', 'Welcome drink included'],
    note: 'Dance floor access · welcome drink',
  },
  {
    id: 'vip',
    tierCode: 'vip',
    name: 'VIP Experience',
    badge: 'Priority',
    price: 1899,
    benefits: ['Priority gate entry', 'Premium bar access', 'Dedicated lounge access'],
    note: 'Priority entry · premium bar access',
  },
]

export function formatINR(rupees: number) {
  return `₹${Number(rupees).toLocaleString('en-IN')}.00`
}

let cachedEventsPromise: Promise<unknown[] | null> | null = null
let cachedEventsAt = 0
export function loadPublicEvents(forceRefresh = false): Promise<unknown[] | null> {
  if (cachedEventsPromise && !forceRefresh && Date.now() - cachedEventsAt < 15_000) return cachedEventsPromise
  cachedEventsPromise = fetch(`${API}/events`, { cache: 'no-store' })
    .then(r => (r.ok ? r.json() : null))
    .then(data => (Array.isArray(data) ? data : null))
    .catch(() => {
      cachedEventsPromise = null
      cachedEventsAt = 0
      return null
    })
  cachedEventsAt = Date.now()
  return cachedEventsPromise
}
