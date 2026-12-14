interface Window {
  Razorpay?: new (options: Record<string, unknown>) => { open: () => void }
}

declare module '/assets/*.js' {
  export const mountTicketWall: ((el: HTMLElement | null) => Promise<unknown>) | undefined
}
