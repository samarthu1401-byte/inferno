const projectId = 'v8a53peq'
const dataset = 'production'
const query = encodeURIComponent('*[_type == "event" && published == true][0]{..., "ticketTypes": *[_type == "ticketType" && active == true && references(^._id)]{name,price,benefits}}')
export async function loadSanityEvent() {
  const r = await fetch(`https://${projectId}.api.sanity.io/v2025-01-01/data/query/${dataset}?query=${query}`)
  if (!r.ok) return null
  const data = await r.json()
  return data.result || null
}
