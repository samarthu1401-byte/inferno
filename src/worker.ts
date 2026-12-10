const neonApi = 'https://br-floral-flower-bi7e5voh-api.compute.c-5.ap-southeast-1.aws.neon.tech'

export default {
  async fetch(request: Request, env: { ASSETS?: { fetch: (request: Request) => Promise<Response> } }): Promise<Response> {
    const incoming = new URL(request.url)
    if (incoming.pathname === '/api' || incoming.pathname.startsWith('/api/')) {
      const target = new URL(neonApi + incoming.pathname.slice(4) + incoming.search)
      return fetch(new Request(target, request))
    }
    if (incoming.pathname === '/admin' || incoming.pathname === '/staff') {
      return fetch(new Request(new URL('/', request.url), request))
    }
    // The Cloudflare Vite dev adapter does not inject ASSETS. Let Vite serve
    // the request locally; deployed Workers still use the asset binding.
    if (!env?.ASSETS) {
      return fetch(request)
    }
    const asset = await env.ASSETS.fetch(request)
    if (asset.status === 404 && !incoming.pathname.includes('.')) {
      const fallback = new URL('/index.html', request.url)
      return env.ASSETS.fetch(new Request(fallback, request))
    }
    return asset
  },
}
