/* Enquiry rules shared by the quote drawer (browser) and the Netlify function
   (server). The catalogue in data.js is the single source of truth for which
   sizes go with which waste type. No DOM or Node APIs in this file. */
import { TYPES, SIZES, SEALED } from './data.js'

export const FORM_NAME = 'skip-enquiry'
export const HONEYPOT = 'bot-field'

export const typeById = (id) => TYPES.find((t) => t.id === id)
export const sizeById = (id) => (id === 'sealed' ? SEALED : SIZES[id])
export const sizesFor = (typeId) => typeById(typeId)?.sizes ?? []
export const validCombo = (typeId, sizeId) => sizesFor(typeId).includes(sizeId)
export const sizeLabel = (id) => {
  const s = sizeById(id)
  if (!s) return ''
  return id === 'sealed' ? 'Sealed asbestos container' : id === 'roro' ? 'Roll-on / roll-off' : `${s.yd} yard (${s.m3} m³) ${s.name}`
}

/* Postcode: checks the UK format only, and whether the outward code starts LE.
   It does not look the postcode up, so it cannot confirm that it exists or
   that we deliver there. Coverage is confirmed by phone. */
export function parsePostcode(value) {
  const raw = String(value ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
  if (!/^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/.test(raw)) return null
  const outward = raw.slice(0, -3)
  return { pretty: `${outward} ${raw.slice(-3)}`, outward, local: /^LE\d{1,2}$/.test(outward) }
}

/* Today's date in the yard's time zone, as YYYY-MM-DD. */
export function londonDate(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now).map((x) => [x.type, x.value]))
  return `${p.year}-${p.month}-${p.day}`
}
export function addDays(ymd, n) {
  const d = new Date(`${ymd}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)

/* Returns { ok, errors: { field: message }, value }. `value` is the normalised
   enquiry and is only meaningful when ok is true. */
export function validateEnquiry(input, now = new Date()) {
  const errors = {}
  const waste = clean(input.waste, 40)
  const size = clean(input.size, 40)
  const name = clean(input.name, 200)
  const phoneRaw = clean(input.phone, 40)
  const date = clean(input.date, 10)
  const road = input.road === true || input.road === 'on' || input.road === 'yes' || input.road === 'true'

  const type = typeById(waste)
  if (!type) errors.waste = 'Choose what is going in the skip.'
  if (!sizeById(size)) errors.size = 'Choose a skip size.'
  else if (type && !validCombo(waste, size)) errors.size = `That size is not offered for ${type.name.toLowerCase()}. Choose one of the sizes shown.`

  const pc = parsePostcode(input.postcode)
  if (!clean(input.postcode, 20)) errors.postcode = 'Enter the delivery postcode.'
  else if (!pc) errors.postcode = 'Enter a full UK postcode, for example LE4 9LG.'

  if (name.length < 2) errors.name = 'Enter your name.'
  else if (name.length > 80) errors.name = 'Use a name of 80 characters or fewer.'

  const digits = phoneRaw.replace(/\D/g, '')
  if (!phoneRaw) errors.phone = 'Enter a phone number we can call you back on.'
  else if (!/^[+\d][\d\s().-]*$/.test(phoneRaw) || digits.length < 10 || digits.length > 15) errors.phone = 'Enter a phone number with 10 to 15 digits.'

  if (date) {
    const today = londonDate(now)
    const real = /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(`${date}T12:00:00Z`)) && new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) === date
    if (!real) errors.date = 'Choose a valid date, or leave it blank.'
    else if (date <= today) errors.date = 'Choose a date from tomorrow onwards, or leave it blank.'
    else if (date > addDays(today, 365)) errors.date = 'Choose a date within the next year, or leave it blank.'
  }

  const ok = Object.keys(errors).length === 0
  return {
    ok,
    errors,
    value: ok ? {
      waste, wasteName: type.name, size, sizeName: sizeLabel(size),
      postcode: pc.pretty, postcodeArea: pc.local ? 'LE postcode' : 'Outside LE postcodes',
      name, phone: phoneRaw, date, road,
    } : null,
  }
}
