import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { build } from 'esbuild'
import { JSDOM } from 'jsdom'

// Exercise the real checkout with local stubs. No network or payment SDK is used.
const dom = new JSDOM('<div id="root"></div>', { url: 'https://test.invalid/tickets' })
for (const key of ['window', 'document', 'Event', 'HTMLElement', 'sessionStorage', 'location'])
  globalThis[key] = dom.window[key]
globalThis.IS_REACT_ACT_ENVIRONMENT = true
const { act, createElement } = await import('react')
const { createRoot } = await import('react-dom/client')
const { outputFiles } = await build({
  entryPoints: ['src/components/CheckoutModal.tsx'], write: false, bundle: true,
  platform: 'node', format: 'cjs', packages: 'external', jsx: 'automatic',
  define: { 'import.meta.env': '{}' }, loader: { '.css': 'empty' },
})
const mod = { exports: {} }
new Function('require', 'module', outputFiles[0].text)(createRequire(import.meta.url), mod)
const root = createRoot(document.querySelector('#root'))
const html = (status = 200) => new Response('<!DOCTYPE html><title>Unavailable</title>', {
  status, headers: { 'Content-Type': 'text/html' },
})
const confirmed = () => Response.json({ status: 'test_paid' })
const cases = [
  { name: 'Normal verification', verify: confirmed },
  { name: 'HTML during verification', verify: () => html(), status: confirmed },
  { name: 'Network failure during verification', verify: () => { throw new TypeError('Offline') }, status: confirmed },
  { name: 'HTML during verification and status check', verify: () => html(), status: () => html(502), retry: true },
  { name: 'HTML instead of an order', order: () => html() },
  { name: 'HTML error page', order: () => html(503) },
  { name: 'Empty result', order: () => new Response(null, { status: 204 }) },
  { name: 'Missing order fields', order: () => Response.json({}) },
  { name: 'Wrong provider', order: () => Response.json({ provider: 'razorpay', orderId: 'sample', keyId: 'fake', amount: 100, currency: 'INR' }) },
]
let failed = 0
for (const { name, status, order, verify, retry } of cases) {
  const requests = []
  const opened = []
  window.Razorpay = class { open() { opened.push('razorpay') } }
  window.Cashfree = () => ({ checkout: async () => { opened.push('cashfree') } })
  globalThis.fetch = async path => {
    if (path === '/api/customer/session') return Response.json({ email: 'test@example.invalid' })
    requests.push(path)
    if (path === '/api/orders') return order ? order() : Response.json({
      orderId: 'sample', provider: 'cashfree', paymentSessionId: 'dummy', cashfreeEnv: 'sandbox',
    })
    if (path === '/api/orders/verify') return verify()
    if (path === '/api/orders/status?orderId=sample') return retry && requests.length === 4 ? confirmed() : status()
    throw Error('Unexpected request')
  }
  await act(async () => root.render(createElement(mod.exports.CheckoutModal, {
    key: name, close() {}, option: { name: 'Test', price: 1 },
    checkout: { testMode: true, checkoutAllowed: true, gateway: { profile: 'cashfree:test', revision: 1 } },
    formConfig: { showCity: false, showDob: false, showGender: false },
  })))
  await act(() => new Promise(resolve => setTimeout(resolve, 15)))
  for (const [selector, value] of [['#inf-name', 'Test Guest'], ['#inf-mobile', '9123456780']]) {
    const input = document.querySelector(selector)
    Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, value)
    await act(async () => input.dispatchEvent(new Event('input', { bubbles: true })))
  }
  await act(async () => document.querySelector('button[type="submit"]').click())
  const message = document.querySelector('.inf-status-msg')?.textContent || ''
  try {
    assert.doesNotMatch(message, /DOCTYPE|Unexpected token|JSON|undefined|null/i)
    assert.deepEqual(opened, order ? [] : ['cashfree'])
    const expected = ['/api/orders']
    if (verify) expected.push('/api/orders/verify')
    if (status) expected.push('/api/orders/status?orderId=sample')
    assert.deepEqual(requests, expected)
    if (order) assert.match(message, /try again/i)
    else if (retry) {
      assert.match(message, /check.*status/i)
      const check = [...document.querySelectorAll('button')].find(button => button.textContent.includes('Check Pass Status'))
      await act(async () => check.click())
      assert.match(document.body.textContent, /Test payment confirmed/)
      assert.deepEqual(requests, [...expected, '/api/orders/status?orderId=sample'])
    } else assert.match(message, /Test payment confirmed/)
    console.log('PASS', name)
  } catch (e) {
    failed++
    console.error('FAIL', name, { message, opened, requests }, e.message)
  }
}
await act(async () => root.unmount())
dom.window.close()
assert.equal(failed, 0)
