import { useEffect, useInsertionEffect } from 'react'

export function useStylesheet(href: string | null) {
  useInsertionEffect(() => {
    if (!href) return
    const existing = document.querySelector<HTMLLinkElement>('link[data-inferno-route-css="true"]')
    if (existing && existing.getAttribute('href') === href) return
    if (existing) existing.remove()

    const link = document.createElement('link')
    link.rel = 'stylesheet'
    link.href = href
    link.dataset.infernoRouteCss = 'true'
    // Prepend so route CSS loads before custom #new-year-inferno overrides, matching test/index.html
    document.head.prepend(link)

    return () => {
      link.remove()
    }
  }, [href])
}

export function useBodyClass(classKey: string) {
  useEffect(() => {
    const list = classKey.split(' ').filter(Boolean)
    for (const c of list) document.body.classList.add(c)
    return () => {
      for (const c of list) document.body.classList.remove(c)
    }
  }, [classKey])
}

export function useModuleScript(src: string | null) {
  useInsertionEffect(() => {
    if (!src) return
    if (document.querySelector(`script[data-inferno-module="${src}"]`)) return

    const script = document.createElement('script')
    script.type = 'module'
    script.crossOrigin = 'anonymous'
    script.src = src
    script.dataset.infernoModule = src
    document.head.appendChild(script)
  }, [src])
}
