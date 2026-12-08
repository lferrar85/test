/* Browser checks against the built site (run `npm run build` first).
   Serves dist/ the way Netlify does (generated _redirects, 404.html, _headers
   content types) and runs the real enquiry function. Netlify Forms is replaced
   by a local mock that records what it receives, so nothing leaves this machine. */
import { createServer } from 'node:http'
import { readFileSync, existsSync, mkdirSync } from 'node:fs'
import { extname, join, normalize } from 'node:path'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import handler from '../netlify/functions/enquiry.mjs'
import { TYPES, todaysHours } from '../src/data.js'
import { sizeLabel } from '../src/enquiry.js'

const DIST = new URL('../dist/', import.meta.url).pathname
const SHOTS = new URL('../shots/', import.meta.url).pathname
mkdirSync(SHOTS, { recursive: true })
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.mp4': 'video/mp4', '.webm': 'video/webm', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8' }
const DEMO = !readFileSync(DIST + 'index.html', 'utf8').includes('data-netlify')
console.log(DEMO ? 'Checking the design preview build (enquiries off)' : 'Checking the live build (enquiries on)')
const rewrites = new Set(readFileSync(DIST + '_redirects', 'utf8').trim().split('\n').map((l) => l.split(/\s+/)[0]))

/* Mock Netlify Forms */
const forms = { mode: 'accept', delay: 0, received: [] }
const realFetch = globalThis.fetch
globalThis.fetch = async (url, init) => {
  if (!String(url).startsWith('http://127.0.0.1:')) return realFetch(url, init)
  if (forms.delay) await new Promise((r) => setTimeout(r, forms.delay))
  if (forms.mode === 'fail') return new Response('error', { status: 500 })
  forms.received.push(Object.fromEntries(new URLSearchParams(init.body)))
  return new Response('ok', { status: 200 })
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`)
  if (url.pathname === '/api/enquiry') {
    const chunks = []; for await (const c of req) chunks.push(c)
    const r = await handler(new Request(url, { method: req.method, headers: req.headers, body: req.method === 'POST' ? Buffer.concat(chunks) : undefined }))
    res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(await r.text()); return
  }
  let path = normalize(url.pathname).replace(/\/+$/, '') || '/'
  let status = 200
  let file = join(DIST, path === '/' ? 'index.html' : path)
  if (!existsSync(file) || !extname(file)) {
    if (rewrites.has(path)) file = DIST + 'index.html'
    else { file = DIST + '404.html'; status = 404 }
  }
  res.writeHead(status, { 'Content-Type': MIME[extname(file)] || 'application/octet-stream' })
  res.end(readFileSync(file))
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const BASE = `http://127.0.0.1:${server.address().port}`

// CHROMIUM_PATH lets the checks use a browser that is already installed
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {})
const results = []
const check = async (name, fn) => {
  try { await fn(); results.push(['pass', name]) } catch (e) { results.push(['FAIL', name, e.message.split('\n')[0]]) }
}
const TEL = new Set(['tel:+441162667497', 'tel:+441162668684'])

for (const [w, h] of [[375, 667], [390, 844], [768, 1024], [1440, 900]]) {
  const mobile = w <= 900
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: mobile, isMobile: w < 768 })
  const page = await ctx.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const T = (s) => `${w}px: ${s}`
  const go = async (p) => { const r = await page.goto(BASE + p, { waitUntil: 'load' }); await page.waitForSelector('#app > *'); return r }
  const noOverflow = async () => assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'page is wider than the screen')

  await check(T('homepage loads, fits the screen, shows today\'s hours'), async () => {
    await go('/')
    await noOverflow()
    assert.equal(await page.textContent('[data-open]'), todaysHours().label)
    assert.doesNotMatch(await page.content(), /Open today/)
    await page.screenshot({ path: `${SHOTS}e2e-${w}-home.png` })
  })

  await check(T('inner pages load directly; unknown addresses give a real 404'), async () => {
    for (const [p, h1] of [['/skips', 'Skip hire in Leicester'], ['/skips/soil-and-muck', 'Soil & muck skips'], ['/skips/soil-and-muck/4-yard-skip', '4 Yard Skip – Soil & muck'], ['/skips/asbestos/sealed-container', 'Sealed asbestos container'], ['/privacy', 'Privacy']]) {
      const r = await go(p)
      assert.equal(r.status(), 200, p)
      assert.equal((await page.textContent('h1')).replace(/\s+/g, ' ').trim(), h1)
      await noOverflow()
    }
    const r = await go('/skips/not-a-skip')
    assert.equal(r.status(), 404)
    assert.match(await page.textContent('h1'), /Page not found/)
    assert.equal(await page.getAttribute('meta[name="robots"]', 'content'), 'noindex')
  })

  await check(T('robots.txt and sitemap.xml are real files'), async () => {
    const robots = await page.request.get(BASE + '/robots.txt')
    assert.match(robots.headers()['content-type'], /text\/plain/)
    assert.match(await robots.text(), /^# Preview site/)
    const map = await page.request.get(BASE + '/sitemap.xml')
    assert.match(map.headers()['content-type'], /application\/xml/)
    assert.match(await map.text(), /^<\?xml/)
  })

  await check(T('titles and descriptions change per page; no mailto links; phone links are right'), async () => {
    const seen = new Set()
    for (const p of ['/', '/skips', '/skips/wood', '/skips/wood/8-yard-skip', '/privacy']) {
      await go(p)
      const key = (await page.title()) + '|' + (await page.getAttribute('meta[name="description"]', 'content'))
      assert.ok(!seen.has(key), `duplicate head on ${p}`); seen.add(key)
      assert.equal(await page.locator('a[href^="mailto:"]').count(), 0)
      const tels = await page.locator('a[href^="tel:"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')))
      assert.ok(tels.length > 0 && tels.every((t) => TEL.has(t)), `tel links on ${p}: ${tels}`)
    }
    // going back to the homepage restores its own description
    await go('/skips/wood'); await page.click('a.nav__logo'); await page.waitForFunction(() => location.pathname === '/')
    await page.waitForFunction(() => document.querySelector('meta[name="description"]').content.startsWith('Skip hire and scrap metal on Barkby Road'))
  })

  if (mobile) {
    await check(T('mobile menu: opens, lists the four pages and a call link, keyboard and Escape work'), async () => {
      await go('/')
      const btn = page.locator('[data-menu-toggle]')
      assert.ok(await btn.isVisible()); assert.equal(await btn.getAttribute('aria-expanded'), 'false')
      assert.ok(!(await page.locator('#menu').isVisible()))
      await btn.focus(); await page.keyboard.press('Enter')
      assert.equal(await btn.getAttribute('aria-expanded'), 'true')
      assert.deepEqual(await page.locator('#menu nav a').allTextContents(), ['Skips', 'Sizes', 'Scrap metal', 'Contact'])
      assert.equal(await page.getAttribute('.menu__call', 'href'), 'tel:+441162667497')
      assert.ok(await page.locator('.menu__call').isVisible())
      assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Skips')
      const outline = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle)
      assert.notEqual(outline, 'none', 'visible focus')
      await page.screenshot({ path: `${SHOTS}e2e-${w}-menu.png` })
      await page.keyboard.press('Escape')
      assert.equal(await btn.getAttribute('aria-expanded'), 'false')
      assert.ok(await btn.evaluate((b) => b === document.activeElement), 'focus returns to the button')
      await btn.click(); await page.click('#menu nav a[href="/skips"]')
      await page.waitForFunction(() => location.pathname === '/skips')
      assert.equal(await btn.getAttribute('aria-expanded'), 'false')
    })
  } else {
    await check(T('desktop navigation shows links and phone; no menu button'), async () => {
      await go('/')
      assert.ok(await page.locator('.nav__links').isVisible()); assert.ok(await page.locator('.nav__tel').isVisible())
      assert.ok(!(await page.locator('[data-menu-toggle]').isVisible()))
    })
  }

  const sizesShown = () => page.locator('[data-size-chips] input').evaluateAll((els) => els.map((e) => e.value))
  const chosenSize = () => page.locator('[data-size-chips] input:checked').getAttribute('value')
  const pickWaste = (id) => page.locator(`[data-chips] input[value="${id}"]`).evaluate((el) => el.click())
  const pickSize = (id) => page.locator(`[data-size-chips] input[value="${id}"]`).evaluate((el) => el.click())

  await check(T('product page wording and preselection in the drawer'), async () => {
    await go('/skips/soil-and-muck/5-yard-skip')
    const text = await page.textContent('.pdp__info')
    assert.doesNotMatch(text, /accurate price|Get a price/)
    assert.match(text, /request a callback/i)
    await page.fill('[data-buy-pc]', 'le4 9lg'); await page.click('[data-buy-check]')
    assert.match(await page.textContent('[data-buy-msg]'), /LE4 9LG is an LE postcode.*We will confirm delivery when we call/)
    await page.fill('[data-buy-pc]', 'LE4 9L'); assert.equal(await page.textContent('[data-buy-msg]'), '', 'result clears when edited')
    await page.fill('[data-buy-pc]', 'LE4 9LG')
    await page.click('[data-buy-go]'); await page.waitForSelector('.drawer.is-open')
    assert.equal(await page.locator('[data-chips] input:checked').getAttribute('value'), 'muck')
    assert.deepEqual(await sizesShown(), ['4', '5']); assert.equal(await chosenSize(), '5')
    assert.equal(await page.inputValue('#q-postcode'), 'LE4 9LG')
  })

  await check(T('every waste type offers exactly its catalogue sizes, and a valid one is always selected'), async () => {
    await go('/skips'); await page.click('.nav [data-quote]'); await page.waitForSelector('.drawer.is-open')
    for (const t of TYPES) {
      await pickWaste(t.id)
      assert.deepEqual(await sizesShown(), t.sizes, t.id)
      assert.ok(t.sizes.includes(await chosenSize()), `${t.id} selection`)
    }
    await pickWaste('general'); await pickSize('16'); await pickWaste('muck')
    assert.equal(await chosenSize(), '4')
    assert.match(await page.textContent('[data-size-hint]'), /16 yard.*is not offered for soil & muck.*4 yard/)
    await pickWaste('asbestos')
    assert.deepEqual(await sizesShown(), ['sealed'])
    assert.match(await page.textContent('[data-size-hint]'), /arranged by phone/)
  })

  await check(T('drawer fits the screen and every control can be reached'), async () => {
    const box = await page.locator('.drawer__panel').boundingBox()
    assert.ok(box.width <= w + 0.5 && box.x >= -0.5, `panel ${box.width}px at ${box.x}`)
    assert.ok(box.height <= h + 0.5, 'panel taller than the screen')
    assert.ok(await page.evaluate(() => { const p = document.querySelector('.drawer__panel'); return p.scrollWidth <= p.clientWidth + 1 }), 'drawer scrolls sideways')
    for (const sel of ['.drawer__x', '#q-postcode', '[data-pc-check]', '#q-name', '#q-phone', '#q-date', '[name="road"]', '[data-submit]', '.drawer__note a']) {
      await page.locator(sel).scrollIntoViewIfNeeded()
      const b = await page.locator(sel).boundingBox()
      assert.ok(b && b.x >= 0 && b.x + b.width <= w + 0.5 && b.y >= 0 && b.y + b.height <= h + 0.5, `${sel} not fully on screen`)
    }
    await page.screenshot({ path: `${SHOTS}e2e-${w}-drawer.png` })
  })

  await check(T('validation: empty form shows messages and sends nothing'), async () => {
    forms.received.length = 0
    await pickWaste('general')
    let posted = 0; page.on('request', (r) => { if (r.url().endsWith('/api/enquiry')) posted++ })
    await page.locator('[data-submit]').click()
    for (const f of ['postcode', 'name', 'phone']) assert.ok(await page.locator(`[data-err="${f}"]`).isVisible(), f)
    assert.ok(await page.locator('[data-form-error]').isVisible())
    assert.equal(posted, 0); assert.equal(forms.received.length, 0)
    assert.ok(await page.locator('[data-done]').isHidden())
  })

  if (DEMO) {
  await check(T('preview: notice shown, postcode result clears on edit, nothing is sent, details kept'), async () => {
    assert.ok(await page.locator('[data-preview-note]').isVisible(), 'preview notice')
    await page.fill('#q-postcode', 'LE4 9LG'); await page.click('[data-pc-check]')
    assert.match(await page.textContent('[data-pc-msg]'), /LE4 9LG is an LE postcode/)
    await page.fill('#q-postcode', 'ng1 1aa')
    assert.equal(await page.textContent('[data-pc-msg]'), '')
    await page.fill('#q-name', 'Test Person'); await page.fill('#q-phone', '0116 496 0000')
    await pickWaste('wood'); await pickSize('10'); await page.locator('[name="road"]').check()
    let posted = 0; page.on('request', (r) => { if (r.url().endsWith('/api/enquiry')) posted++ })
    await page.locator('[data-submit]').click()
    await page.waitForSelector('[data-form-error]:not([hidden])')
    assert.match(await page.textContent('[data-form-error]'), /Preview only: nothing was sent.*0116 496 0000.*10 yard.*wood.*NG1 1AA/)
    assert.equal(posted, 0); assert.equal(forms.received.length, 0)
    assert.ok(await page.locator('[data-done]').isHidden())
    assert.equal(await page.inputValue('#q-postcode'), 'NG1 1AA'); assert.equal(await page.inputValue('#q-name'), 'Test Person')
    await page.screenshot({ path: `${SHOTS}e2e-${w}-preview-submit.png` })
    await page.keyboard.press('Escape'); assert.equal(await page.locator('.drawer.is-open').count(), 0)
  })

  } else {
  await check(T('postcode: old result clears on edit; the value sent is the one on screen'), async () => {
    await page.fill('#q-postcode', 'LE4 9LG'); await page.click('[data-pc-check]')
    assert.match(await page.textContent('[data-pc-msg]'), /LE4 9LG is an LE postcode/)
    await page.fill('#q-postcode', 'ng1 1aa')
    assert.equal(await page.textContent('[data-pc-msg]'), '')
    await page.fill('#q-name', 'Test Person'); await page.fill('#q-phone', '0116 496 0000')
    await pickWaste('wood'); await pickSize('10'); await page.locator('[name="road"]').check()
    forms.mode = 'fail'
    await page.waitForTimeout(2600)
    await page.locator('[data-submit]').click()
    await page.waitForSelector('[data-form-error]:not([hidden])')
    assert.match(await page.textContent('[data-form-error]'), /could not send your request/)
    assert.ok(await page.locator('[data-done]').isHidden(), 'no success message after a failure')
    assert.equal(await page.inputValue('#q-postcode'), 'NG1 1AA')
    assert.equal(await page.inputValue('#q-name'), 'Test Person'); assert.equal(await page.inputValue('#q-phone'), '0116 496 0000')
    assert.equal(await page.locator('[data-chips] input:checked').getAttribute('value'), 'wood'); assert.equal(await chosenSize(), '10')
    assert.ok(await page.locator('[name="road"]').isChecked())
    assert.equal(forms.received.length, 0)
  })

  await check(T('submission: progress shown, success only after acceptance, fields delivered'), async () => {
    forms.mode = 'accept'; forms.delay = 700
    await page.locator('[data-submit]').click()
    await page.waitForFunction(() => document.querySelector('[data-submit]').disabled)
    assert.equal(await page.textContent('[data-submit]'), 'Sending…')
    assert.ok(await page.locator('[data-done]').isHidden(), 'no success while still sending')
    await page.waitForSelector('[data-done]:not([hidden])')
    assert.match(await page.textContent('[data-done]'), /Request received.*Thanks Test.*10 yard.*wood.*NG1 1AA.*0116 496 0000/s)
    assert.deepEqual(forms.received, [{ 'form-name': 'skip-enquiry', 'bot-field': '', 'waste-type': 'Wood', 'skip-size': sizeLabel('10'), postcode: 'NG1 1AA', 'postcode-area': 'Outside LE postcodes', name: 'Test Person', phone: '0116 496 0000', 'preferred-date': 'Flexible', 'on-the-road': 'Yes, permit needed' }])
    await page.screenshot({ path: `${SHOTS}e2e-${w}-done.png` })
    forms.delay = 0
    await page.locator('[data-done] [data-close]').click()
    await page.click('.nav [data-quote]'); await page.waitForSelector('.drawer.is-open')
    assert.ok(await page.locator('[data-fields]').isVisible()); assert.equal(await page.inputValue('#q-name'), '', 'form is fresh after a sent request')
    await page.keyboard.press('Escape'); assert.equal(await page.locator('.drawer.is-open').count(), 0)
  })

  }

  await check(T('server rejects an invalid combination even if the page is bypassed'), async () => {
    const r = await page.request.post(BASE + '/api/enquiry', { headers: { Origin: BASE }, data: { waste: 'muck', size: '16', postcode: 'LE4 9LG', name: 'Test Person', phone: '0116 496 0000', elapsed: 9000, 'bot-field': '' } })
    assert.equal(r.status(), 422); assert.match((await r.json()).errors.size, /not offered/)
  })

  await check(T('privacy page is linked from the footer and the form'), async () => {
    await go('/')
    assert.equal(await page.locator('footer a[href="/privacy"]').count(), 1)
    assert.equal(await page.locator('[data-flow] a[href="/privacy"]').count(), 1)
    await page.locator('footer a[href="/privacy"]').click(); await page.waitForFunction(() => location.pathname === '/privacy')
    assert.match(await page.textContent('.prose'), /Netlify.*Google Fonts.*does not set cookies/s)
    await page.screenshot({ path: `${SHOTS}e2e-${w}-privacy.png` })
  })

  await check(T('no script errors'), async () => assert.deepEqual(errors, []))
  await ctx.close()
}

await browser.close(); server.close()
for (const r of results) console.log(r.join('  '))
const failed = results.filter((r) => r[0] === 'FAIL').length
console.log(`\n${results.length - failed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
