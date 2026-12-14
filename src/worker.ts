const neonApi = 'https://br-floral-flower-bi7e5voh-api.compute.c-5.ap-southeast-1.aws.neon.tech'
const deployedApiProxy = 'https://inferno.dhanushags01.workers.dev'
const sanityQueryEndpoint = 'https://v8a53peq.api.sanity.io/v2025-01-01/data/query/production'

function forwardRequest(targetUrl: URL, incoming: Request): Request {
  const headers = new Headers(incoming.headers)
  headers.delete('host')
  const init: RequestInit = {
    method: incoming.method,
    headers,
  }
  if (incoming.method !== 'GET' && incoming.method !== 'HEAD') {
    init.body = incoming.body
  }
  return new Request(targetUrl.toString(), init)
}

export default {
  async fetch(request: Request, env: { ASSETS?: { fetch: (request: Request) => Promise<Response> } }): Promise<Response> {
    const incoming = new URL(request.url)

    if (incoming.pathname === '/api/sanity') {
      const target = new URL(sanityQueryEndpoint + incoming.search)
      const res = await fetch(target.toString(), { headers: { accept: 'application/json' } })
      return new Response(res.body, {
        status: res.status,
        headers: {
          'content-type': 'application/json',
          'cache-control': 'no-store, max-age=0',
        },
      })
    }

    if (incoming.pathname === '/api' || incoming.pathname.startsWith('/api/')) {
      const target = new URL(neonApi + incoming.pathname.slice(4) + incoming.search)
      if (!env?.ASSETS) {
        const cloned = request.clone()
        try {
          return await fetch(forwardRequest(target, request))
        } catch {
          try {
            const fallback = new URL(deployedApiProxy + incoming.pathname + incoming.search)
            return await fetch(forwardRequest(fallback, cloned))
          } catch {
            return new Response(JSON.stringify({ error: 'API unreachable in local dev' }), {
              status: 502,
              headers: { 'content-type': 'application/json' },
            })
          }
        }
      }
      return fetch(new Request(target, request))
    }
    if (!env?.ASSETS) return fetch(request)
    return env.ASSETS.fetch(request)
  },
}
