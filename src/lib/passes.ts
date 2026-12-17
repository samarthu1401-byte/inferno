import { API } from './api'

export type IssuedPass = {
  ticketNumber: string
  downloadUrl: string
}

export function resolveDownloadUrl(raw: string | null | undefined): string {
  const value = String(raw || '').trim()
  if (!value) return ''
  if (value.startsWith('http://') || value.startsWith('https://')) return value
  if (value.startsWith('/api/')) return value
  return `${API}${value.startsWith('/') ? '' : '/'}${value}`
}

export function withInlineParam(url: string): string {
  if (!url) return ''
  return `${url}${url.includes('?') ? '&' : '?'}inline=1`
}

export function triggerPdfDownload(url: string, filename: string) {
  try {
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.rel = 'noopener'
    document.body.appendChild(a)
    a.click()
    a.remove()
  } catch {
    // User can still tap the Download PDF button directly
  }
}
