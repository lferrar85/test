/* POST /api/enquiry
   Validates a skip enquiry on the server, then hands the accepted enquiry to
   Netlify Forms (form "skip-enquiry"), which stores it and sends whatever
   notifications are configured for that form in the Netlify dashboard.
   The recipient inbox is therefore set in Netlify, not in this code. */
import { validateEnquiry, FORM_NAME, HONEYPOT } from '../../src/enquiry.js'

const MAX_BODY = 4096
const MIN_FILL_MS = 2500 // a person cannot fill the form faster than this

const json = (status, body) => new Response(JSON.stringify(body), {
  status,
  headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' },
})

export default async function handler(req) {
  if (req.method !== 'POST') return json(405, { ok: false, code: 'method', message: 'This address only accepts enquiry form submissions.' })

  const url = new URL(req.url)
  const origin = req.headers.get('origin')
  if (origin) {
    let host = ''
    try { host = new URL(origin).host } catch { /* malformed origin */ }
    if (host !== url.host) return json(403, { ok: false, code: 'origin', message: 'Please send the form from the Watts website.' })
  }
  if (!(req.headers.get('content-type') || '').toLowerCase().startsWith('application/json')) {
    return json(415, { ok: false, code: 'type', message: 'The form was sent in a format we cannot read.' })
  }

  let text
  try { text = await req.text() } catch { return json(400, { ok: false, code: 'body', message: 'We could not read the form.' }) }
  if (text.length > MAX_BODY) return json(413, { ok: false, code: 'size', message: 'The form is too long.' })
  let data
  try { data = JSON.parse(text) } catch { data = null }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return json(400, { ok: false, code: 'body', message: 'We could not read the form.' })

  // Spam: a filled honeypot or an impossibly fast submission is dropped quietly.
  // The reply looks like success so a bot learns nothing; nothing is stored or sent.
  const elapsed = Number(data.elapsed)
  if (String(data[HONEYPOT] ?? '') !== '' || !Number.isFinite(elapsed) || elapsed < MIN_FILL_MS) {
    return json(200, { ok: true, accepted: false })
  }

  const result = validateEnquiry(data)
  if (!result.ok) return json(422, { ok: false, code: 'invalid', message: 'Please check the highlighted details.', errors: result.errors })
  const v = result.value

  const fields = new URLSearchParams({
    'form-name': FORM_NAME,
    [HONEYPOT]: '',
    'waste-type': v.wasteName,
    'skip-size': v.sizeName,
    postcode: v.postcode,
    'postcode-area': v.postcodeArea,
    name: v.name,
    phone: v.phone,
    'preferred-date': v.date || 'Flexible',
    'on-the-road': v.road ? 'Yes, permit needed' : 'No',
  })

  let res
  try {
    res = await fetch(`${url.origin}/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: fields.toString(),
      redirect: 'manual',
    })
  } catch {
    return json(502, { ok: false, code: 'delivery', message: 'We could not send your request just now. Please try again, or call 0116 266 7497.' })
  }
  // Netlify Forms answers an accepted submission with 200 (or a 3xx to a thank-you page).
  if (res.status >= 400) {
    return json(502, { ok: false, code: 'delivery', message: 'We could not send your request just now. Please try again, or call 0116 266 7497.' })
  }
  return json(200, { ok: true, accepted: true })
}

export const config = {
  path: '/api/enquiry',
  rateLimit: { windowLimit: 10, windowSize: 60, aggregateBy: ['ip', 'domain'] },
}
