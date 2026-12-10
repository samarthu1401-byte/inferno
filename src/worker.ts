const neonApi = 'https://br-floral-flower-bi7e5voh-api.compute.c-5.ap-southeast-1.aws.neon.tech'

export default {
  async fetch(request: Request, env: { ASSETS?: { fetch: (request: Request) => Promise<Response> } }): Promise<Response> {
    const incoming = new URL(request.url)
    if (incoming.pathname === '/api' || incoming.pathname.startsWith('/api/')) {
      const target = new URL(neonApi + incoming.pathname.slice(4) + incoming.search)
      return fetch(new Request(target, request))
    }
    // The Cloudflare Vite dev adapter does not inject ASSETS. Let Vite serve
    // the request locally; deployed Workers still use the asset binding.
    if (!env?.ASSETS) return fetch(request)
    return env.ASSETS.fetch(request)
  },
}
