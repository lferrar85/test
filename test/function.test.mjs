import test from 'node:test'
import assert from 'node:assert/strict'
import handler, { config } from '../netlify/functions/enquiry.mjs'

const ORIGIN = 'https://site.test'
const good = { waste: 'muck', size: '5', postcode: 'LE4 9LG', name: 'Sam Carter', phone: '0116 496 0000', date: '', road: true, 'bot-field': '', elapsed: 9000 }
const post = (body, headers = {}) => new Request(`${ORIGIN}/api/enquiry`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: ORIGIN, ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) })

/* Stand-in for Netlify Forms: records what the function forwards. */
function mockForms(t, reply = () => new Response('ok', { status: 200 })) {
  const calls = []
  const real = globalThis.fetch
  globalThis.fetch = async (url, init) => { calls.push({ url: String(url), init }); return reply() }
  t.after(() => { globalThis.fetch = real })
  return calls
}

test('accepted enquiry is forwarded to the Netlify form with every field', async (t) => {
  const calls = mockForms(t)
  const res = await handler(post(good))
  assert.equal(res.status, 200)
  assert.deepEqual(await res.json(), { ok: true, accepted: true })
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, `${ORIGIN}/`)
  const f = Object.fromEntries(new URLSearchParams(calls[0].init.body))
  assert.deepEqual(f, {
    'form-name': 'skip-enquiry', 'bot-field': '', 'waste-type': 'Soil & muck', 'skip-size': '5 yard (4 m³) Midi',
    postcode: 'LE4 9LG', 'postcode-area': 'LE postcode', name: 'Sam Carter', phone: '0116 496 0000', 'preferred-date': 'Flexible', 'on-the-road': 'Yes, permit needed',
  })
})

test('server rejects a size the catalogue does not offer for that waste', async (t) => {
  const calls = mockForms(t)
  const res = await handler(post({ ...good, size: '16' }))
  assert.equal(res.status, 422)
  const body = await res.json()
  assert.equal(body.ok, false)
  assert.match(body.errors.size, /not offered/)
  assert.equal(calls.length, 0, 'nothing forwarded')
})

test('server rejects missing and malformed fields', async (t) => {
  const calls = mockForms(t)
  const res = await handler(post({ ...good, postcode: 'nope', name: '', phone: '123' }))
  assert.equal(res.status, 422)
  assert.deepEqual(Object.keys((await res.json()).errors).sort(), ['name', 'phone', 'postcode'])
  assert.equal(calls.length, 0)
})

test('asbestos only goes through with the sealed container', async (t) => {
  mockForms(t)
  assert.equal((await handler(post({ ...good, waste: 'asbestos', size: 'sealed' }))).status, 200)
  assert.equal((await handler(post({ ...good, waste: 'asbestos', size: '8' }))).status, 422)
})

test('spam: honeypot or an instant submission is dropped without forwarding', async (t) => {
  const calls = mockForms(t)
  for (const body of [{ ...good, 'bot-field': 'x' }, { ...good, elapsed: 300 }, { ...good, elapsed: undefined }]) {
    const res = await handler(post(body))
    assert.deepEqual(await res.json(), { ok: true, accepted: false })
  }
  assert.equal(calls.length, 0)
})

test('delivery failure is reported, not swallowed', async (t) => {
  mockForms(t, () => new Response('no', { status: 500 }))
  const res = await handler(post(good))
  assert.equal(res.status, 502)
  assert.equal((await res.json()).code, 'delivery')
  globalThis.fetch = async () => { throw new Error('network') }
  assert.equal((await handler(post(good))).status, 502)
})

test('refuses other methods, origins, content types and oversized or broken bodies', async (t) => {
  const calls = mockForms(t)
  assert.equal((await handler(new Request(`${ORIGIN}/api/enquiry`))).status, 405)
  assert.equal((await handler(post(good, { Origin: 'https://evil.test' }))).status, 403)
  assert.equal((await handler(post(good, { 'Content-Type': 'text/plain' }))).status, 415)
  assert.equal((await handler(post('{not json'))).status, 400)
  assert.equal((await handler(post({ ...good, name: 'x'.repeat(5000) }))).status, 413)
  assert.equal(calls.length, 0)
})

test('function is routed at /api/enquiry with a rate limit', () => {
  assert.equal(config.path, '/api/enquiry')
  assert.ok(config.rateLimit.windowLimit > 0)
})
