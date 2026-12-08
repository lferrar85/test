import Lenis from 'lenis'
import { TYPES, SIZES, typeBy, sizeSlug, todaysHours } from './data.js'
import { homeTypes, skipsHub, typePage, productPage, privacyPage, notFound, HOME_META } from './pages.js'
import { sizesFor, sizeLabel, validCombo, parsePostcode, validateEnquiry, londonDate, addDays, HONEYPOT } from './enquiry.js'

/* Set at build time. Empty until the production domain is confirmed. */
const SITE_URL = (import.meta.env.VITE_SITE_URL || '').replace(/\/+$/, '')
const INDEXABLE = import.meta.env.VITE_INDEXABLE === 'true'
/* Design preview: the callback form can be tried, but nothing is sent. */
const DEMO = import.meta.env.VITE_DEMO !== 'false'

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches
const $ = (s, el = document) => el.querySelector(s)
const $$ = (s, el = document) => [...el.querySelectorAll(s)]

const lenis = new Lenis({ duration: 1.2, smoothWheel: !reduceMotion, anchors: { offset: -80 } })
const app = $('#app')
const nav = $('[data-nav]')
const fab = $('[data-fab]')
let tape = null, rows = [], tapeX = 0

/* ---------- Router ---------- */
function resolve(path) {
  const parts = path.replace(/\/+$/, '').split('/').filter(Boolean)
  if (!parts.length) return { page: 'home' }
  if (parts[0] === 'privacy' && parts.length === 1) return { page: 'privacy' }
  if (parts[0] !== 'skips') return { page: '404' }
  if (parts.length === 1) return { page: 'skips' }
  const t = typeBy(parts[1])
  if (!t) return { page: '404' }
  if (parts.length === 2) return { page: 'type', t }
  if (parts.length === 3) {
    const id = t.sizes.find((x) => (x === 'sealed' ? 'sealed-container' : x === 'roro' ? 'roll-on-roll-off' : sizeSlug(SIZES[x])) === parts[2])
    if (id) return { page: 'product', t, id }
  }
  return { page: '404' }
}

function build(r) {
  switch (r.page) {
    case 'home': {
      const html = $('#tpl-home').innerHTML
      return { ...HOME_META, html }
    }
    case 'skips': return skipsHub()
    case 'type': return typePage(r.t)
    case 'product': return productPage(r.t, r.id)
    case 'privacy': return privacyPage({ draft: !INDEXABLE })
    default: return notFound()
  }
}

function render(url, { push = false, scroll = true } = {}) {
  const u = new URL(url, location.origin)
  const r = resolve(u.pathname)
  const view = build(r)
  if (push) history.pushState({}, '', u.pathname + u.search + u.hash)
  app.innerHTML = view.html
  if (r.page === 'home') $('[data-types]').innerHTML = homeTypes()
  document.title = view.title
  document.body.dataset.page = r.page
  $('meta[name="description"]').content = view.desc
  setHead(u.pathname, r.page === '404' || view.noindex)
  closeMenu()
  initPage(r)
  if (scroll) {
    if (u.hash && $(u.hash)) setTimeout(() => lenis.scrollTo($(u.hash), { offset: -90, duration: 1 }), 60)
    else lenis.scrollTo(0, { immediate: true })
  }
  updateNav(window.scrollY)
}

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href]')
  if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button || a.target === '_blank') return
  const href = a.getAttribute('href')
  if (!href.startsWith('/') || href.startsWith('//')) return
  const u = new URL(href, location.origin)
  e.preventDefault()
  if (u.pathname === location.pathname && u.hash) { lenis.scrollTo($(u.hash), { offset: -90, duration: 1 }); history.pushState({}, '', href); return }
  app.classList.add('is-out')
  setTimeout(() => { app.classList.remove('is-out'); render(href, { push: true }) }, reduceMotion ? 0 : 180)
})
addEventListener('popstate', () => render(location.pathname + location.hash, { scroll: false }))

/* ---------- Per-page setup ---------- */
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add('is-in'); io.unobserve(e.target) } }), { rootMargin: '0px 0px -8% 0px' })

function initPage(r) {
  $$('[data-split]', app).forEach((h) => {
    h.innerHTML = h.textContent.trim().split(/\s+/).map((w, i) => `<span class="w"><span style="--d:${i * 70}ms">${w}</span></span>`).join(' ')
  })
  $$('[data-split], [data-reveal]', app).forEach((el) => {
    if (el.hasAttribute('data-reveal')) {
      const i = [...el.parentElement.children].indexOf(el)
      el.style.setProperty('--d', `${(i % 4) * 60}ms`)
    }
    io.observe(el)
  })

  tape = $('[data-tape]', app)
  tapeX = 0
  rows = $$('[data-row]', app).map((el) => { el.innerHTML += el.innerHTML; return { el, dir: +el.dataset.row, x: 0 } })

  bindMagnetic(app)

  if (r.page === 'home') {
    const hint = $('[data-hint]', app)
    $('[data-open]', app).textContent = todaysHours().label
    const onScroll = ({ scroll }) => { if (hint) hint.style.opacity = scroll > 40 ? 0 : 1 }
    window.__heroOff?.()
    window.__heroOff = lenis.on('scroll', onScroll)
  }
  if (r.page === 'product') initBuy()
}

function bindMagnetic(root) {
  if (!finePointer || reduceMotion) return
  $$('[data-magnetic]', root).forEach((b) => {
    if (b.dataset.mag) return
    b.dataset.mag = '1'
    b.addEventListener('pointermove', (e) => {
      const rc = b.getBoundingClientRect()
      b.style.transform = `translate(${(e.clientX - rc.left - rc.width / 2) * 0.25}px, ${(e.clientY - rc.top - rc.height / 2) * 0.3}px)`
    })
    b.addEventListener('pointerleave', () => (b.style.transform = ''))
  })
}

/* ---------- Nav + floating button ---------- */
/* Canonical link and robots tag. The canonical is only written once the
   production domain is configured, so previews never point at a guess. */
function setHead(pathname, noindex) {
  let link = $('link[rel="canonical"]')
  if (SITE_URL && !noindex) {
    if (!link) { link = document.createElement('link'); link.rel = 'canonical'; document.head.appendChild(link) }
    link.href = SITE_URL + (pathname === '/' ? '/' : pathname.replace(/\/+$/, ''))
  } else link?.remove()
  let robots = $('meta[name="robots"][data-page]')
  if (noindex) {
    if (!robots) { robots = document.createElement('meta'); robots.name = 'robots'; robots.dataset.page = ''; document.head.appendChild(robots) }
    robots.content = 'noindex'
  } else robots?.remove()
}

/* ---------- Mobile menu ---------- */
const menu = $('[data-menu]')
const menuBtn = $('[data-menu-toggle]')
const menuOpen = () => !menu.hidden
function openMenu() {
  menu.hidden = false
  menuBtn.setAttribute('aria-expanded', 'true')
  nav.classList.add('is-menu')
  $('a', menu).focus()
}
function closeMenu({ focus = false } = {}) {
  if (menu.hidden) return
  menu.hidden = true
  menuBtn.setAttribute('aria-expanded', 'false')
  nav.classList.remove('is-menu')
  if (focus) menuBtn.focus()
}
menuBtn.addEventListener('click', () => (menuOpen() ? closeMenu() : openMenu()))
menu.addEventListener('click', (e) => { if (e.target.closest('a')) closeMenu() })
addEventListener('keydown', (e) => { if (e.key === 'Escape' && menuOpen()) closeMenu({ focus: true }) })
document.addEventListener('click', (e) => { if (menuOpen() && !e.target.closest('[data-nav]')) closeMenu() })
matchMedia('(min-width: 901px)').addEventListener('change', (e) => e.matches && closeMenu())

function updateNav(scroll) {
  const hero = $('[data-hero]')
  const inner = !hero
  const heroEnd = hero ? hero.offsetHeight - 120 : 0
  nav.classList.toggle('is-solid', inner || scroll > heroEnd - 40)
  fab.classList.toggle('is-on', scroll > (inner ? 500 : heroEnd + 200))
}
let lastY = 0
lenis.on('scroll', ({ scroll, direction }) => {
  updateNav(scroll)
  const hero = $('[data-hero]')
  const heroEnd = hero ? hero.offsetHeight - 120 : 0
  nav.classList.toggle('is-hidden', !menuOpen() && scroll > heroEnd + 40 && direction === 1 && scroll > lastY)
  lastY = scroll
})
function raf(t) { lenis.raf(t); requestAnimationFrame(raf) }
requestAnimationFrame(raf)

$('[data-year]').textContent = new Date().getFullYear()

/* ---------- Marquees (speed up with scroll velocity) ---------- */
function marquee() {
  const v = Math.min(Math.abs(lenis.velocity || 0), 40)
  if (!reduceMotion) {
    if (tape) {
      tapeX -= 0.7 + v * 0.18
      if (-tapeX >= tape.scrollWidth / 2) tapeX += tape.scrollWidth / 2
      tape.style.transform = `translateX(${tapeX}px)`
    }
    rows.forEach((rw) => {
      rw.x -= (0.45 + v * 0.1) * rw.dir
      const half = rw.el.scrollWidth / 2
      if (rw.x <= -half) rw.x += half
      if (rw.x > 0) rw.x -= half
      rw.el.style.transform = `translateX(${rw.x}px)`
    })
  }
  requestAnimationFrame(marquee)
}
requestAnimationFrame(marquee)

/* ---------- Pointer effects ---------- */
if (finePointer && !reduceMotion) {
  const cur = $('.cursor'), dot = $('.cursor__dot'), ring = $('.cursor__ring'), label = $('[data-cursor-label]')
  let x = innerWidth / 2, y = innerHeight / 2, rx = x, ry = y
  addEventListener('pointermove', (e) => { x = e.clientX; y = e.clientY })
  ;(function follow() {
    rx += (x - rx) * 0.18; ry += (y - ry) * 0.18
    dot.style.transform = `translate(${x}px, ${y}px)`
    ring.style.transform = `translate(${rx}px, ${ry}px)`
    requestAnimationFrame(follow)
  })()
  document.addEventListener('pointerover', (e) => {
    const t = e.target.closest('[data-cursor]')
    cur.classList.toggle('is-big', !!t)
    label.textContent = t ? t.dataset.cursor : ''
  })
  document.addEventListener('pointermove', (e) => {
    const card = e.target.closest('[data-tilt]')
    if (!card) return
    const rc = card.getBoundingClientRect()
    const px = (e.clientX - rc.left) / rc.width, py = (e.clientY - rc.top) / rc.height
    card.style.transform = `perspective(900px) rotateX(${(0.5 - py) * 8}deg) rotateY(${(px - 0.5) * 10}deg)`
  })
  document.addEventListener('pointerout', (e) => {
    const card = e.target.closest('[data-tilt]')
    if (card && !card.contains(e.relatedTarget)) card.style.transform = ''
  })
}
bindMagnetic(document)

/* ---------- Callback drawer ---------- */
const ENQUIRY_ENDPOINT = '/api/enquiry' // netlify/functions/enquiry.mjs

const drawer = $('[data-drawer]')
const flow = $('[data-flow]')
const dImg = $('[data-drawer-img]')
const pcInput = $('[data-postcode]')
const pcMsg = $('[data-pc-msg]')
const sizeBox = $('[data-size-chips]')
const sizeHint = $('[data-size-hint]')
const submitBtn = $('[data-submit]')
const statusEl = $('[data-status]')
const formError = $('[data-form-error]')
const fieldsEl = $('[data-fields]')
const doneEl = $('[data-done]')
let opener = null
let openedAt = 0
let sending = false

$('[data-chips]').innerHTML = TYPES.map((t, i) => `<label><input type="radio" name="waste" value="${t.id}" ${i === 0 ? 'checked' : ''} /><span>${t.name}</span></label>`).join('')

const currentWaste = () => $('[name="waste"]:checked', flow).value
const currentSize = () => $('[name="size"]:checked', flow)?.value

/* Only the sizes the catalogue offers for this waste type. Keeps the current
   size if it is still valid; otherwise picks the 8 yard, or the first on offer. */
function renderSizes(prefer) {
  const waste = currentWaste()
  const sizes = sizesFor(waste)
  const before = prefer || currentSize()
  const chosen = sizes.includes(before) ? before : sizes.includes('8') ? '8' : sizes[0]
  sizeBox.innerHTML = sizes.map((id) => `<label><input type="radio" name="size" value="${id}" ${id === chosen ? 'checked' : ''} /><span>${sizeLabel(id)}</span></label>`).join('')
  const name = TYPES.find((t) => t.id === waste).name.toLowerCase()
  sizeHint.textContent = waste === 'asbestos'
    ? 'Asbestos is carried in a sealed container and arranged by phone. Send this and we will call you, or ring 0116 266 7497.'
    : before && before !== chosen ? `${sizeLabel(before)} is not offered for ${name}, so we have selected ${sizeLabel(chosen)}.` : ''
  setError('size', '')
}

function swapImg(src) {
  if (dImg.getAttribute('src') === src) return
  dImg.classList.add('is-swap')
  setTimeout(() => { dImg.src = src; dImg.classList.remove('is-swap') }, 220)
}
const coverOf = (id) => `/media/skips/skip-${id}.webp`

function setError(field, message) {
  const el = $(`[data-err="${field}"]`, flow)
  if (!el) return
  el.textContent = message
  el.hidden = !message
  const input = flow.elements[field]
  if (input && input.setAttribute) input.setAttribute('aria-invalid', message ? 'true' : 'false')
}
function clearErrors() {
  formError.classList.remove('is-preview')
  $$('[data-err]', flow).forEach((el) => setError(el.dataset.err, ''))
  formError.hidden = true
  formError.textContent = ''
}

function showForm() {
  fieldsEl.hidden = false
  doneEl.hidden = true
}

function openQuote({ type, size, postcode: pcv } = {}, from = null) {
  if (!doneEl.hidden) { flow.reset(); clearErrors(); clearPostcodeResult(); statusEl.textContent = ''; showForm() }
  if (type && TYPES.some((t) => t.id === type)) $(`[name="waste"][value="${type}"]`, flow).checked = true
  renderSizes(size && validCombo(currentWaste(), size) ? size : undefined)
  if (pcv) { pcInput.value = pcv; checkPostcode() }
  swapImg(coverOf(currentWaste()))
  opener = from
  openedAt = Date.now()
  closeMenu()
  drawer.classList.add('is-open')
  drawer.setAttribute('aria-hidden', 'false')
  lenis.stop()
  setTimeout(() => pcInput.focus(), 400)
}
function closeQuote() {
  drawer.classList.remove('is-open')
  drawer.setAttribute('aria-hidden', 'true')
  lenis.start()
  if (opener && document.contains(opener)) opener.focus()
  opener = null
}
document.addEventListener('click', (e) => {
  const q = e.target.closest('[data-quote]')
  if (q) openQuote({ type: q.dataset.qtype, size: q.dataset.qsize, postcode: $('[data-buy-pc]')?.value.trim() }, q)
  else if (e.target.closest('[data-close]')) closeQuote()
})
addEventListener('keydown', (e) => {
  if (!drawer.classList.contains('is-open')) return
  if (e.key === 'Escape') { closeQuote(); return }
  if (e.key !== 'Tab') return
  // keep keyboard focus inside the open drawer
  const items = $$('button, input, a[href], [tabindex="0"]', flow).filter((el) => !el.disabled && el.tabIndex >= 0 && el.offsetParent !== null)
  if (!items.length) return
  const first = items[0], last = items[items.length - 1]
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus() }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus() }
})
flow.addEventListener('change', (e) => {
  if (e.target.name === 'waste') { swapImg(coverOf(e.target.value)); renderSizes() }
  if (e.target.name === 'size') sizeHint.textContent = currentWaste() === 'asbestos' ? sizeHint.textContent : ''
})
flow.addEventListener('input', (e) => { if (e.target.name && e.target.name !== 'postcode') setError(e.target.name, '') })

$('[data-date]').min = addDays(londonDate(), 1)

/* Postcode. The check only looks at the format and whether it is an LE
   postcode. The result is cleared as soon as the field is edited, and the
   value is read again from the field when the form is sent. */
const postcodeMessage = (p) => (p.local
  ? `${p.pretty} is an LE postcode, which is in our usual delivery area. We will confirm delivery when we call.`
  : `${p.pretty} is outside the LE postcodes we usually cover. You can still send the request and we will tell you if we can deliver.`)
function clearPostcodeResult() {
  pcMsg.className = 'field__msg'
  pcMsg.textContent = ''
  setError('postcode', '')
}
function checkPostcode() {
  const p = parsePostcode(pcInput.value)
  clearPostcodeResult()
  if (!p) { setError('postcode', pcInput.value.trim() ? 'Enter a full UK postcode, for example LE4 9LG.' : 'Enter the delivery postcode.'); return null }
  pcInput.value = p.pretty
  pcMsg.className = 'field__msg ' + (p.local ? 'ok' : 'warn')
  pcMsg.textContent = postcodeMessage(p)
  return p
}
$('[data-pc-check]').addEventListener('click', checkPostcode)
pcInput.addEventListener('input', clearPostcodeResult)
pcInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); checkPostcode() } })

/* product page: the same check, in the page */
function initBuy() {
  const input = $('[data-buy-pc]'), msg = $('[data-buy-msg]'), btn = $('[data-buy-check]')
  if (!input) return
  const clear = () => { msg.className = 'buy__msg'; msg.textContent = '' }
  const check = () => {
    const p = parsePostcode(input.value)
    if (!p) { msg.className = 'buy__msg bad'; msg.textContent = 'Enter a full UK postcode, for example LE4 9LG.'; return }
    input.value = p.pretty
    msg.className = 'buy__msg ' + (p.local ? 'ok' : 'warn')
    msg.textContent = postcodeMessage(p)
  }
  btn.addEventListener('click', check)
  input.addEventListener('input', clear)
  input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); check() } })
}

function setSending(on) {
  sending = on
  submitBtn.disabled = on
  submitBtn.textContent = on ? 'Sending…' : 'Request a callback'
  flow.setAttribute('aria-busy', on ? 'true' : 'false')
  statusEl.textContent = on ? 'Sending your request…' : ''
}
function showFormError(message) {
  formError.textContent = message
  formError.hidden = false
  formError.focus()
}
function showFieldErrors(errors) {
  Object.entries(errors).forEach(([field, message]) => setError(field, message))
  const first = ['postcode', 'waste', 'size', 'name', 'phone', 'date'].find((f) => errors[f])
  const el = first && (flow.elements[first]?.focus ? flow.elements[first] : $(`[name="${first}"]`, flow))
  showFormError('Please check the details marked below.')
  el?.focus()
}

flow.addEventListener('submit', async (e) => {
  e.preventDefault()
  if (sending) return
  clearErrors()
  const d = Object.fromEntries(new FormData(flow).entries())
  const payload = { waste: d.waste, size: d.size, postcode: pcInput.value, name: d.name, phone: d.phone, date: d.date, road: !!d.road }
  const local = validateEnquiry(payload)
  if (!local.ok) { showFieldErrors(local.errors); return }
  // what is sent is exactly what the visitor now sees in the field
  pcInput.value = local.value.postcode
  payload.postcode = local.value.postcode

  if (DEMO) {
    statusEl.textContent = ''
    showFormError(`Preview only: nothing was sent. On the live site this would ask Watts to call ${local.value.phone} about a ${local.value.sizeName.toLowerCase()} for ${local.value.wasteName.toLowerCase()} at ${local.value.postcode}.`)
    formError.classList.add('is-preview')
    return
  }

  setSending(true)
  let res, body = null
  try {
    res = await fetch(ENQUIRY_ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ ...payload, [HONEYPOT]: d[HONEYPOT] || '', elapsed: Date.now() - openedAt }),
    })
    body = await res.json().catch(() => null)
  } catch { res = null }
  setSending(false)

  // Success is shown only when the server says the enquiry was accepted.
  if (res && res.ok && body && body.ok === true) {
    fieldsEl.hidden = true
    doneEl.hidden = false
    $('[data-done-text]').textContent = `Thanks ${local.value.name.split(' ')[0]}. We have your request for a ${local.value.sizeName.toLowerCase()} for ${local.value.wasteName.toLowerCase()} at ${local.value.postcode}. We will call you on ${local.value.phone} to confirm the price and availability.`
    doneEl.focus()
    flow.scrollTo?.({ top: 0 })
    return
  }
  // Failure: everything the visitor typed stays in the form.
  if (res && res.status === 422 && body?.errors) { showFieldErrors(body.errors); return }
  if (res && res.status === 429) { showFormError('Too many requests from this connection. Please wait a minute and try again, or call 0116 266 7497.'); return }
  showFormError(body?.message || (res
    ? 'We could not send your request just now. Your details are still here. Please try again, or call 0116 266 7497.'
    : 'We could not reach our server. Check your connection and try again, or call 0116 266 7497. Your details are still here.'))
})

if (DEMO) $('[data-preview-note]').hidden = false
renderSizes()

/* ---------- Go ---------- */
render(location.pathname + location.search + location.hash, { scroll: !!location.hash })
