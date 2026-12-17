interface Window {
  Razorpay?: new (options: Record<string, unknown>) => { open: () => void }
  Cashfree?: (options: { mode: 'sandbox' | 'production' }) => { checkout: (options: { paymentSessionId: string; redirectTarget?: string }) => Promise<unknown> }
}

declare module '/assets/*.js' {
  export const mountTicketWall: ((el: HTMLElement | null) => Promise<unknown>) | undefined
}
