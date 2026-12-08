import test from 'node:test'
import assert from 'node:assert/strict'
import { TYPES, SIZES, todaysHours, allRoutes, HOLIDAYS } from '../src/data.js'
import { validateEnquiry, parsePostcode, sizesFor, validCombo, londonDate, addDays } from '../src/enquiry.js'

const NOW = new Date('2026-12-08T10:00:00Z')
const good = { waste: 'general', size: '8', postcode: 'le4 9lg', name: 'Sam Carter', phone: '0116 496 0000', date: '', road: false }

test('accepts a valid enquiry and normalises it', () => {
  const r = validateEnquiry(good, NOW)
  assert.equal(r.ok, true)
  assert.equal(r.value.postcode, 'LE4 9LG')
  assert.equal(r.value.wasteName, 'General waste')
  assert.equal(r.value.sizeName, "8 yard (6 m³) Builder's")
  assert.equal(r.value.postcodeArea, 'LE postcode')
})

test('every waste type and size: only catalogue combinations pass', () => {
  const allSizes = [...Object.keys(SIZES), 'sealed']
  let valid = 0, invalid = 0
  for (const t of TYPES) for (const s of allSizes) {
    const r = validateEnquiry({ ...good, waste: t.id, size: s }, NOW)
    const expected = t.sizes.includes(s)
    assert.equal(r.ok, expected, `${t.id} + ${s}`)
    assert.equal(validCombo(t.id, s), expected)
    expected ? valid++ : invalid++
  }
  assert.equal(valid, TYPES.reduce((n, t) => n + t.sizes.length, 0))
  assert.ok(invalid > 0)
})

test('soil and muck offers only 4 and 5 yard; asbestos only the sealed container', () => {
  assert.deepEqual(sizesFor('muck'), ['4', '5'])
  assert.deepEqual(sizesFor('asbestos'), ['sealed'])
  assert.match(validateEnquiry({ ...good, waste: 'muck', size: '16' }, NOW).errors.size, /not offered for soil & muck/)
  assert.equal(validateEnquiry({ ...good, waste: 'general', size: 'sealed' }, NOW).ok, false)
})

test('postcode: format check and LE prefix only', () => {
  assert.deepEqual(parsePostcode(' le49lg '), { pretty: 'LE4 9LG', outward: 'LE4', local: true })
  assert.equal(parsePostcode('LE67 1AB').local, true)
  assert.equal(parsePostcode('NG1 1AA').local, false)
  assert.equal(parsePostcode('LEEDS'), null)
  assert.equal(parsePostcode('LE4'), null)
  assert.equal(parsePostcode(''), null)
  assert.equal(validateEnquiry({ ...good, postcode: '' }, NOW).errors.postcode, 'Enter the delivery postcode.')
  assert.match(validateEnquiry({ ...good, postcode: 'LE4' }, NOW).errors.postcode, /full UK postcode/)
})

test('name, phone and date rules', () => {
  assert.ok(validateEnquiry({ ...good, name: '' }, NOW).errors.name)
  assert.ok(validateEnquiry({ ...good, phone: '' }, NOW).errors.phone)
  assert.ok(validateEnquiry({ ...good, phone: '12345' }, NOW).errors.phone)
  assert.ok(validateEnquiry({ ...good, phone: 'call me' }, NOW).errors.phone)
  assert.equal(validateEnquiry({ ...good, phone: '+44 7700 900123' }, NOW).ok, true)
  assert.ok(validateEnquiry({ ...good, date: '2026-12-08' }, NOW).errors.date, 'today is too soon')
  assert.ok(validateEnquiry({ ...good, date: '2026-02-30' }, NOW).errors.date, 'not a real date')
  assert.ok(validateEnquiry({ ...good, date: '2028-01-01' }, NOW).errors.date, 'too far ahead')
  assert.equal(validateEnquiry({ ...good, date: '2026-12-09' }, NOW).ok, true)
  assert.equal(validateEnquiry({ ...good, road: 'on' }, NOW).value.road, true)
})

test('dates use UK time', () => {
  assert.equal(londonDate(new Date('2026-06-30T23:30:00Z')), '2026-07-01') // BST
  assert.equal(londonDate(new Date('2026-12-08T23:30:00Z')), '2026-12-08') // GMT
  assert.equal(addDays('2026-12-31', 1), '2027-01-01')
})

test("today's hours follow the UK weekday and allow holiday exceptions", () => {
  assert.equal(todaysHours(new Date('2026-12-08T10:00:00Z')).label, "Today's hours 07:30 – 16:30") // Tuesday
  assert.equal(todaysHours(new Date('2026-12-12T10:00:00Z')).label, "Today's hours 07:30 – 11:30") // Saturday
  assert.equal(todaysHours(new Date('2026-12-13T10:00:00Z')).label, 'Closed today') // Sunday
  assert.equal(todaysHours(new Date('2026-07-04T23:30:00Z')).day, 0) // Saturday night UTC is Sunday in the UK
  HOLIDAYS['2026-12-25'] = null
  assert.equal(todaysHours(new Date('2026-12-25T10:00:00Z')).label, 'Closed today')
  delete HOLIDAYS['2026-12-25']
  assert.equal(todaysHours(new Date('2026-12-25T10:00:00Z')).label, "Today's hours 07:30 – 16:30")
})

test('route list covers every page once', () => {
  const routes = allRoutes()
  assert.equal(new Set(routes).size, routes.length)
  assert.equal(routes.length, 2 + TYPES.length + TYPES.reduce((n, t) => n + t.sizes.length, 0) + 1)
})
